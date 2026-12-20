import { z } from "zod";

export const ChatContextSchema = z.object({
  view: z.string().max(50).optional(),
  scenarioId: z.string().optional(),
  scenarioName: z.string().max(200).optional(),
});

export const ChatRequestSchema = z.object({
  message: z.string().min(1).max(4000),
  context: ChatContextSchema.optional(),
});

export const ChatResponseSchema = z.object({
  answer: z.string(),
  suggestions: z.array(z.string().max(200)).max(5).default([]),
});

export type ChatContext = z.infer<typeof ChatContextSchema>;
export type ChatRequest = z.infer<typeof ChatRequestSchema>;
export type ChatResponse = z.infer<typeof ChatResponseSchema>;
