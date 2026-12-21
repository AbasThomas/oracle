import { z } from "zod";

export const ScenarioTypeSchema = z.enum(["OPTIMISTIC", "BASELINE", "ADVERSE", "CUSTOM"]);

export const ScenarioSchema = z.object({
  id: z.string(),
  analysisId: z.string(),
  parentScenarioId: z.string().nullable(),
  name: z.string(),
  scenarioType: ScenarioTypeSchema,
  description: z.string(),
  assumptions: z.record(z.unknown()),
  variables: z.record(z.unknown()),
  outcomes: z.record(z.unknown()),
  risks: z.array(z.string()),
  recommendations: z.array(z.string()),
  createdAt: z.string(),
});

export const CreateBranchSchema = z.object({
  name: z.string().min(1).max(200),
  changedAssumptions: z.record(z.unknown()),
  /** Optional overrides for measurable simulation variables. */
  variables: z.record(z.unknown()).optional(),
});

export const SimulationRunSchema = z.object({
  id: z.string(),
  scenarioId: z.string(),
  input: z.record(z.unknown()),
  output: z.record(z.unknown()),
  engineVersion: z.string(),
  seed: z.number().int().nullable(),
  createdAt: z.string(),
});

export const AgentPerspectiveSchema = z.object({
  agent: z.string(),
  take: z.string(),
});

export const ScenarioPerspectivesSchema = z.object({
  perspectives: z.array(AgentPerspectiveSchema).max(8),
});

export type ScenarioType = z.infer<typeof ScenarioTypeSchema>;
export type Scenario = z.infer<typeof ScenarioSchema>;
export type CreateBranchInput = z.infer<typeof CreateBranchSchema>;
export type SimulationRun = z.infer<typeof SimulationRunSchema>;
export type AgentPerspective = z.infer<typeof AgentPerspectiveSchema>;
export type ScenarioPerspectives = z.infer<typeof ScenarioPerspectivesSchema>;
