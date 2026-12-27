import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  GrownBranchesSchema,
  ScenarioPerspectivesSchema,
  type CreateBranchInput,
  type ScenarioPerspectives,
} from '@oracle/contracts';
import { explainDifference, influence, runSimulation } from '@oracle/simulation-engine';
import { createRoutedAIProvider, grownBranchesFixture, perspectivesFixture, type AIProvider } from '@oracle/agent-engine';
import { SIMULATION_ENGINE_VERSION, SIMULATION_VARIABLES, simulationInputErrors } from '@oracle/shared';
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

  /** Work already under way per scenario, so a second click joins it instead of repeating it. */
  private readonly telling = new Map<string, Promise<ScenarioPerspectives>>();
  private readonly growing = new Map<string, Promise<unknown>>();

  constructor(private readonly prisma: PrismaService) {
    this.provider = createRoutedAIProvider();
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
        parentScenario: { select: { id: true, name: true, variables: true } },
        childScenarios: true,
        simulationRuns: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    });
    if (!scenario || scenario.analysis.userId !== userId) {
      throw new NotFoundException('Scenario not found');
    }
    return scenario;
  }

  /** One scenario, with a calculated account of what drives it and how it left its parent. */
  async detail(userId: string, id: string) {
    const { analysis: _owner, ...scenario } = await this.get(userId, id);
    const variables = asRecord(scenario.variables);
    return {
      ...scenario,
      influence: influence(variables),
      difference: scenario.parentScenario
        ? explainDifference(asRecord(scenario.parentScenario.variables), variables)
        : null,
    };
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
    const id = input.requestId ? `br_${input.requestId}` : undefined;
    if (id) {
      const existing = await this.findRepeat(id, parent.id);
      if (existing) return existing;
    }

    const parentVariables = asRecord(parent.variables);
    const merged = { ...parentVariables, ...(input.variables ?? {}) };
    // Only what the person sent is judged. A parent's own odd values aren't their mistake.
    const wrong = Object.fromEntries(
      Object.entries(simulationInputErrors(merged)).filter(([key]) => key in (input.variables ?? {}))
    );
    if (Object.keys(wrong).length > 0) {
      throw new BadRequestException({ message: 'Some of these numbers can’t be simulated.', errors: wrong });
    }
    try {
      return await this.saveBranch(parent, {
        id,
        name: input.name,
        scenarioType: 'CUSTOM',
        description: input.note || `Branch of "${parent.name}" with modified assumptions.`,
        changed: input.changedAssumptions,
        variablesChanged: input.variables ?? {},
        origin: 'person',
        risks: (parent.risks as string[]) ?? [],
        recommendations: (parent.recommendations as string[]) ?? [],
      });
    } catch (error) {
      // The same request arrived twice at once: the first one won, so return that.
      const existing = id && isDuplicate(error) ? await this.findRepeat(id, parent.id) : null;
      if (existing) return existing;
      throw error;
    }
  }

  private async findRepeat(id: string, parentId: string) {
    const existing = await this.prisma.scenario.findUnique({ where: { id } });
    if (existing && existing.parentScenarioId !== parentId) {
      throw new ConflictException('That request was already used for another branch.');
    }
    return existing;
  }

  /** Calculates a branch and stores it with its run. Never touches the parent. */
  private async saveBranch(
    parent: { id: string; analysisId: string; name: string; assumptions: unknown; variables: unknown },
    branch: {
      id?: string;
      name: string;
      scenarioType: 'OPTIMISTIC' | 'BASELINE' | 'ADVERSE' | 'CUSTOM';
      description: string;
      changed: Record<string, unknown>;
      variablesChanged: Record<string, number>;
      origin: 'person' | 'oracle';
      risks: string[];
      recommendations: string[];
    }
  ) {
    const parentAssumptions = asRecord(parent.assumptions);
    // For branches of branches, inherit the parent's effective assumptions
    // (its inherited set plus its own changes), not just the root snapshot.
    const inherited = isSnapshot(parentAssumptions)
      ? { ...parentAssumptions.inherited, ...parentAssumptions.changed }
      : parentAssumptions;
    const variables = { ...asRecord(parent.variables), ...branch.variablesChanged };
    const simulation = runSimulation(variables);

    return this.prisma.scenario.create({
      data: {
        ...(branch.id ? { id: branch.id } : {}),
        analysisId: parent.analysisId,
        parentScenarioId: parent.id,
        name: branch.name.slice(0, 200),
        scenarioType: branch.scenarioType,
        description: branch.description,
        assumptions: {
          inherited,
          changed: branch.changed,
          variablesChanged: branch.variablesChanged,
          origin: branch.origin,
          snapshotAt: new Date().toISOString(),
        } as unknown as Prisma.InputJsonValue,
        variables: variables as unknown as Prisma.InputJsonValue,
        outcomes: {
          measurable: simulation.measurable,
          model: simulation.model,
          engineVersion: simulation.engineVersion,
          reason: simulation.reason ?? null,
          appliedDefaults: simulation.appliedDefaults,
          totals: simulation.totals ?? null,
        } as unknown as Prisma.InputJsonValue,
        risks: branch.risks,
        recommendations: branch.recommendations,
        ...(simulation.measurable && simulation.monthly
          ? {
              simulationRuns: {
                create: {
                  input: variables as unknown as Prisma.InputJsonValue,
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
              },
            }
          : {}),
      },
    });
  }

  /**
   * Opens a scenario into two or three narrower futures. The model proposes what
   * is different about each; the engine calculates them. Asking again returns
   * the ones already there.
   */
  async grow(userId: string, scenarioId: string) {
    const parent = await this.get(userId, scenarioId);
    const running = this.growing.get(scenarioId);
    if (running) return running;
    const work = this.growOnce(parent).finally(() => this.growing.delete(scenarioId));
    this.growing.set(scenarioId, work);
    return work;
  }

  private async growOnce(parent: Awaited<ReturnType<ScenariosService['get']>>) {
    const existing = parent.childScenarios.filter((c) => asRecord(c.assumptions).origin === 'oracle');
    if (existing.length > 0) return existing;

    const variables = asRecord(parent.variables);
    const known = SIMULATION_VARIABLES.filter((v) => variables[v.key] !== undefined && v.key !== 'months');
    const context = await this.contextFor(parent.analysisId);
    const prompt = `You are the SIMULATOR agent in ORACLE. Open one possible future into 2 or 3 narrower, clearly different futures that could happen inside it.

${context}

## The future to open: ${parent.name} (${parent.scenarioType})
${parent.description}
Assumptions: ${JSON.stringify(parent.assumptions ?? {}).slice(0, 1200)}
Risks: ${JSON.stringify(parent.risks ?? []).slice(0, 600)}
${
  known.length > 0
    ? `Simulation inputs you may change:\n${known.map((v) => `- ${v.key} = ${String(variables[v.key])} (${v.explanation}${v.kind === 'rate' ? ' A share from 0 to 1.' : ''})`).join('\n')}`
    : 'This future has no simulation inputs. Leave "variables" empty.'
}

## Rules
- Each future is one specific development that follows from this decision and the findings, not a generic outcome.
- "name" is 2 to 5 plain words. "description" is one or two sentences saying what happens and why.
- ${known.length > 0 ? 'In "variables", put only the inputs that development would change, with new values. Change at least one, by a plausible amount.' : 'Put what is different in "assumptions".'}
- Do not state results such as profit or revenue. A separate engine calculates those.

Respond with JSON: {"branches":[{"name","description","assumptions":{},"variables":{},"risks":[],"recommendations":[]}]}`;

    const raw = await this.provider.generateStructured(prompt, GrownBranchesSchema, {
      model: process.env.MODEL_SIMULATOR ?? process.env.MODEL_SPECIALIST,
      agentType: 'SIMULATOR',
      system: 'You propose plausible developments. You never compute outcomes and never present a guess as a fact.',
      temperature: 0.6,
      maxTokens: 1600,
      fixture:
        this.provider.name === 'mock' ? grownBranchesFixture({ scenarioName: parent.name, variables }) : undefined,
    });
    const { branches } = GrownBranchesSchema.parse(raw);

    const saved = [];
    for (const b of branches.slice(0, 3)) {
      saved.push(
        await this.saveBranch(parent, {
          name: b.name,
          scenarioType: parent.scenarioType,
          description: b.description,
          changed: b.assumptions,
          variablesChanged: usableVariables(b.variables, variables),
          origin: 'oracle',
          risks: b.risks,
          recommendations: b.recommendations,
        })
      );
    }
    return saved;
  }

  /** What every scenario prompt needs to stay about this decision. */
  private async contextFor(analysisId: string): Promise<string> {
    const [analysis, verdict, findings] = await Promise.all([
      this.prisma.analysis.findUnique({
        where: { id: analysisId },
        include: { decision: { select: { title: true, objective: true, timeHorizon: true } } },
      }),
      this.prisma.verdict.findUnique({ where: { analysisId }, select: { summary: true } }),
      this.prisma.finding.findMany({
        where: { analysisId },
        include: { agentExecution: { select: { agentType: true } } },
        orderBy: { confidence: 'desc' },
        take: 8,
      }),
    ]);
    return `## Decision
${analysis?.decision.title ?? 'Unknown'} — ${analysis?.decision.objective?.slice(0, 300) ?? ''}
Time horizon: ${analysis?.decision.timeHorizon ?? 'unspecified'}

## Verdict
${verdict?.summary ?? 'No verdict.'}

## What the specialists found
${findings.map((f) => `- [${f.agentExecution?.agentType ?? 'AGENT'}] ${f.title}: ${f.description.slice(0, 160)}`).join('\n') || 'Nothing recorded.'}`;
  }

  /**
   * How a scenario unfolds and what each specialist makes of it. Written once,
   * the first time someone opens it, and kept inside `outcomes`.
   */
  async perspectives(userId: string, scenarioId: string): Promise<ScenarioPerspectives> {
    const scenario = await this.get(userId, scenarioId);
    const saved = ScenarioPerspectivesSchema.safeParse(scenario.outcomes);
    if (saved.success && saved.data.perspectives.length > 0 && saved.data.story) return saved.data;

    const running = this.telling.get(scenarioId);
    if (running) return running;
    const work = this.tell(scenario).finally(() => this.telling.delete(scenarioId));
    this.telling.set(scenarioId, work);
    return work;
  }

  private async tell(scenario: Awaited<ReturnType<ScenariosService['get']>>): Promise<ScenarioPerspectives> {
    const outcomes = asRecord(scenario.outcomes);
    const variables = asRecord(scenario.variables);
    const measurable = outcomes.measurable === true;
    const months = typeof variables.months === 'number' ? variables.months : 12;
    const inputs = SIMULATION_VARIABLES.filter((v) => variables[v.key] !== undefined)
      .map((v) => `${v.label}: ${String(variables[v.key])}`)
      .join('; ');
    const parent = scenario.parentScenario;

    const prompt = `You are ORACLE's scenario reviewer. Describe how one possible future could unfold, and give six specialists' short takes on it. It is a possibility, not a prediction.

${await this.contextFor(scenario.analysisId)}

## This future: ${scenario.name} (${scenario.scenarioType})
${scenario.description}
Assumptions: ${JSON.stringify(scenario.assumptions ?? {}).slice(0, 1200)}
${inputs ? `Simulation inputs: ${inputs}` : 'No simulation inputs.'}
Calculated totals: ${JSON.stringify(outcomes.totals ?? null).slice(0, 600)}
Known risks: ${JSON.stringify(scenario.risks ?? []).slice(0, 600)}
${parent ? `It branches from "${parent.name}".` : ''}

## Rules
- Be specific to this decision. No generic business advice.
- Never invent a number. You may use only figures given above.
- "narrative": 3 to 5 plain sentences telling how this future unfolds, in order.
- "opportunities", "risks", "constraints", "dependencies", "wouldChangeIt": at most 3 each, one sentence each. "wouldChangeIt" names developments that would push this future onto a different path.
- "milestones": 3 to 5, in order. ${
      measurable
        ? `"month" is a whole number from 1 to ${months}.`
        : '"when" says the period in words, such as "First weeks". Leave out "month".'
    } "title" is at most 6 words. Set "turningPoint" to true where this future could still go another way. "dependsOn" lists the assumptions or inputs that matter most then, by name.
${parent ? `- "versusParent": what changes compared with "${parent.name}": "risksUp", "risksDown", "opportunitiesGained", "opportunitiesLost". At most 2 each, empty if nothing changes.` : ''}
- "perspectives": exactly one entry per agent, 1-2 sentences, in that agent's voice. Strategist: why this path may succeed. Skeptic: the assumption most likely to fail. Red Team: what breaks it. Researcher: which findings support or contradict it. Advocate: the strongest case for it. Simulator: which inputs matter most.

Agents: ${PERSPECTIVE_AGENTS.join(', ')}
Respond with JSON: {"story":{"narrative","opportunities":[],"risks":[],"constraints":[],"dependencies":[],"wouldChangeIt":[],"milestones":[{${measurable ? '"month"' : '"when"'},"title","detail","turningPoint","dependsOn":[]}]${parent ? ',"versusParent":{}' : ''}},"perspectives":[{"agent":"AGENT_TYPE","take":"..."}]}`;

    const raw = await this.provider.generateStructured(prompt, ScenarioPerspectivesSchema, {
      model: process.env.MODEL_SPECIALIST,
      agentType: 'REPORT',
      system:
        'You write concise, specific scenario descriptions and distinct agent perspectives. You stay honest about uncertainty.',
      temperature: 0.5,
      maxTokens: 2600,
      fixture:
        this.provider.name === 'mock'
          ? perspectivesFixture({
              scenarioName: scenario.name,
              scenarioType: scenario.scenarioType,
              isBranch: !!parent,
            })
          : undefined,
    });
    const result = ScenarioPerspectivesSchema.parse(raw);
    const story = result.story && {
      ...result.story,
      // A milestone outside the simulated period can't be shown on its timeline.
      milestones: result.story.milestones.filter((m) => !measurable || (m.month !== undefined && m.month >= 1 && m.month <= months)),
    };
    const told = { perspectives: result.perspectives.slice(0, 8), story };
    await this.prisma.scenario.update({
      where: { id: scenario.id },
      data: { outcomes: { ...outcomes, ...told } as unknown as Prisma.InputJsonValue },
    });
    return told;
  }

  /** Deterministic comparison of selected scenarios in the same analysis. */
  async compare(userId: string, analysisId: string, scenarioIds: string[]) {
    await getOwnedAnalysis(this.prisma, userId, analysisId);
    const scenarios = await this.prisma.scenario.findMany({
      where: { id: { in: scenarioIds }, analysisId },
      include: { simulationRuns: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });

    // In the order they were picked: everything is compared with the first.
    scenarios.sort((a, b) => scenarioIds.indexOf(a.id) - scenarioIds.indexOf(b.id));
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
        difference: s === scenarios[0] ? null : explainDifference(asRecord(scenarios[0].variables), asRecord(s.variables)),
      };
    });
  }
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const isDuplicate = (error: unknown) => (error as { code?: string } | null)?.code === 'P2002';

/** Keeps the proposed inputs the engine really has and accepts, and that really change something. */
export function usableVariables(
  proposed: Record<string, unknown>,
  current: Record<string, unknown>
): Record<string, number> {
  const numbers = Object.fromEntries(
    Object.entries(proposed)
      .map(([k, v]): [string, unknown] => [k, typeof v === 'string' && v.trim() !== '' ? Number(v) : v])
      .filter(([k, v]) => typeof v === 'number' && current[k] !== undefined && v !== Number(current[k]))
  ) as Record<string, number>;
  const errors = simulationInputErrors({ ...current, ...numbers });
  return Object.fromEntries(Object.entries(numbers).filter(([k]) => !(k in errors)));
}

function isSnapshot(value: Record<string, unknown>): value is {
  inherited: Record<string, unknown>;
  changed: Record<string, unknown>;
} {
  return 'inherited' in value && typeof value.inherited === 'object' && value.inherited !== null;
}
