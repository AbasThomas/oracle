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
  /** Free-form notes injected by the orchestrator (e.g. partial failures). */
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
  attempt?: number;
}

export interface Agent {
  readonly type: AgentType;
  execute(input: AgentInput, meta?: AgentExecutionMeta): Promise<StructuredAgentResult>;
}
