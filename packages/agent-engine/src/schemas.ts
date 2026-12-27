import { z } from "zod";
import { AgentResultSchema, type FindingCategory } from "@oracle/contracts";

/**
 * Evidence items may carry a caller-assigned reference id (e.g. "ev_0")
 * so findings can link back to specific sources.
 */
export const EvidenceItemSchema = z.object({
  id: z.string().optional(),
  title: z.string(),
  url: z.string().url(),
  publisher: z.string().optional(),
  publishedAt: z.string().optional(),
  excerpt: z.string().optional(),
  relevance: z.number().min(0).max(1).optional(),
  sourceType: z.string().optional(),
});

export const StructuredAgentResultSchema = AgentResultSchema.extend({
  evidence: z.array(EvidenceItemSchema).default([]),
  spoken_summary: z.string().optional(),
});

export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

export interface AgentFindingOutput {
  title: string;
  description: string;
  category: FindingCategory;
  reasoning: string;
  confidence: number;
  evidenceIds: string[];
}

/** Normalized agent result — array fields are always present. */
export interface StructuredAgentResult {
  agent: string;
  summary: string;
  findings: AgentFindingOutput[];
  assumptions: string[];
  risks: string[];
  confidence?: number;
  evidence: EvidenceItem[];
  spoken_summary?: string;
}

type RawAgentResult = z.input<typeof StructuredAgentResultSchema>;

export function normalizeAgentResult(
  raw: RawAgentResult,
  agentName: string
): StructuredAgentResult {
  return {
    agent: agentName,
    summary: raw.summary ?? "",
    findings: (raw.findings ?? [])
      .filter((f) => f.title && f.description)
      .map((f) => ({
        title: f.title!,
        description: f.description!,
        category: f.category ?? "assumption",
        reasoning: f.reasoning ?? "",
        confidence: f.confidence ?? 0,
        evidenceIds: f.evidenceIds ?? [],
      })),
    assumptions: raw.assumptions ?? [],
    risks: raw.risks ?? [],
    confidence: raw.confidence,
    evidence: (raw.evidence ?? [])
      .filter((e) => e.title && e.url)
      .map((e, i) => ({
        ...e,
        title: e.title!,
        url: e.url!,
        id: e.id ?? `ev_${i}`,
      })),
    ...(raw.spoken_summary ? { spoken_summary: raw.spoken_summary } : {}),
  };
}
