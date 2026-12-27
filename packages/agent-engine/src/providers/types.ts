import type { ZodType } from "zod";

export type AgentRole =
  | "STRATEGIST"
  | "SKEPTIC"
  | "RED_TEAM"
  | "ADVOCATE"
  | "RESEARCHER"
  | "JUDGE"
  | "SIMULATOR"
  | "DEBATE"
  | "CHAT"
  | "INTAKE"
  | "REPORT"
  | string;

export interface ExecutionMeta {
  /** Provider name that actually served the request (filled by routed providers). */
  provider?: string;
  /** Model id that actually served the request. */
  model?: string;
}

export interface GenerateStructuredOptions {
  model?: string;
  system?: string;
  temperature?: number;
  maxTokens?: number;
  /** Agent/role requesting generation — used by the router for per-role config. */
  agentType?: AgentRole;
  /** Mutable bag the provider may fill with the provider/model actually used. */
  executionMeta?: ExecutionMeta;
  /** Per-request fallback notification (in addition to router-level hooks). */
  onFallback?: (info: { from: string; to: string; reason: string }) => void;
  /** Development fixture returned verbatim by the mock provider. */
  fixture?: unknown;
}

export interface GenerateOptions {
  model?: string;
  system?: string;
  temperature?: number;
  maxTokens?: number;
  agentType?: AgentRole;
}

export interface ProviderHealth {
  ok: boolean;
  detail?: string;
}

export interface AIProvider {
  readonly name: string;
  /** Plain-text generation. */
  generate(prompt: string, options?: GenerateOptions): Promise<string>;
  /** Streaming plain-text generation — yields text deltas. */
  stream(prompt: string, options?: GenerateOptions): AsyncIterable<string>;
  /** Structured generation: prompt + schema-validated JSON output. */
  generateStructured<T>(
    prompt: string,
    schema: ZodType<T>,
    options?: GenerateStructuredOptions
  ): Promise<T>;
  /** Cheap liveness/quota probe. Never throws — reports via ProviderHealth. */
  healthCheck(): Promise<ProviderHealth>;
}

export interface SearchResultItem {
  title: string;
  url: string;
  publisher?: string;
  publishedAt?: string;
  excerpt?: string;
  sourceType?: string;
}

export interface SearchProvider {
  readonly name: string;
  search(query: string, maxResults?: number): Promise<SearchResultItem[]>;
}
