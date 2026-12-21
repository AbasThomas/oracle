import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ScenarioPerspectivesSchema,
  type CreateBranchInput,
  type ScenarioPerspectives,
} from '@oracle/contracts';
import { runSimulation } from '@oracle/simulation-engine';
import { createAIProvider, perspectivesFixture, type AIProvider } from '@oracle/agent-engine';
import { SIMULATION_ENGINE_VERSION } from '@oracle/shared';
import { Prisma } from '../generated/prisma';
import { PrismaService } from '../prisma/prisma.service';
import { getOwnedAnalysis } from '../common/analysis-access';

const PERSPECTIVE_AGENTS = [
  'STRATEGIST',
  'SKEPTIC',
  'RED_TEAM',
  'RESEARCHER',
  'ADVOCATE',
  'SIMULATOR',
] as const;

@Injectable()
export class ScenariosService {
  private readonly provider: AIProvider;

  constructor(private readonly prisma: PrismaService) {
    this.provider = createAIProvider();
  }

  async listForAnalysis(userId: string, analysisId: string) {
    await getOwnedAnalysis(this.prisma, userId, analysisId);
    return this.prisma.scenario.findMany({
      where: { analysisId },
      orderBy: { createdAt: 'asc' },
      include: {
        childScenarios: { select: { id: true, name: true } },
        simulationRuns: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
  }

  async get(userId: string, id: string) {
    const scenario = await this.prisma.scenario.findUnique({
      where: { id },
      include: {
        analysis: { select: { userId: true } },
        parentScenario: { select: { id: true, name: true } },
        childScenarios: true,
        simulationRuns: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!scenario || scenario.analysis.userId !== userId) {
      throw new NotFoundException('Scenario not found');
    }
    return scenario;
  }

  async children(userId: string, id: string) {
    await this.get(userId, id);
    return this.prisma.scenario.findMany({
      where: { parentScenarioId: id },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createBranch(userId: string, parentId: string, input: CreateBranchInput) {
    const parent = await this.get(userId, parentId);

    const parentAssumptions = (parent.assumptions ?? {}) as Record<string, unknown>;
    // For branches of branches, inherit the parent's effective assumptions
    // (its inherited set plus its own changes), not just the root snapshot.
    const inherited = isSnapshot(parentAssumptions)
      ? { ...parentAssumptions.inherited, ...parentAssumptions.changed }
      : parentAssumptions;
    const changed = input.changedAssumptions;

    // Merge measurable variables: parent variables + explicit overrides.
    const parentVariables = ((parent.variables ?? {}) as Record<string, unknown>) ?? {};
    const mergedVariables = { ...parentVariables, ...(input.variables ?? {}) };
    const simulation = runSimulation(mergedVariables);

    const scenario = await this.prisma.scenario.create({
      data: {
        analysisId: parent.analysisId,
        parentScenarioId: parent.id,
        name: input.name,
        scenarioType: 'CUSTOM',
        description: `Branch of "${parent.name}" with modified assumptions.`,
        assumptions: {
          inherited,
          changed,
          variablesChanged: input.variables ?? {},
          snapshotAt: new Date().toISOString(),
        } as unknown as Prisma.InputJsonValue,
        variables: mergedVariables as unknown as Prisma.InputJsonValue,
        outcomes: {
          measurable: simulation.measurable,
          model: simulation.model,
          engineVersion: simulation.engineVersion,
          reason: simulation.reason ?? null,
          appliedDefaults: simulation.appliedDefaults,
          totals: simulation.totals ?? null,
        } as unknown as Prisma.InputJsonValue,
        risks: (parent.risks as string[]) ?? [],
        recommendations: (parent.recommendations as string[]) ?? [],
      },
    });

    if (simulation.measurable && simulation.monthly) {
      await this.prisma.simulationRun.create({
        data: {
          scenarioId: scenario.id,
          input: mergedVariables as unknown as Prisma.InputJsonValue,
          output: {
            measurable: true,
            model: simulation.model,
            engineVersion: simulation.engineVersion,
            appliedDefaults: simulation.appliedDefaults,
            monthly: simulation.monthly,
            totals: simulation.totals,
          } as unknown as Prisma.InputJsonValue,
          engineVersion: simulation.engineVersion ?? SIMULATION_ENGINE_VERSION,
          seed: null,
        },
      });
    }

    return scenario;
  }

  /**
   * Scenario-specific agent perspectives — one short take per specialist,
   * generated once and cached inside `outcomes.perspectives`.
   */
  async perspectives(userId: string, scenarioId: string): Promise<ScenarioPerspectives> {
    const scenario = await this.get(userId, scenarioId);
    const outcomes = (scenario.outcomes ?? {}) as Record<string, unknown>;
    const cached = outcomes.perspectives as { perspectives?: unknown } | undefined;
    if (cached && Array.isArray(cached.perspectives) && cached.perspectives.length > 0) {
      return { perspectives: cached.perspectives as ScenarioPerspectives['perspectives'] };
    }

    const analysis = await this.prisma.analysis.findUnique({
      where: { id: scenario.analysisId },
      include: { decision: { select: { title: true, objective: true } } },
    });
    const verdict = await this.prisma.verdict.findUnique({
      where: { analysisId: scenario.analysisId },
      select: { summary: true },
    });

    const assumptions = JSON.stringify(scenario.assumptions ?? {}).slice(0, 1200);
    const totals = JSON.stringify(outcomes.totals ?? null).slice(0, 600);
    const risks = JSON.stringify(scenario.risks ?? []).slice(0, 600);

    const prompt = `You are ORACLE's scenario reviewer. Six specialist agents each give ONE short take (1-2 sentences) on how this possible future relates to the decision under investigation. Stay in each agent's voice: Strategist sees paths, Skeptic questions assumptions, Red Team hunts failure modes, Researcher weighs evidence, Advocate builds the strongest case, Simulator speaks in terms of the modeled outcomes. Never invent numbers — reference only the provided totals.

## Decision
${analysis?.decision.title ?? 'Unknown'} — ${analysis?.decision.objective?.slice(0, 300) ?? ''}

## Verdict context
${verdict?.summary ?? 'No verdict.'}

## Scenario: ${scenario.name} (${scenario.scenarioType})
${scenario.description}
Assumptions: ${assumptions}
Simulated totals: ${totals}
Risks: ${risks}

Agents: ${PERSPECTIVE_AGENTS.join(', ')}
Return JSON: {"perspectives": [{"agent": "AGENT_TYPE", "take": "..."}]} — exactly one entry per agent.`;

    const result = await this.provider.generateStructured(
      prompt,
      ScenarioPerspectivesSchema,
      {
        model: process.env.MODEL_SPECIALIST,
        system:
          'You write concise, distinct agent perspectives on a scenario. Each agent must sound different and stay honest about uncertainty.',
        temperature: 0.5,
        maxTokens: 1600,
        fixture:
          this.provider.name === 'mock'
            ? perspectivesFixture({
                scenarioName: scenario.name,
                scenarioType: scenario.scenarioType,
              })
            : undefined,
      }
    );

    const perspectives = result.perspectives.slice(0, 8);
    await this.prisma.scenario.update({
      where: { id: scenario.id },
      data: {
        outcomes: {
          ...outcomes,
          perspectives,
        } as unknown as Prisma.InputJsonValue,
      },
    });
    return { perspectives };
  }

  /** Deterministic comparison of selected scenarios in the same analysis. */
  async compare(userId: string, analysisId: string, scenarioIds: string[]) {
    await getOwnedAnalysis(this.prisma, userId, analysisId);
    const scenarios = await this.prisma.scenario.findMany({
      where: { id: { in: scenarioIds }, analysisId },
      include: { simulationRuns: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });

    return scenarios.map((s) => {
      const outcomes = (s.outcomes ?? {}) as Record<string, unknown>;
      const totals = (outcomes.totals ?? null) as Record<string, unknown> | null;
      const run = s.simulationRuns[0];
      const runOutput = (run?.output ?? {}) as Record<string, unknown>;
      const monthly = (runOutput.monthly ?? null) as { month: number; profit: number }[] | null;

      return {
        id: s.id,
        name: s.name,
        scenarioType: s.scenarioType,
        parentScenarioId: s.parentScenarioId,
        measurable: outcomes.measurable === true,
        model: outcomes.model ?? null,
        engineVersion: outcomes.engineVersion ?? run?.engineVersion ?? null,
        variables: s.variables,
        assumptions: s.assumptions,
        totals,
        // Derived headline metrics for comparison tables.
        metrics: totals
          ? {
              totalRevenue: totals.totalRevenue,
              totalCosts: totals.totalCosts,
              totalProfit: totals.totalProfit,
              finalSubscribers: totals.finalSubscribers,
              breakEvenMonth: totals.breakEvenMonth,
            }
          : null,
        monthlyProfit: monthly?.map((m) => m.profit) ?? null,
        riskCount: Array.isArray(s.risks) ? s.risks.length : 0,
        recommendationCount: Array.isArray(s.recommendations) ? s.recommendations.length : 0,
        risks: s.risks,
        recommendations: s.recommendations,
        createdAt: s.createdAt,
      };
    });
  }
}

function isSnapshot(value: Record<string, unknown>): value is {
  inherited: Record<string, unknown>;
  changed: Record<string, unknown>;
} {
  return 'inherited' in value && typeof value.inherited === 'object' && value.inherited !== null;
}
