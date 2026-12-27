import { Injectable, Logger } from '@nestjs/common';
import {
  buildChallengePrompt,
  buildFollowUpPrompt,
  buildResponsePrompt,
  createRoutedAIProvider,
  createSearchProvider,
  createSpecialistAgents,
  debateFixture,
  fallbackAssignment,
  planAssignments,
  DebateTurnSchema,
  JudgeAgent,
  SimulatorAgent,
  type Agent,
  type AgentExecutionMeta,
  type AgentInput,
  type AIProvider,
  type Assignment,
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
import type { AnalysisEventType, AnalysisStatus, AgentType } from '@oracle/contracts';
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
// Per-agent wall-clock budget. The router adds its own per-call timeout;
// this bounds the whole agent execution (search + generation + retries).
const AGENT_TIMEOUT_MS = Number(process.env.AGENT_TIMEOUT_MS) || 180_000;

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
// Briefing is a nicety: a slow model must not hold up the investigation.
const PLANNING_TIMEOUT_MS = 20_000;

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
    this.provider = createRoutedAIProvider();
    const search: SearchProvider = createSearchProvider();
    this.agents = createSpecialistAgents(this.provider, search);
    this.judge = new JudgeAgent(this.provider);
    this.simulator = new SimulatorAgent(this.provider);
  }

  isRunning(analysisId: string): boolean {
    return this.running.has(analysisId);
  }

  /** How long an unfinished analysis can be silent before it counts as abandoned. */
  static readonly STALE_MS = AGENT_TIMEOUT_MS + 60_000;

  /**
   * Makes an interrupted analysis runnable again from its last finished step.
   * Returns false when there is nothing to do, or something else is still on it.
   */
  async prepareResume(analysisId: string): Promise<boolean> {
    if (this.running.has(analysisId)) {
      // Stopped, then wanted back before its last step had finished: just un-stop it.
      const now = await this.prisma.analysis.findUnique({ where: { id: analysisId } });
      if (now?.status === 'CANCELLED') {
        await this.prisma.analysis.updateMany({
          where: { id: analysisId, status: 'CANCELLED' },
          data: { status: statusAt(now.pipelineCursor ?? 'planning'), completedAt: null },
        });
      }
      return false;
    }
    const analysis = await this.prisma.analysis.findUnique({
      where: { id: analysisId },
      include: { verdict: { select: { id: true } }, _count: { select: { scenarios: true } } },
    });
    if (!analysis) return false;

    let cursor = analysis.pipelineCursor ?? 'planning';
    if (analysis.status === 'COMPLETED') {
      // Finished, but the Judge or the Simulator had failed.
      if (analysis.verdict && analysis._count.scenarios > 0) return false;
      cursor = analysis.verdict ? 'scenarios' : 'judge';
    } else if (!TERMINAL_ANALYSIS_STATUSES.includes(analysis.status)) {
      const last = await this.prisma.analysisEvent.findFirst({
        where: { analysisId },
        orderBy: { seq: 'desc' },
        select: { createdAt: true },
      });
      const seen = Math.max(last?.createdAt.getTime() ?? 0, analysis.updatedAt.getTime());
      if (Date.now() - seen < OrchestratorService.STALE_MS) return false;
    }

    // Matching on updatedAt lets only one of several simultaneous requests win.
    const claimed = await this.prisma.analysis.updateMany({
      where: { id: analysisId, status: analysis.status, updatedAt: analysis.updatedAt },
      data: { status: statusAt(cursor), pipelineCursor: cursor, completedAt: null },
    });
    if (claimed.count === 0) return false;
    await this.prisma.agentExecution.deleteMany({
      where: { analysisId, agentType: { in: ['JUDGE', 'SIMULATOR'] }, status: { not: 'COMPLETED' } },
    });
    await this.emit(analysisId, 'analysis.stage_changed', { stage: 'resumed', resumed: true });
    return true;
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
    try {
      return await this.stepUntil(analysisId, Date.now() + budgetMs);
    } finally {
      // The host may freeze this process the moment it answers.
      await this.events.flush(analysisId);
    }
  }

  private async stepUntil(analysisId: string, deadline: number): Promise<{ done: boolean }> {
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
      const assignments = await this.briefSpecialists(decision);
      // Awaited: the agent steps read their assignment back from this event.
      await this.emit(analysisId, 'analysis.started', { decisionId: analysis.decisionId, assignments });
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
        // Anything half-saved by an interrupted attempt would show up twice.
        if (existing) await this.prisma.finding.deleteMany({ where: { analysisId, agentExecutionId: existing.id } });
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
      await this.setCursor(analysisId, `debate:exchange:${DEBATE_TARGETS[0]}`);
      return true;
    }

    // One exchange per step: a specialist's findings are challenged (round 1)
    // that specialist answers (round 2), and a challenger says whether that
    // settled it (round 3) before the table moves on.
    if (cursor.startsWith('debate:exchange:')) {
      const target = cursor.slice('debate:exchange:'.length) as AgentType;
      const idx = DEBATE_TARGETS.indexOf(target);
      const findings = await this.loadFindingsForDebate(analysisId);
      if (idx !== -1) {
        await this.runDebateChallenges(analysisId, decision, findings, target);
        await this.runDebateResponses(analysisId, decision, findings, target);
        await this.runDebateFollowUp(analysisId, decision, findings, target);
      }
      const next = idx === -1 ? undefined : DEBATE_TARGETS[idx + 1];
      if (next) {
        await this.prisma.analysis.update({
          where: { id: analysisId },
          data: { progress: 60 + (idx + 1) * 4 },
        });
        await this.setCursor(analysisId, `debate:exchange:${next}`);
      } else {
        await this.finishDebate(analysisId);
      }
      return true;
    }

    // Analyses that were mid-debate when exchanges were introduced.
    if (cursor === 'debate:2') {
      const findings = await this.loadFindingsForDebate(analysisId);
      for (const target of DEBATE_TARGETS) {
        await this.runDebateResponses(analysisId, decision, findings, target);
      }
      await this.finishDebate(analysisId);
      return true;
    }

    if (cursor === 'judge') {
      const judged = await this.prisma.verdict.count({ where: { analysisId } });
      if (judged === 0) await this.runJudge(analysisId, decision);
      await this.setCursor(analysisId, 'scenarios');
      return true;
    }

    if (cursor === 'scenarios') {
      const imagined = await this.prisma.scenario.count({ where: { analysisId } });
      if (imagined === 0) await this.runScenarios(analysisId, decision);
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
    return this.events.publish(analysisId, { type, data });
  }

  private async briefSpecialists(decision: DecisionContext): Promise<Assignment[]> {
    try {
      return await withTimeout(
        planAssignments(this.provider, decision, SPECIALIST_AGENTS),
        PLANNING_TIMEOUT_MS,
        'Briefing'
      );
    } catch (error) {
      this.logger.warn(`Briefing fell back to defaults: ${String(error)}`);
      return SPECIALIST_AGENTS.map((a) => fallbackAssignment(a, decision));
    }
  }

  /** The assignment ORACLE gave this specialist, read back from the event log. */
  private async loadAssignment(
    analysisId: string,
    agentType: AgentType,
    decision: DecisionContext
  ): Promise<Assignment> {
    const row = await this.prisma.analysisEvent.findFirst({
      where: { analysisId, type: 'analysis.started' },
      orderBy: { seq: 'desc' },
      select: { data: true },
    });
    const planned = (row?.data as { assignments?: Assignment[] } | null)?.assignments;
    return (
      planned?.find((a) => a.agent === agentType && a.focus && a.narration) ??
      fallbackAssignment(agentType, decision)
    );
  }

  private async finishDebate(analysisId: string): Promise<void> {
    await this.resolveDebate(analysisId);
    const [messages, unresolved] = await Promise.all([
      this.prisma.debateMessage.count({ where: { analysisId } }),
      this.prisma.debateMessage.count({ where: { analysisId, resolutionStatus: 'UNRESOLVED' } }),
    ]);
    this.emit(analysisId, 'debate.completed', { messages, unresolved });
    await this.prisma.analysis.update({ where: { id: analysisId }, data: { progress: 72 } });
    await this.setCursor(analysisId, 'judge');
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

    const assignment = await this.loadAssignment(analysisId, agentType, decision);
    const input: AgentInput = {
      analysisId,
      agentType,
      decision,
      context: { analysisId, decision, notes: assignment.focus },
    };

    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_AGENT_ATTEMPTS; attempt++) {
      // Single meta object shared with the provider call — the router writes
      // provider/model back onto it, and we persist it after success.
      const meta: AgentExecutionMeta = {
        attempt,
        onProgress: (info) =>
          this.emit(analysisId, 'agent.progress', { agent: agentType, ...info }),
        onFallback: (info) =>
          this.emit(analysisId, 'provider.fallback', {
            agent: agentType,
            from: info.from,
            to: info.to,
            reason: info.reason,
          }),
      };
      try {
        await this.prisma.agentExecution.update({
          where: { id: execId },
          data: { status: 'RUNNING', attempt, startedAt: new Date(), errorMessage: null },
        });
        if (attempt === 1) {
          this.emit(analysisId, 'agent.started', {
            agent: agentType,
            focus: assignment.focus,
            narration: assignment.narration,
          });
        } else {
          this.emit(analysisId, 'agent.thinking', {
            agent: agentType,
            attempt,
            message: 'Retrying after a transient failure',
          });
        }

        const result = await withTimeout(
          agent.execute(input, meta),
          AGENT_TIMEOUT_MS,
          `Agent ${agentType}`
        );
        await this.persistAgentResult(analysisId, execId, agentType, result, meta);

        this.emit(analysisId, 'agent.output', {
          agent: agentType,
          summary: clipText(result.summary, 400),
          provider: meta.provider ?? null,
          model: meta.model ?? null,
        });
        this.emit(analysisId, 'agent.completed', {
          agent: agentType,
          findingsCount: result.findings.length,
          evidenceCount: result.evidence.length,
          summary: clipText(result.summary, 400),
          ...(result.spoken_summary ? { spoken_summary: result.spoken_summary } : {}),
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
    result: StructuredAgentResult,
    meta?: AgentExecutionMeta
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
        confidence: created.confidence,
      });
    }

    await this.prisma.agentExecution.update({
      where: { id: executionId },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        model: formatExecutionModel(meta) ?? process.env.MODEL_SPECIALIST ?? this.provider.name,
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

  private async loadDiscussion(analysisId: string): Promise<DebateContext['discussion']> {
    return this.prisma.debateMessage.findMany({
      where: { analysisId },
      orderBy: { createdAt: 'asc' },
      select: { authorAgent: true, targetAgent: true, content: true },
    });
  }

  /** Debate round 1: challenger agents probe the findings of one producer agent. */
  private async runDebateChallenges(
    analysisId: string,
    decision: DecisionContext,
    findings: DebateFindingRef[],
    target: AgentType
  ): Promise<void> {
    // Retry safety: a re-run of this step must not challenge the same agent twice.
    const already = await this.prisma.debateMessage.count({
      where: { analysisId, round: 1, targetAgent: agentName(target) },
    });
    if (already > 0) return;
    const turns: {
      challenger: AgentType;
      target: AgentType;
      selected: DebateFindingRef[];
    }[] = [];
    const targetFindings = findings.filter((f) => f.agent === agentName(target));
    if (targetFindings.length === 0) return;
    // Alternate who goes last: they also get the follow-up in round 3.
    const order = DEBATE_TARGETS.indexOf(target) % 2 ? [...CHALLENGERS].reverse() : CHALLENGERS;
    for (const challenger of order) {
      turns.push({ challenger, target, selected: pickChallengeTargets(targetFindings) });
    }
    // One at a time, so the second challenger has heard the first.
    for (const t of turns) {
      if (await this.isCancelled(analysisId)) return;
      const discussion = await this.loadDiscussion(analysisId);
      const ctx: DebateContext = { analysisId, decision, findings, discussion };
      await this.generateDebateTurn(
        analysisId,
        ctx,
        t.challenger,
        t.target,
        t.selected,
        1,
        'challenge'
      );
    }
  }

  /** Debate round 2: the challenged agent responds to the challenges it received. */
  private async runDebateResponses(
    analysisId: string,
    decision: DecisionContext,
    findings: DebateFindingRef[],
    target: AgentType
  ): Promise<void> {
    const already = await this.prisma.debateMessage.count({
      where: { analysisId, round: 2, authorAgent: agentName(target) },
    });
    if (already > 0) return;
    const discussion = await this.loadDiscussion(analysisId);
    const ctx: DebateContext = { analysisId, decision, findings, discussion };
    const round1 = await this.prisma.debateMessage.findMany({
      where: { analysisId, round: 1, targetAgent: agentName(target) },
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
   * Debate round 3: whoever challenged last reacts to the answer they got. One
   * short turn per exchange, so the argument lands without going in circles.
   */
  private async runDebateFollowUp(
    analysisId: string,
    decision: DecisionContext,
    findings: DebateFindingRef[],
    target: AgentType
  ): Promise<void> {
    if (await this.isCancelled(analysisId)) return;
    const messages = await this.prisma.debateMessage.findMany({
      where: { analysisId },
      orderBy: { createdAt: 'asc' },
    });
    const name = agentName(target);
    if (messages.some((m) => m.round === 3 && m.targetAgent === name)) return;
    const answers = messages.filter((m) => m.round === 2 && m.authorAgent === name);
    const challenge = messages
      .filter((m) => m.round === 1 && m.targetAgent === name)
      .reverse()
      .find((c) => answers.some((a) => a.targetAgent === c.authorAgent));
    const answer = answers.filter((a) => a.targetAgent === challenge?.authorAgent).at(-1);
    const challenger = CHALLENGERS.find((c) => agentName(c) === challenge?.authorAgent);
    if (!challenge || !answer || !challenger) return;

    const referencedFindingId = (challenge.referencedFindings as string[] | null)?.[0] ?? '';
    await this.generateDebateTurn(
      analysisId,
      { analysisId, decision, findings },
      challenger,
      target,
      findings.filter((f) => f.id === referencedFindingId),
      3,
      'followup',
      [{ authorAgent: name, content: challenge.content, referencedFindingId, answer: answer.content }]
    );
  }

  /**
   * Marks round-1 challenges RESOLVED when a later-round message references the
   * same finding, UNRESOLVED otherwise. A challenger who wasn't convinced by the
   * answer (round 3) keeps their challenge open. Gives the Judge and UI a clean signal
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
      const answered =
        (m.targetAgent != null && responders.has(m.targetAgent)) ||
        refs.some((id) => laterRefs.has(id));
      const reaction = messages.find(
        (r) => r.round === 3 && r.authorAgent === m.authorAgent && r.targetAgent === m.targetAgent
      );
      const resolved = answered && reaction?.messageType !== 'COUNTERARGUMENT';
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
    kind: 'challenge' | 'response' | 'followup',
    challenges?: {
      authorAgent: string;
      content: string;
      referencedFindingId: string;
      /** Set for a follow-up: the answer being reacted to. */
      answer?: string;
    }[]
  ): Promise<void> {
    const authorName = agentName(authorType);
    const targetName = targetType ? agentName(targetType) : null;

    try {
      const prompt =
        kind === 'challenge' && targetType
          ? buildChallengePrompt(ctx, authorType, targetType, targetFindings)
          : kind === 'followup' && targetType && challenges?.[0]
            ? buildFollowUpPrompt(ctx, authorType, targetType, challenges[0], challenges[0].answer ?? '')
            : buildResponsePrompt(ctx, authorType, challenges ?? []);

      const firstRef =
        targetFindings[0] ??
        ctx.findings.find((f) => f.id === challenges?.[0]?.referencedFindingId) ??
        ctx.findings[0];
      const turn = await this.provider.generateStructured(
        prompt,
        DebateTurnSchema,
        {
          model: process.env.MODEL_SPECIALIST,
          agentType: authorType,
          onFallback: (info) =>
            this.emit(analysisId, 'provider.fallback', {
              agent: authorType,
              from: info.from,
              to: info.to,
              reason: info.reason,
            }),
          system:
            'You are a participant in ORACLE\'s structured agent debate. Your points are precise and grounded in the findings; your delivery is a real person talking. Never invent findings.',
          temperature: 0.7,
          maxTokens: 2048,
          fixture:
            this.provider.name === 'mock' && firstRef
              ? debateFixture(
                  authorName,
                  targetName ?? 'all',
                  kind,
                  firstRef.id,
                  firstRef.title,
                  challenges?.map((c) => c.authorAgent)
                )
              : undefined,
        }
      );

      const knownFindings = new Set(ctx.findings.map((f) => f.id));
      for (const msg of kind === 'followup' ? turn.messages.slice(0, 1) : turn.messages) {
        const referencedId = knownFindings.has(msg.referencedFindingId)
          ? msg.referencedFindingId
          : (firstRef?.id ?? msg.referencedFindingId);
        // Who is speaking is decided here, never by the model. A reply goes to
        // the agent it names, else to whoever challenged that finding.
        const replyTo = targetName ?? resolveReplyTarget(msg.targetAgent, referencedId, challenges);
        const created = await this.prisma.debateMessage.create({
          data: {
            analysisId,
            round,
            authorAgent: authorName,
            targetAgent: replyTo,
            messageType: msg.messageType,
            content: msg.content,
            referencedFindings: [referencedId] as unknown as Prisma.InputJsonValue,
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
    this.emit(analysisId, 'analysis.synthesizing', { stage: 'verdict' });

    const execution = await this.prisma.agentExecution.create({
      data: { analysisId, agentType: 'JUDGE', status: 'RUNNING', startedAt: new Date(), attempt: 1 },
    });
    this.emit(analysisId, 'agent.started', { agent: 'JUDGE' });

    try {
      const meta: AgentExecutionMeta = {
        onFallback: (info) =>
          this.emit(analysisId, 'provider.fallback', {
            agent: 'JUDGE',
            from: info.from,
            to: info.to,
            reason: info.reason,
          }),
      };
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
            id: f.id,
            agent: f.agentExecution?.agentType.toLowerCase() ?? 'unknown',
            category: f.category.toLowerCase(),
            title: f.title,
            description: f.description,
            confidence: f.confidence,
          })
        ),
        evidence: evidenceRows.map(
          (e): JudgeEvidence => ({
            id: e.id,
            title: e.title,
            url: e.url,
            publisher: e.publisher,
            publishedAt: e.publishedAt?.toISOString() ?? null,
          })
        ),
        debateMessages: debateRows.map(
          (m): JudgeDebateMessage => ({
            id: m.id,
            round: m.round,
            authorAgent: m.authorAgent,
            targetAgent: m.targetAgent,
            messageType: m.messageType,
            content: m.content,
            resolutionStatus: m.resolutionStatus,
          })
        ),
      }, meta);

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
          model: formatExecutionModel(meta) ?? process.env.MODEL_JUDGE ?? this.provider.name,
          promptVersion: PROMPT_VERSION,
          output: {
            findingsCount: findingRows.length,
            debateCount: debateRows.length,
            verdict: verdict.detail,
          } as unknown as Prisma.InputJsonValue,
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

      const meta: AgentExecutionMeta = {
        onFallback: (info) =>
          this.emit(analysisId, 'provider.fallback', {
            agent: 'SIMULATOR',
            from: info.from,
            to: info.to,
            reason: info.reason,
          }),
      };
      const scenarioSet = await withTimeout(
        this.simulator.execute(
          {
            analysisId,
            decision,
            verdictSummary: verdict?.summary,
            keyRisks: riskFindings.map((r) => r.title),
          },
          meta
        ),
        AGENT_TIMEOUT_MS,
        'Agent SIMULATOR'
      );

      for (const draft of scenarioSet.scenarios) {
        await this.persistScenario(analysisId, draft);
      }

      await this.prisma.agentExecution.update({
        where: { id: execution.id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          model: formatExecutionModel(meta) ?? process.env.MODEL_SIMULATOR ?? this.provider.name,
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

/** The status a pipeline position belongs to. */
function statusAt(cursor: string): AnalysisStatus {
  if (cursor === 'planning') return 'PLANNING';
  if (cursor.startsWith('agent:')) return 'RUNNING';
  if (cursor.startsWith('debate:')) return 'DEBATING';
  if (cursor === 'judge') return 'EVALUATING';
  return 'SIMULATING';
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

function resolveReplyTarget(
  named: string,
  findingId: string,
  challenges: { authorAgent: string; referencedFindingId: string }[] = []
): string | null {
  const key = named.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return (
    challenges.find((c) => c.authorAgent === key)?.authorAgent ??
    challenges.find((c) => c.referencedFindingId === findingId)?.authorAgent ??
    challenges[0]?.authorAgent ??
    null
  );
}

function clipText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** "provider/model" when the router recorded both, else whatever is known. */
function formatExecutionModel(meta?: AgentExecutionMeta): string | undefined {
  if (!meta) return undefined;
  if (meta.provider && meta.model) return `${meta.provider}/${meta.model}`;
  return meta.model ?? meta.provider;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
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
