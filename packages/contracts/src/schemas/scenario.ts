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
  changedAssumptions: z
    .record(z.string().max(300), z.union([z.string().max(500), z.number(), z.boolean(), z.null()]))
    .refine((v) => Object.keys(v).length <= 40, "Too many assumptions"),
  /** Optional overrides for measurable simulation variables. */
  variables: z.record(z.number().finite()).optional(),
  /** What the person said they wanted to try. */
  note: z.string().trim().max(500).optional(),
  /** Sending the same id twice returns the same branch instead of a second one. */
  requestId: z.string().uuid().optional(),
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

const Lines = z.array(z.string()).optional().default([]).catch([]);

export const MilestoneSchema = z.object({
  /** Month of the simulation, when the scenario has one. */
  month: z.number().int().min(0).max(600).optional().catch(undefined),
  /** The period in words, for scenarios without a monthly simulation. */
  when: z.string().optional().catch(undefined),
  title: z.string(),
  detail: z.string().optional().catch(undefined),
  /** This is where the future could still go another way. */
  turningPoint: z.boolean().optional().default(false).catch(false),
  dependsOn: Lines,
});

/** How a future unfolds, in words. Never contains calculated figures. */
export const ScenarioStorySchema = z.object({
  narrative: z.string(),
  opportunities: Lines,
  risks: Lines,
  constraints: Lines,
  dependencies: Lines,
  wouldChangeIt: Lines,
  milestones: z.array(MilestoneSchema).optional().default([]).catch([]),
  /** Against the parent. Only for branches. */
  versusParent: z
    .object({ risksUp: Lines, risksDown: Lines, opportunitiesGained: Lines, opportunitiesLost: Lines })
    .optional()
    .catch(undefined),
});

export const ScenarioPerspectivesSchema = z.object({
  perspectives: z.array(AgentPerspectiveSchema).max(8),
  story: ScenarioStorySchema.optional().catch(undefined),
});

/** Narrower futures inside one scenario. The engine calculates them; this only proposes. */
export const GrownBranchesSchema = z.object({
  branches: z
    .array(
      z.object({
        name: z.string().min(1),
        description: z.string(),
        assumptions: z.record(z.unknown()).optional().default({}).catch({}),
        variables: z.record(z.unknown()).optional().default({}).catch({}),
        risks: Lines,
        recommendations: Lines,
      })
    )
    .min(1)
    .max(4),
});

export type ScenarioType = z.infer<typeof ScenarioTypeSchema>;
export type Scenario = z.infer<typeof ScenarioSchema>;
export type CreateBranchInput = z.infer<typeof CreateBranchSchema>;
export type SimulationRun = z.infer<typeof SimulationRunSchema>;
export type AgentPerspective = z.infer<typeof AgentPerspectiveSchema>;
export type Milestone = z.infer<typeof MilestoneSchema>;
export type ScenarioStory = z.infer<typeof ScenarioStorySchema>;
export type GrownBranches = z.infer<typeof GrownBranchesSchema>;
export type ScenarioPerspectives = z.infer<typeof ScenarioPerspectivesSchema>;
