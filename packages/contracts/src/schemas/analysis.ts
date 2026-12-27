import { z } from "zod";

export const AnalysisStatusSchema = z.enum([
  "PENDING",
  "PLANNING",
  "RUNNING",
  "DEBATING",
  "EVALUATING",
  "SIMULATING",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
]);

export const AgentTypeSchema = z.enum([
  "STRATEGIST",
  "SKEPTIC",
  "RED_TEAM",
  "ADVOCATE",
  "RESEARCHER",
  "SIMULATOR",
  "JUDGE",
]);

export const AgentStatusSchema = z.enum([
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "SKIPPED",
]);

export const CreateAnalysisSchema = z.object({
  decisionId: z.string().min(1),
  configuration: z.record(z.unknown()).optional(),
});

/** What the history page can ask for. `state` groups statuses the way people think of them. */
export const AnalysisListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
  status: AnalysisStatusSchema.optional(),
  state: z.enum(["active", "ready", "stopped"]).optional(),
});

export const AnalysisSchema = z.object({
  id: z.string(),
  decisionId: z.string(),
  userId: z.string(),
  status: AnalysisStatusSchema,
  configuration: z.record(z.unknown()),
  currentStage: z.string().nullable(),
  progress: z.number().min(0).max(100),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
});

export type AnalysisStatus = z.infer<typeof AnalysisStatusSchema>;
export type AgentType = z.infer<typeof AgentTypeSchema>;
export type AgentStatus = z.infer<typeof AgentStatusSchema>;
export type AnalysisListQuery = z.infer<typeof AnalysisListQuerySchema>;
export type CreateAnalysisInput = z.infer<typeof CreateAnalysisSchema>;
export type Analysis = z.infer<typeof AnalysisSchema>;
