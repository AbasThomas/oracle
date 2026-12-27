import { Injectable } from '@nestjs/common';
import { ChatRequestSchema, ChatResponseSchema, type ChatResponse } from '@oracle/contracts';
import { createRoutedAIProvider, chatFixture, type AIProvider } from '@oracle/agent-engine';
import { SIMULATION_VARIABLES } from '@oracle/shared';
import { influence } from '@oracle/simulation-engine';
import { PrismaService } from '../prisma/prisma.service';
import { getOwnedAnalysis } from '../common/analysis-access';
import { usableVariables } from '../scenarios/scenarios.service';

const MAX_CONTEXT_FINDINGS = 8;
const clip = (s: string, n = 240) => (s.length > n ? s.slice(0, n) + '…' : s);

@Injectable()
export class ChatService {
  private readonly provider: AIProvider;

  constructor(private readonly prisma: PrismaService) {
    this.provider = createRoutedAIProvider();
  }

  async answer(userId: string, analysisId: string, body: unknown): Promise<ChatResponse> {
    const input = ChatRequestSchema.parse(body);
    const analysis = await getOwnedAnalysis(this.prisma, userId, analysisId);
    const decision = await this.prisma.decision.findUnique({
      where: { id: analysis.decisionId },
      select: { title: true },
    });
    const decisionTitle = decision?.title ?? 'this decision';

    const [verdict, findings, debateCount, scenarios] = await Promise.all([
      this.prisma.verdict.findUnique({ where: { analysisId } }),
      this.prisma.finding.findMany({
        where: { analysisId },
        orderBy: { createdAt: 'asc' },
        take: MAX_CONTEXT_FINDINGS,
      }),
      this.prisma.debateMessage.count({ where: { analysisId } }),
      this.prisma.scenario.findMany({
        where: { analysisId },
        select: {
          id: true,
          name: true,
          scenarioType: true,
          description: true,
          parentScenarioId: true,
          assumptions: true,
          variables: true,
          outcomes: true,
        },
      }),
    ]);

    const scenarioContext = input.context?.scenarioId
      ? scenarios.find((s) => s.id === input.context?.scenarioId)
      : undefined;

    const variables = (scenarioContext?.variables ?? {}) as Record<string, unknown>;
    const inputs = SIMULATION_VARIABLES.filter((v) => variables[v.key] !== undefined);
    const parent = scenarios.find((s) => s.id === scenarioContext?.parentScenarioId);
    const totalsOf = (s: { outcomes: unknown }) =>
      JSON.stringify((s.outcomes as { totals?: unknown } | null)?.totals ?? 'not calculated');
    const compared = (input.context?.compareIds ?? [])
      .map((id) => scenarios.find((s) => s.id === id))
      .filter((s): s is NonNullable<typeof s> => !!s);
    const futureBlock = scenarioContext
      ? `
## The future the user is looking at: ${scenarioContext.name} (${scenarioContext.scenarioType})
${scenarioContext.description}
${parent ? `Branched from: ${parent.name}, calculated totals ${totalsOf(parent)}` : 'One of the three original futures.'}
Assumptions: ${clip(JSON.stringify(scenarioContext.assumptions ?? {}), 1000)}
Simulation inputs: ${inputs.map((v) => `${v.key} = ${String(variables[v.key])} (${v.label})`).join('; ') || 'none, so nothing here is calculated'}
Calculated totals: ${totalsOf(scenarioContext)}
Inputs by influence (change in total profit if 10% higher, calculated): ${
          influence(variables).map((i) => `${i.key} ${i.effect}`).join('; ') || 'not available'
        }
${compared.length > 1 ? `Being compared: ${compared.map((s) => `${s.name}, totals ${totalsOf(s)}`).join(' | ')}` : ''}

Answer about this future. You cannot run the simulation. If a question needs a different calculation, say it has to be simulated and fill in "proposal" so the user can run it themselves: "name" (2-6 words), "change" (one sentence), "variables" (only the simulation inputs above that would change, with their new values). Never state what the result would be. Leave "proposal" out if no change is being discussed.
`
      : '';

    const findingsBlock = findings
      .map((f) => `- [${f.category}] ${clip(f.title)}: ${clip(f.description, 160)}`)
      .join('\n');

    const prompt = `You are ORACLE's conversational interface. Answer the user's follow-up question about an investigation. Be concise, honest about uncertainty, and ground answers in the provided findings — never invent facts or numbers.

## Decision
Title: ${decisionTitle}
Status: ${analysis.status}

## Verdict
${verdict ? `Summary: ${verdict.summary}\nAssessment: ${verdict.assessment}` : 'Not yet produced.'}

## Key findings (${findings.length} shown)
${findingsBlock || 'None yet.'}

## Debate: ${debateCount} messages exchanged between agents.

## Explored scenarios
${scenarios.map((s) => `- ${s.name} (${s.scenarioType})`).join('\n') || 'None yet.'}
${futureBlock}

## User question
${input.message}

Respond with JSON: {"answer": string, "suggestions": string[] (up to 3 short follow-up questions)${scenarioContext ? ', "proposal"?: {"name","change","variables":{}}' : ''}}`;

    const raw = await this.provider.generateStructured(prompt, ChatResponseSchema, {
      model: process.env.MODEL_SPECIALIST,
      agentType: 'CHAT',
      system:
        'You are ORACLE, a decision-intelligence system. Answer follow-up questions about an investigation using only the provided context.',
      temperature: 0.4,
      maxTokens: 1024,
      fixture:
        this.provider.name === 'mock'
          ? chatFixture({
              decisionTitle,
              verdictAssessment: verdict?.assessment ?? null,
              scenarioNames: scenarios.map((s) => s.name),
              scenarioName: scenarioContext?.name ?? null,
              message: input.message,
              churn: typeof variables.monthlyChurnRate === 'number' ? variables.monthlyChurnRate : null,
            })
          : undefined,
    });

    const result = ChatResponseSchema.parse(raw);
    // Only a change that can really be tried from here is offered.
    const proposed = scenarioContext ? result.proposal : undefined;
    const usable = proposed ? usableVariables(proposed.variables ?? {}, variables) : {};
    return {
      ...(proposed && (inputs.length === 0 || Object.keys(usable).length > 0)
        ? { proposal: { name: proposed.name, change: proposed.change, variables: usable } }
        : {}),
      answer: typeof result.answer === 'string' ? result.answer : String(result.answer ?? ''),
      suggestions: Array.isArray(result.suggestions) ? result.suggestions.slice(0, 5) : [],
    };
  }
}
