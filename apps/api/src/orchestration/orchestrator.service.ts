import { Injectable, Logger } from '@nestjs/common';
import {
  buildChallengePrompt,
  buildResponsePrompt,
  createAIProvider,
  createSearchProvider,
  createSpecialistAgents,
  debateFixture,
  DebateTurnSchema,
  JudgeAgent,
  SimulatorAgent,
  type Agent,
  type AgentInput,
  type AIProvider,
  type DebateContext,
  type DebateFindingRef,
  type DecisionContext,
  type JudgeDebateMessage,
  type JudgeEvidence,
  type JudgeFinding,
  type ScenarioDraft,
  type SearchProvider,
  type StructuredAgentResult,
} from '@oracle/agent-engine';
import { runSimulation } from '@oracle/simulation-engine';
import { SPECIALIST_AGENTS, TERMINAL_ANALYSIS_STATUSES } from '@oracle/shared';
import type { AnalysisEventType, AgentType } from '@oracle/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { EventsService } from '../events/events.service';
import { Prisma } from '../generated/prisma';

const PROMPT_VERSION = 'agent-prompts@1.0.0';
const MAX_AGENT_ATTEMPTS = 2;
// Groq free/on-demand tier caps gpt-oss-20b at ~8k TPM; 3 concurrent turns
// (~2.5k tokens each) exceed it. 2 stays under the limit.
const DEBATE_CONCURRENCY = 2;
// Max wall-time one serverless invocation spends stepping before yielding to
// the next scheduled invocation. Keeps every step well under platform limits.
const DEFAULT_STEP_BUDGET_MS = Number(process.env.PIPELINE_STEP_BUDGET_MS) || 100_000;

const CATEGORY_MAP: Record<string, 'OPPORTUNITY' | 'RISK' | 'ASSUMPTION' | 'WEAKNESS' | 'RECOMMENDATION'> = {
  opportunity: 'OPPORTUNITY',
  risk: 'RISK',
  assumption: 'ASSUMPTION',
  weakness: 'WEAKNESS',
  recommendation: 'RECOMMENDATION',
};

const SOURCE_TYPE_MAP: Record<string, 'WEB' | 'ACADEMIC' | 'NEWS' | 'GOVERNMENT' | 'BLOG' | 'OTHER'> = {
  web: 'WEB',
  academic: 'ACADEMIC',
  news: 'NEWS',
  government: 'GOVERNMENT',
  blog: 'BLOG',
  other: 'OTHER',
};

const CHALLENGERS: AgentType[] = ['SKEPTIC', 'RED_TEAM'];
const DEBATE_TARGETS: AgentType[] = ['STRATEGIST', 'ADVOCATE', 'RESEARCHER'];
const FINDINGS_PER_CHALLENGE = 3;

