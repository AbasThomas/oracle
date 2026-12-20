import { z } from "zod";

export const FindingCategorySchema = z.enum([
  "opportunity",
  "risk",
  "assumption",
  "weakness",
  "recommendation",
]);

export const AgentFindingSchema = z.object({
  title: z.string(),
  description: z.string(),
  category: FindingCategorySchema,
  reasoning: z.string(),
  confidence: z.number().min(0).max(1),
  evidenceIds: z.array(z.string()).default([]),
});

export const AgentResultSchema = z.object({
  agent: z.string(),
  summary: z.string(),
  findings: z.array(AgentFindingSchema),
  assumptions: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  confidence: z.number().min(0).max(1).optional(),
  evidence: z
    .array(
      z.object({
        title: z.string(),
        url: z.string().url(),
        publisher: z.string().optional(),
        publishedAt: z.string().optional(),
        excerpt: z.string().optional(),
        relevance: z.number().min(0).max(1).optional(),
        sourceType: z.string().optional(),
      })
    )
    .default([]),
});

export const DebateMessageTypeSchema = z.enum([
  "CHALLENGE",
  "DEFENSE",
  "COUNTERARGUMENT",
  "REVISION",
  "CONCESSION",
]);

export const DebateMessageSchema = z.object({
  id: z.string(),
  analysisId: z.string(),
  round: z.number().int().min(1),
  authorAgent: z.string(),
  targetAgent: z.string().nullable(),
  messageType: DebateMessageTypeSchema,
  content: z.string(),
  referencedFindings: z.array(z.string()),
  resolutionStatus: z.enum(["pending", "resolved", "unresolved"]).default("pending"),
  createdAt: z.string(),
});

export const VerdictSchema = z.object({
  id: z.string(),
  analysisId: z.string(),
  summary: z.string(),
  assessment: z.string(),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  risks: z.array(z.string()),
  opportunities: z.array(z.string()),
  unresolvedAssumptions: z.array(z.string()),
  recommendations: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  createdAt: z.string(),
});

export const EvidenceSchema = z.object({
  id: z.string(),
  analysisId: z.string(),
  findingId: z.string().nullable(),
  title: z.string(),
  url: z.string(),
  publisher: z.string().nullable(),
  publishedAt: z.string().nullable(),
  retrievedAt: z.string(),
  excerpt: z.string().nullable(),
  relevance: z.number().nullable(),
  sourceType: z.string().nullable(),
});

export type FindingCategory = z.infer<typeof FindingCategorySchema>;
export type AgentFinding = z.infer<typeof AgentFindingSchema>;
export type AgentResult = z.infer<typeof AgentResultSchema>;
export type DebateMessageType = z.infer<typeof DebateMessageTypeSchema>;
export type DebateMessage = z.infer<typeof DebateMessageSchema>;
export type Verdict = z.infer<typeof VerdictSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
