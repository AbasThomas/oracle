import { z } from "zod";
import type { AIProvider } from "./providers/types";
import { simulatorFixture } from "./fixtures";
import type { AgentExecutionMeta, DecisionContext } from "./types";

export const ScenarioTypeEnum = z.enum(["OPTIMISTIC", "BASELINE", "ADVERSE"]);

export const ScenarioDraftSchema = z.object({
  name: z.string(),
  scenarioType: ScenarioTypeEnum,
  description: z.string(),
  assumptions: z.record(z.unknown()).default({}),
  variables: z.record(z.unknown()).default({}),
  risks: z.array(z.string()).default([]),
  recommendations: z.array(z.string()).default([]),
});

export const ScenarioSetSchema = z.object({
  scenarios: z.array(ScenarioDraftSchema).min(1).max(5),
});

export type ScenarioDraft = z.infer<typeof ScenarioDraftSchema>;
export type ScenarioSet = z.infer<typeof ScenarioSetSchema>;

type RawScenarioSet = z.input<typeof ScenarioSetSchema>;

export function normalizeScenarioSet(raw: RawScenarioSet): ScenarioSet {
  const scenarios = (raw.scenarios ?? [])
    .filter((s) => s.name && s.scenarioType && s.description)
    .map((s) => ({
      name: s.name!,
      scenarioType: s.scenarioType!,
      description: s.description!,
      assumptions: s.assumptions ?? {},
      variables: s.variables ?? {},
      risks: s.risks ?? [],
      recommendations: s.recommendations ?? [],
    }));
  return { scenarios };
}

export interface SimulatorInput {
  analysisId: string;
  decision: DecisionContext;
  verdictSummary?: string;
  keyRisks: string[];
}

const BUSINESS_VARIABLES_HINT = `For measurable business-style decisions, "variables" should use these keys when applicable: initialSubscribers (number), monthlyPrice (number), monthlyChurnRate (0-1), monthlyGrowthRate (0-1), operatingCosts (number/month), upfrontInvestment (number), months (integer 3-36). Omit keys that do not apply — never invent values.`;

export class SimulatorAgent {
  constructor(private readonly provider: AIProvider) {}

  async execute(input: SimulatorInput, meta?: AgentExecutionMeta): Promise<ScenarioSet> {
    const execMeta = meta ?? {};
    const prompt = `You are the SIMULATOR agent in ORACLE. Generate plausible alternative futures for this decision. Produce exactly 3 scenarios: one OPTIMISTIC, one BASELINE, one ADVERSE.

## Decision
Title: ${input.decision.title}
Objective: ${input.decision.objective}
Description: ${input.decision.description}
Constraints: ${JSON.stringify(input.decision.constraints ?? [])}
Time horizon: ${input.decision.timeHorizon ?? "unspecified"}

## Verdict context
${input.verdictSummary ?? "No verdict available."}
Key risks: ${input.keyRisks.slice(0, 8).join("; ") || "none listed"}

## Instructions
- Each scenario needs a distinct, internally consistent set of assumptions and variables.
- Quantitative variables must be plausible given the decision context — label uncertainty in assumptions.
- ${BUSINESS_VARIABLES_HINT}
- Risks and recommendations should be specific to that future, not generic.

Respond with JSON: {"scenarios":[{"name","scenarioType","description","assumptions":{},"variables":{},"risks":[],"recommendations":[]}]}`;

    const result = normalizeScenarioSet(
      await this.provider.generateStructured(prompt, ScenarioSetSchema, {
        model: execMeta.model ?? process.env.MODEL_SIMULATOR ?? process.env.MODEL_SPECIALIST,
        agentType: "SIMULATOR",
        executionMeta: execMeta,
        onFallback: execMeta.onFallback,
        system:
          "You are the SIMULATOR agent in ORACLE. You generate structured scenario drafts whose measurable variables will be evaluated by a deterministic simulation engine. You propose assumptions; you do not compute outcomes.",
        temperature: 0.5,
        maxTokens: 3072,
        fixture:
          this.provider.name === "mock"
            ? simulatorFixture({ decisionTitle: input.decision.title })
            : undefined,
      })
    );

    // Guarantee the three canonical scenario types exist.
    const byType = new Map(result.scenarios.map((s) => [s.scenarioType, s]));
    const ordered = (["OPTIMISTIC", "BASELINE", "ADVERSE"] as const).map(
      (type) => byType.get(type) ?? result.scenarios.find((s) => s.scenarioType === type)!
    );
    return { scenarios: ordered.filter(Boolean).slice(0, 3) };
  }
}