@Injectable()
export class OrchestratorService {
  private readonly logger = new Logger(OrchestratorService.name);
  private readonly running = new Set<string>();
  private readonly provider: AIProvider;
  private readonly agents: Agent[];
  private readonly judge: JudgeAgent;
  private readonly simulator: SimulatorAgent;

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService
  ) {
    this.provider = createAIProvider();
    const search: SearchProvider = createSearchProvider();
    this.agents = createSpecialistAgents(this.provider, search);
    this.judge = new JudgeAgent(this.provider);
    this.simulator = new SimulatorAgent(this.provider);
  }

  isRunning(analysisId: string): boolean {
    return this.running.has(analysisId);
  }

  /** Fire-and-forget entry point (legacy/in-process mode). Never throws. */
  async runAnalysis(analysisId: string): Promise<void> {
    if (this.running.has(analysisId)) return;
    this.running.add(analysisId);
    try {
      // Ensure a cursor exists — resumes mid-pipeline if one was persisted.
      await this.prisma.analysis.updateMany({
        where: { id: analysisId, pipelineCursor: null },
        data: { pipelineCursor: 'planning' },
      });
      await this.advancePipeline(analysisId, Number.POSITIVE_INFINITY);
    } catch (error) {
      this.logger.error(`Analysis ${analysisId} orchestration failed`, error);
      await this.markFailed(analysisId, error);
    } finally {
      this.running.delete(analysisId);
    }
  }

  /**
   * Serverless entry point: runs as many pipeline steps as fit inside
   * `budgetMs`, then returns. The caller schedules the next invocation when
   * `done` is false. Each step is idempotent-ish — the cursor only advances
   * after a step completes, so a retried invocation re-runs at most one step.
   */
  async advanceOnce(analysisId: string, budgetMs = DEFAULT_STEP_BUDGET_MS): Promise<{ done: boolean }> {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      const more = await this.runNextStep(analysisId);
      if (!more) return { done: true };
      if (await this.isCancelled(analysisId)) {
        await this.skipRemaining(analysisId);
        return { done: true };
      }
    }
    return { done: false };
  }

  /** Runs steps until the pipeline finishes or `budgetMs` elapses. */
  private async advancePipeline(analysisId: string, budgetMs: number): Promise<void> {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      const more = await this.runNextStep(analysisId);
      if (!more) return;
      if (await this.isCancelled(analysisId)) {
        await this.skipRemaining(analysisId);
        return;
      }
    }
  }

  private async setCursor(analysisId: string, cursor: string) {
    await this.prisma.analysis.update({
      where: { id: analysisId },
      data: { pipelineCursor: cursor },
    });
  }

  /**
   * Executes exactly one pipeline step and advances the cursor.
   * Returns true while steps remain, false when the pipeline is finished.
   */
  private async runNextStep(analysisId: string): Promise<boolean> {
    const analysis = await this.prisma.analysis.findUnique({
      where: { id: analysisId },
      include: { decision: true },
    });
    if (!analysis || analysis.status === 'CANCELLED') {
      if (analysis) await this.skipRemaining(analysisId);
      return false;
    }
    if (TERMINAL_ANALYSIS_STATUSES.includes(analysis.status)) return false;

    const decision = toDecisionContext(analysis.decision);
    const cursor = analysis.pipelineCursor ?? 'planning';

    if (cursor === 'planning') {
      await this.setStage(analysisId, 'PLANNING', 'planning', 2);
      await this.prisma.analysis.update({
        where: { id: analysisId },
        data: { startedAt: new Date() },
      });
      this.emit(analysisId, 'analysis.started', { decisionId: analysis.decisionId });
      await this.setCursor(analysisId, `agent:${SPECIALIST_AGENTS[0]}`);
      return true;
    }

    if (cursor.startsWith('agent:')) {
      const agentType = cursor.slice(6) as AgentType;
      const idx = SPECIALIST_AGENTS.indexOf(agentType as never);
      if (idx === -1) {
        this.logger.warn(`Analysis ${analysisId}: unknown agent step "${cursor}" — moving on`);
        await this.setCursor(analysisId, 'debate:1');
        return true;
      }
      if (idx === 0) {
        await this.setStage(analysisId, 'RUNNING', 'agents', 5);
      }
      const existing = await this.prisma.agentExecution.findFirst({
        where: { analysisId, agentType },
        select: { id: true, status: true },
      });
      // Retry safety: if the execution already completed but the cursor never
      // advanced (crash between persist and setCursor), don't re-run the agent —
      // fall through to the normal cursor transition below.
      if (existing?.status !== 'COMPLETED') {
        await this.runAgent(analysisId, agentType, existing?.id ?? null, decision);
      }
      const nextIdx = idx + 1;
      if (nextIdx >= SPECIALIST_AGENTS.length) {
        await this.prisma.analysis.update({ where: { id: analysisId }, data: { progress: 55 } });
        await this.setCursor(analysisId, 'debate:1');
      } else {
        await this.prisma.analysis.update({
          where: { id: analysisId },
          data: { progress: 5 + (idx + 1) * 10 },
        });
        await this.setCursor(analysisId, `agent:${SPECIALIST_AGENTS[nextIdx]}`);
      }
      return true;
    }

    if (cursor === 'debate:1') {
      const findings = await this.loadFindingsForDebate(analysisId);
      if (findings.length === 0) {
        this.logger.log(`Analysis ${analysisId}: no findings to debate, skipping debate`);
        await this.setCursor(analysisId, 'judge');
        return true;
      }
      await this.setStage(analysisId, 'DEBATING', 'debate', 60);
      this.emit(analysisId, 'debate.started', { findings: findings.length });
      await this.runDebateChallenges(analysisId, decision, findings);
      await this.setCursor(analysisId, 'debate:2');
      return true;
    }

    if (cursor === 'debate:2') {
      const findings = await this.loadFindingsForDebate(analysisId);
      await this.runDebateResponses(analysisId, decision, findings);
      await this.resolveDebate(analysisId);
      const messageCount = await this.prisma.debateMessage.count({ where: { analysisId } });
      this.emit(analysisId, 'debate.completed', { messages: messageCount });
      await this.prisma.analysis.update({ where: { id: analysisId }, data: { progress: 72 } });
      await this.setCursor(analysisId, 'judge');
      return true;
    }

    if (cursor === 'judge') {
      await this.runJudge(analysisId, decision);
      await this.setCursor(analysisId, 'scenarios');
      return true;
    }

    if (cursor === 'scenarios') {
      await this.runScenarios(analysisId, decision);
      await this.setCursor(analysisId, 'done');
      return true;
    }

    if (cursor === 'done') {
      await this.prisma.analysis.update({
        where: { id: analysisId },
        data: { status: 'COMPLETED', currentStage: 'complete', progress: 100, completedAt: new Date() },
      });
      this.emit(analysisId, 'analysis.completed', {});
      return false;
    }

    this.logger.warn(`Analysis ${analysisId}: unknown pipeline cursor "${cursor}" — finishing`);
    return false;
  }

  private emit(analysisId: string, type: AnalysisEventType, data: Record<string, unknown> = {}) {
    this.events.publish(analysisId, { type, data });
  }

  private async isCancelled(analysisId: string): Promise<boolean> {
    const a = await this.prisma.analysis.findUnique({ where: { id: analysisId }, select: { status: true } });
    return !a || TERMINAL_ANALYSIS_STATUSES.includes(a.status) || a.status === 'CANCELLED';
  }

  private async setStage(analysisId: string, status: string, stage: string, progress: number) {
    await this.prisma.analysis.update({
      where: { id: analysisId },
      data: { status: status as never, currentStage: stage, progress },
    });
    this.emit(analysisId, 'analysis.stage_changed', { stage, status, progress });
  }

  private async skipRemaining(analysisId: string): Promise<void> {
    await this.prisma.agentExecution.updateMany({
      where: { analysisId, status: { in: ['PENDING', 'RUNNING'] } },
      data: { status: 'SKIPPED', completedAt: new Date() },
    });
  }

  private async runAgent(
    analysisId: string,
    agentType: AgentType,
    executionId: string | null,
    decision: DecisionContext
  ): Promise<void> {
    const agent = this.agents.find((a) => a.type === agentType);
    if (!agent) {
      this.logger.warn(`No agent implementation for ${agentType}`);
      return;
    }

    const execId =
      executionId ??
      (
        await this.prisma.agentExecution.create({
          data: { analysisId, agentType, status: 'PENDING' },
        })
      ).id;

    const input: AgentInput = {
      analysisId,
      agentType,
      decision,
      context: { analysisId, decision },
    };

    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_AGENT_ATTEMPTS; attempt++) {
      try {
        await this.prisma.agentExecution.update({
          where: { id: execId },
          data: { status: 'RUNNING', attempt, startedAt: new Date(), errorMessage: null },
        });
        if (attempt === 1) {
          this.emit(analysisId, 'agent.started', { agent: agentType });
        }

        const result = await agent.execute(input, { attempt });
        await this.persistAgentResult(analysisId, execId, agentType, result);

        this.emit(analysisId, 'agent.completed', {
          agent: agentType,
          findingsCount: result.findings.length,
          evidenceCount: result.evidence.length,
        });
        return;
      } catch (error) {
        lastError = error;
        this.logger.warn(`Agent ${agentType} attempt ${attempt} failed: ${String(error)}`);
      }
    }

    const message = lastError instanceof Error ? lastError.message : String(lastError);
    await this.prisma.agentExecution.update({
      where: { id: execId },
      data: { status: 'FAILED', completedAt: new Date(), errorMessage: message.slice(0, 2000) },
    });
    this.emit(analysisId, 'agent.failed', { agent: agentType, error: message.slice(0, 500) });
  }

  private async persistAgentResult(
    analysisId: string,
    executionId: string,
    agentType: AgentType,
    result: StructuredAgentResult
  ): Promise<void> {
    const evidenceIdByRef = new Map<string, string>();
    let evidenceCount = 0;
    for (const item of result.evidence) {
      const ref = item.id ?? `ev_${evidenceIdByRef.size}`;
      const row = await this.prisma.evidence.create({
        data: {
          analysisId,
          title: item.title,
          url: item.url,
          publisher: item.publisher ?? null,
          publishedAt: parseDate(item.publishedAt),
          excerpt: item.excerpt ?? null,
          relevance: item.relevance ?? null,
          sourceType: item.sourceType
            ? (SOURCE_TYPE_MAP[item.sourceType.toLowerCase()] ?? 'OTHER')
            : null,
        },
      });
      evidenceIdByRef.set(ref, row.id);
      evidenceIdByRef.set(item.url, row.id);
      evidenceCount++;
    }

    if (agentType === 'RESEARCHER' && evidenceCount > 0) {
      this.emit(analysisId, 'research.completed', { evidence: evidenceCount });
    }

    for (const finding of result.findings) {
      const created = await this.prisma.finding.create({
        data: {
          analysisId,
          agentExecutionId: executionId,
          category: CATEGORY_MAP[finding.category] ?? 'ASSUMPTION',
          title: finding.title,
          description: finding.description,
          reasoning: finding.reasoning,
          confidence: Math.min(1, Math.max(0, finding.confidence)),
          assumptions: result.assumptions as unknown as Prisma.InputJsonValue,
          evidence: finding.evidenceIds as unknown as Prisma.InputJsonValue,
        },
      });

      for (const ref of finding.evidenceIds) {
        const evidenceId = evidenceIdByRef.get(ref);
        if (evidenceId) {
          await this.prisma.evidence.update({
            where: { id: evidenceId },
            data: { findingId: created.id },
          });
        }
      }

      this.emit(analysisId, 'finding.created', {
        agent: agentType,
        findingId: created.id,
        title: finding.title,
        category: finding.category,
      });
    }

    await this.prisma.agentExecution.update({
      where: { id: executionId },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        model: process.env.MODEL_SPECIALIST ?? this.provider.name,
        promptVersion: PROMPT_VERSION,
        output: {
          agent: result.agent,
          summary: result.summary,
          assumptions: result.assumptions,
          risks: result.risks,
          confidence: result.confidence ?? null,
          findingsCount: result.findings.length,
          evidenceCount: result.evidence.length,
        } as unknown as Prisma.InputJsonValue,
      },
    });
  }

  // ------------------------------------------------------------------
  // Stages 3-4: structured debate (challenge round + response round)
  // ------------------------------------------------------------------

  /** Debate round 1: challenger agents probe the findings of producer agents. */
  private async runDebateChallenges(
    analysisId: string,
    decision: DecisionContext,
    findings: DebateFindingRef[]
  ): Promise<void> {
    const ctx: DebateContext = { analysisId, decision, findings };
    const turns: {
      challenger: AgentType;
      target: AgentType;
      selected: DebateFindingRef[];
    }[] = [];
    for (const challenger of CHALLENGERS) {
      for (const target of DEBATE_TARGETS) {
        const targetFindings = findings.filter((f) => f.agent === agentName(target));
        if (targetFindings.length === 0) continue;
        turns.push({ challenger, target, selected: pickChallengeTargets(targetFindings) });
      }
    }
    await mapWithConcurrency(turns, DEBATE_CONCURRENCY, async (t) => {
      if (await this.isCancelled(analysisId)) return;
      await this.generateDebateTurn(
        analysisId,
        ctx,
        t.challenger,
        t.target,
        t.selected,
        1,
        'challenge'
      );
    });
  }

  /** Debate round 2: authors respond to the challenges they received. */
  private async runDebateResponses(
    analysisId: string,
    decision: DecisionContext,
    findings: DebateFindingRef[]
  ): Promise<void> {
    const ctx: DebateContext = { analysisId, decision, findings };
    const round1 = await this.prisma.debateMessage.findMany({
      where: { analysisId, round: 1 },
      orderBy: { createdAt: 'asc' },
    });
    const byTarget = new Map<string, typeof round1>();
    for (const m of round1) {
      if (!m.targetAgent) continue;
      const list = byTarget.get(m.targetAgent) ?? [];
      list.push(m);
      byTarget.set(m.targetAgent, list);
    }
    const responses: {
      authorType: AgentType;
      challenges: { authorAgent: string; content: string; referencedFindingId: string }[];
    }[] = [];
    for (const [targetName, msgs] of byTarget) {
      const authorType = DEBATE_TARGETS.find((t) => agentName(t) === targetName);
      if (!authorType) continue;
      responses.push({
        authorType,
        challenges: msgs.map((c) => ({
          authorAgent: c.authorAgent,
          content: c.content,
          referencedFindingId: (c.referencedFindings as string[] | null)?.[0] ?? '',
        })),
      });
    }
    await mapWithConcurrency(responses, DEBATE_CONCURRENCY, async (r) => {
      if (await this.isCancelled(analysisId)) return;
      await this.generateDebateTurn(
        analysisId,
        ctx,
        r.authorType,
        null,
        [],
        2,
        'response',
        r.challenges
      );
    });
  }

  /**
   * Marks round-1 challenges RESOLVED when a later-round message references the
   * same finding, UNRESOLVED otherwise. Gives the Judge and UI a clean signal
   * of which disputes survived the debate.
   */
  private async resolveDebate(analysisId: string): Promise<void> {
    const messages = await this.prisma.debateMessage.findMany({
      where: { analysisId },
      orderBy: { createdAt: 'asc' },
    });
    if (messages.length === 0) return;

    // A challenge is resolved when the challenged agent answers in a later
    // round (matched by authorAgent === challenge.targetAgent) or references
    // the same finding.
    const responders = new Set<string>();
    const laterRefs = new Set<string>();
    for (const m of messages) {
      if (m.round <= 1) continue;
      if (m.authorAgent) responders.add(m.authorAgent);
      for (const id of (m.referencedFindings as string[] | null) ?? []) laterRefs.add(id);
    }

    for (const m of messages) {
      if (m.resolutionStatus !== 'PENDING' || m.messageType !== 'CHALLENGE' || m.round !== 1) continue;
      const refs = (m.referencedFindings as string[] | null) ?? [];
      const resolved =
        (m.targetAgent != null && responders.has(m.targetAgent)) ||
        refs.some((id) => laterRefs.has(id));
      await this.prisma.debateMessage.update({
        where: { id: m.id },
        data: { resolutionStatus: resolved ? 'RESOLVED' : 'UNRESOLVED' },
      });
    }
  }

  private async generateDebateTurn(
    analysisId: string,
    ctx: DebateContext,
    authorType: AgentType,
    targetType: AgentType | null,
    targetFindings: DebateFindingRef[],
    round: number,
    kind: 'challenge' | 'response',
    challenges?: { authorAgent: string; content: string; referencedFindingId: string }[]
  ): Promise<void> {
    const authorName = agentName(authorType);
    const targetName = targetType ? agentName(targetType) : null;

    try {
      const prompt =
        kind === 'challenge' && targetType
          ? buildChallengePrompt(ctx, authorType, targetType, targetFindings)
          : buildResponsePrompt(ctx, authorType, challenges ?? []);

      const firstRef = targetFindings[0] ?? ctx.findings[0];
      const turn = await this.provider.generateStructured(
        prompt,
        DebateTurnSchema,
        {
          model: process.env.MODEL_SPECIALIST,
          system:
            'You are a participant in ORACLE\'s structured agent debate. Produce precise, evidence-referencing challenge or response messages. Never invent findings.',
          temperature: 0.4,
          maxTokens: 2048,
          fixture:
            this.provider.name === 'mock' && firstRef
              ? debateFixture(
                  authorName,
                  targetName ?? 'all',
                  kind,
                  firstRef.id,
                  firstRef.title
                )
              : undefined,
        }
      );

      for (const msg of turn.messages) {
        const created = await this.prisma.debateMessage.create({
          data: {
            analysisId,
            round,
            authorAgent: msg.authorAgent || authorName,
            targetAgent: msg.targetAgent || targetName,
            messageType: msg.messageType,
            content: msg.content,
            referencedFindings: [msg.referencedFindingId] as unknown as Prisma.InputJsonValue,
            resolutionStatus: 'PENDING',
          },
        });
        this.emit(analysisId, 'debate.message', {
          messageId: created.id,
          round,
          authorAgent: created.authorAgent,
          targetAgent: created.targetAgent,
          messageType: created.messageType,
          content: created.content,
        });
      }
    } catch (error) {
      this.logger.warn(`Debate turn ${authorName}→${targetName ?? '*'} failed: ${String(error)}`);
    }
  }

  // ------------------------------------------------------------------
  // Stage 5: Judge verdict
  // ------------------------------------------------------------------

  private async runJudge(analysisId: string, decision: DecisionContext): Promise<void> {
    await this.setStage(analysisId, 'EVALUATING', 'verdict', 78);

    const execution = await this.prisma.agentExecution.create({
      data: { analysisId, agentType: 'JUDGE', status: 'RUNNING', startedAt: new Date(), attempt: 1 },
    });
    this.emit(analysisId, 'agent.started', { agent: 'JUDGE' });

    try {
      const [findingRows, evidenceRows, debateRows] = await Promise.all([
        this.prisma.finding.findMany({
          where: { analysisId },
          include: { agentExecution: { select: { agentType: true } } },
          orderBy: { createdAt: 'asc' },
        }),
        this.prisma.evidence.findMany({ where: { analysisId } }),
        this.prisma.debateMessage.findMany({ where: { analysisId }, orderBy: [{ round: 'asc' }, { createdAt: 'asc' }] }),
      ]);

      const verdict = await this.judge.execute({
        analysisId,
        decision,
        findings: findingRows.map(
          (f): JudgeFinding => ({
            agent: f.agentExecution?.agentType.toLowerCase() ?? 'unknown',
            category: f.category.toLowerCase(),
            title: f.title,
            description: f.description,
            confidence: f.confidence,
          })
        ),
        evidence: evidenceRows.map(
          (e): JudgeEvidence => ({
            title: e.title,
            url: e.url,
            publisher: e.publisher,
            publishedAt: e.publishedAt?.toISOString() ?? null,
          })
        ),
        debateMessages: debateRows.map(
          (m): JudgeDebateMessage => ({
            round: m.round,
            authorAgent: m.authorAgent,
            targetAgent: m.targetAgent,
            messageType: m.messageType,
            content: m.content,
            resolutionStatus: m.resolutionStatus,
          })
        ),
      });

      await this.prisma.verdict.create({
        data: {
          analysisId,
          summary: verdict.summary,
          assessment: verdict.assessment,
          strengths: verdict.strengths as unknown as Prisma.InputJsonValue,
          weaknesses: verdict.weaknesses as unknown as Prisma.InputJsonValue,
          risks: verdict.risks as unknown as Prisma.InputJsonValue,
          opportunities: verdict.opportunities as unknown as Prisma.InputJsonValue,
          unresolvedAssumptions: verdict.unresolvedAssumptions as unknown as Prisma.InputJsonValue,
          recommendations: verdict.recommendations as unknown as Prisma.InputJsonValue,
          confidence: verdict.confidence,
        },
      });

      await this.prisma.agentExecution.update({
        where: { id: execution.id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          model: process.env.MODEL_JUDGE ?? this.provider.name,
          promptVersion: PROMPT_VERSION,
          output: { findingsCount: findingRows.length, debateCount: debateRows.length } as unknown as Prisma.InputJsonValue,
        },
      });
      this.emit(analysisId, 'agent.completed', { agent: 'JUDGE' });
      this.emit(analysisId, 'verdict.completed', { confidence: verdict.confidence });
      await this.prisma.analysis.update({ where: { id: analysisId }, data: { progress: 85 } });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.agentExecution.update({
        where: { id: execution.id },
        data: { status: 'FAILED', completedAt: new Date(), errorMessage: message.slice(0, 2000) },
      });
      this.emit(analysisId, 'agent.failed', { agent: 'JUDGE', error: message.slice(0, 500) });
      this.logger.warn(`Judge failed for ${analysisId}: ${message}`);
      await this.prisma.analysis.update({ where: { id: analysisId }, data: { progress: 85 } });
    }
  }

  // ------------------------------------------------------------------
  // Stages 6-8: scenario generation + deterministic simulation
  // ------------------------------------------------------------------

  private async runScenarios(analysisId: string, decision: DecisionContext): Promise<void> {
    await this.setStage(analysisId, 'SIMULATING', 'scenarios', 88);

    const execution = await this.prisma.agentExecution.create({
      data: { analysisId, agentType: 'SIMULATOR', status: 'RUNNING', startedAt: new Date(), attempt: 1 },
    });
    this.emit(analysisId, 'agent.started', { agent: 'SIMULATOR' });

    try {
      const [verdict, riskFindings] = await Promise.all([
        this.prisma.verdict.findUnique({ where: { analysisId } }),
        this.prisma.finding.findMany({
          where: { analysisId, category: 'RISK' },
          select: { title: true },
          take: 8,
        }),
      ]);

      const scenarioSet = await this.simulator.execute({
        analysisId,
        decision,
        verdictSummary: verdict?.summary,
        keyRisks: riskFindings.map((r) => r.title),
      });

      for (const draft of scenarioSet.scenarios) {
        await this.persistScenario(analysisId, draft);
      }

      await this.prisma.agentExecution.update({
        where: { id: execution.id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          model: process.env.MODEL_SIMULATOR ?? this.provider.name,
          promptVersion: PROMPT_VERSION,
          output: { scenarios: scenarioSet.scenarios.length } as unknown as Prisma.InputJsonValue,
        },
      });
      this.emit(analysisId, 'agent.completed', { agent: 'SIMULATOR', scenarios: scenarioSet.scenarios.length });
      this.emit(analysisId, 'simulation.completed', { scenarios: scenarioSet.scenarios.length });
      await this.prisma.analysis.update({ where: { id: analysisId }, data: { progress: 95 } });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.agentExecution.update({
        where: { id: execution.id },
        data: { status: 'FAILED', completedAt: new Date(), errorMessage: message.slice(0, 2000) },
      });
      this.emit(analysisId, 'agent.failed', { agent: 'SIMULATOR', error: message.slice(0, 500) });
      this.logger.warn(`Simulator failed for ${analysisId}: ${message}`);
      await this.prisma.analysis.update({ where: { id: analysisId }, data: { progress: 95 } });
    }
  }

  private async persistScenario(analysisId: string, draft: ScenarioDraft) {
    const variables = (draft.variables ?? {}) as Record<string, unknown>;
    const simulation = runSimulation(variables);

    const scenario = await this.prisma.scenario.create({
      data: {
        analysisId,
        parentScenarioId: null,
        name: draft.name,
        scenarioType: draft.scenarioType,
        description: draft.description,
        assumptions: draft.assumptions as unknown as Prisma.InputJsonValue,
        variables: variables as unknown as Prisma.InputJsonValue,
        outcomes: {
          measurable: simulation.measurable,
          model: simulation.model,
          engineVersion: simulation.engineVersion,
          reason: simulation.reason ?? null,
          appliedDefaults: simulation.appliedDefaults,
          totals: simulation.totals ?? null,
        } as unknown as Prisma.InputJsonValue,
        risks: draft.risks as unknown as Prisma.InputJsonValue,
        recommendations: draft.recommendations as unknown as Prisma.InputJsonValue,
      },
    });

    if (simulation.measurable && simulation.monthly) {
      await this.prisma.simulationRun.create({
        data: {
          scenarioId: scenario.id,
          input: variables as unknown as Prisma.InputJsonValue,
          output: {
            measurable: true,
            model: simulation.model,
            engineVersion: simulation.engineVersion,
            appliedDefaults: simulation.appliedDefaults,
            monthly: simulation.monthly,
            totals: simulation.totals,
          } as unknown as Prisma.InputJsonValue,
          engineVersion: simulation.engineVersion,
          seed: null,
        },
      });
    }

    this.emit(analysisId, 'scenario.created', {
      scenarioId: scenario.id,
      name: draft.name,
      type: draft.scenarioType,
      measurable: simulation.measurable,
    });
    return scenario;
  }

  // ------------------------------------------------------------------
  // Shared helpers
  // ------------------------------------------------------------------

  private async loadFindingsForDebate(analysisId: string): Promise<DebateFindingRef[]> {
    const rows = await this.prisma.finding.findMany({
      where: { analysisId },
      include: { agentExecution: { select: { agentType: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((f) => ({
      id: f.id,
      agent: f.agentExecution?.agentType.toLowerCase() ?? 'unknown',
      category: f.category.toLowerCase(),
      title: f.title,
      description: f.description,
      confidence: f.confidence,
    }));
  }

  private async markFailed(analysisId: string, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    await this.prisma.analysis
      .update({
        where: { id: analysisId },
        data: { status: 'FAILED', completedAt: new Date() },
      })
      .catch(() => undefined);
    this.emit(analysisId, 'analysis.failed', { error: message.slice(0, 500) });
  }
}

// Findings most worth challenging: weakest categories first, then lowest confidence.
const CHALLENGE_PRIORITY: Record<string, number> = {
  assumption: 0,
  weakness: 1,
  risk: 2,
  opportunity: 3,
  recommendation: 4,
};

/** Runs async tasks with a bounded concurrency limit, preserving order of completion irrelevant. */
async function mapWithConcurrency<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const item = items[index++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

function pickChallengeTargets(findings: DebateFindingRef[]): DebateFindingRef[] {
  return [...findings]
    .sort(
      (a, b) =>
        (CHALLENGE_PRIORITY[a.category] ?? 9) - (CHALLENGE_PRIORITY[b.category] ?? 9) ||
        a.confidence - b.confidence
    )
    .slice(0, FINDINGS_PER_CHALLENGE);
}

function agentName(type: AgentType): string {
  return type.toLowerCase();
}

function parseDate(value?: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toDecisionContext(decision: {
  id: string;
  title: string;
  description: string;
  objective: string;
  category: string | null;
  context: Prisma.JsonValue;
  constraints: Prisma.JsonValue;
  timeHorizon: string | null;
  successCriteria: Prisma.JsonValue;
}): DecisionContext {
  return {
    id: decision.id,
    title: decision.title,
    description: decision.description,
    objective: decision.objective,
    category: decision.category,
    context: decision.context,
    constraints: decision.constraints,
    timeHorizon: decision.timeHorizon,
    successCriteria: decision.successCriteria,
  };
}
