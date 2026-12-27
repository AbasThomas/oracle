import { z } from "zod";

export const ChatContextSchema = z.object({
  view: z.string().max(50).optional(),
  scenarioId: z.string().optional(),
  scenarioName: z.string().max(200).optional(),
  /** Futures the person is comparing right now. */
  compareIds: z.array(z.string()).max(5).optional(),
});

export const ChatRequestSchema = z.object({
  message: z.string().min(1).max(4000),
  context: ChatContextSchema.optional(),
});

/** A change ORACLE suggests trying. Nothing happens until the person runs it. */
export const ChatProposalSchema = z.object({
  name: z.string().max(200),
  change: z.string().max(500),
  variables: z.record(z.unknown()).optional().default({}).catch({}),
});

export const ChatResponseSchema = z.object({
  answer: z.string(),
  suggestions: z.array(z.string().max(200)).max(5).default([]),
  proposal: ChatProposalSchema.nullish().catch(undefined),
});

export type ChatContext = z.infer<typeof ChatContextSchema>;
export type ChatRequest = z.infer<typeof ChatRequestSchema>;
export type ChatProposal = z.infer<typeof ChatProposalSchema>;
export type ChatResponse = z.infer<typeof ChatResponseSchema>;
