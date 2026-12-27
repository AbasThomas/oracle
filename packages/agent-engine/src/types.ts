import type { AgentType } from "@oracle/contracts";
import type { StructuredAgentResult } from "./schemas";

export type { AgentType } from "@oracle/contracts";

export interface DecisionContext {
  id: string;
  title: string;
  description: string;
  objective: string;
  category: string | null;
  context: unknown;
  constraints: unknown;
  timeHorizon: string | null;
  successCriteria: unknown;
}

export interface AgentContext {
  analysisId: string;
  decision: DecisionContext;
  /** Evidence gathered by the researcher, available to downstream stages. */
  evidence?: import("./schemas").EvidenceItem[];
  /** What ORACLE asked this specialist to concentrate on. */
  notes?: string;
}

export interface AgentInput {
  analysisId: string;
  agentType: AgentType;
  decision: DecisionContext;
  context: AgentContext;
}

export interface AgentExecutionMeta {
  model?: string;
  /** Provider that actually served the request (filled by routed providers). */
  provider?: string;
  attempt?: number;
  /** Reports real progress made before the agent finishes (e.g. sources found). */
  onProgress?: (info: { kind: "evidence"; count: number }) => void;
  /** Per-request provider-fallback notification forwarded to the provider call. */
  onFallback?: (info: { from: string; to: string; reason: string }) => void;
}

export interface Agent {
  readonly type: AgentType;
  execute(input: AgentInput, meta?: AgentExecutionMeta): Promise<StructuredAgentResult>;
}
