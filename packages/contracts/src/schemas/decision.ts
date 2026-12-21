import { z } from "zod";

export const JsonRecordSchema = z.record(z.unknown());

export const DecisionCategorySchema = z.enum([
  "business",
  "career",
  "finance",
  "health",
  "education",
  "technology",
  "personal",
  "other",
]);

export const CreateDecisionSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().min(10).max(10_000),
  objective: z.string().min(3).max(2_000),
  category: DecisionCategorySchema.optional(),
  context: JsonRecordSchema.optional(),
  constraints: z.array(z.string().max(500)).max(50).optional(),
  timeHorizon: z.string().max(200).optional(),
  successCriteria: z.array(z.string().max(500)).max(50).optional(),
});

export const UpdateDecisionSchema = CreateDecisionSchema.partial();

export const DecisionSchema = CreateDecisionSchema.extend({
  id: z.string(),
  userId: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const DecisionListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(200).optional(),
});

export const InterpretDecisionSchema = z.object({
  text: z.string().min(10).max(8000),
});

export const InterpretDecisionResultSchema = z.object({
  title: z.string().min(1).max(200),
  objective: z.string().min(1).max(2000),
  category: DecisionCategorySchema.optional(),
  assumptions: z.array(z.string().max(300)).max(8).default([]),
  clarifyingQuestions: z.array(z.string().max(300)).max(4).default([]),
});

export type CreateDecisionInput = z.infer<typeof CreateDecisionSchema>;
export type UpdateDecisionInput = z.infer<typeof UpdateDecisionSchema>;
export type Decision = z.infer<typeof DecisionSchema>;
export type DecisionListQuery = z.infer<typeof DecisionListQuerySchema>;
export type InterpretDecisionInput = z.infer<typeof InterpretDecisionSchema>;
export type InterpretDecisionResult = z.infer<typeof InterpretDecisionResultSchema>;
