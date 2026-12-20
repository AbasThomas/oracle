import type { AgentType, AnalysisStatus } from "@oracle/contracts";

export const AGENT_TYPES: readonly AgentType[] = [
  "STRATEGIST",
  "SKEPTIC",
  "RED_TEAM",
  "ADVOCATE",
  "RESEARCHER",
  "SIMULATOR",
  "JUDGE",
] as const;

export const SPECIALIST_AGENTS: readonly AgentType[] = [
  "STRATEGIST",
  "SKEPTIC",
  "RED_TEAM",
  "ADVOCATE",
  "RESEARCHER",
] as const;

export const ANALYSIS_STATUSES: readonly AnalysisStatus[] = [
  "PENDING",
  "PLANNING",
  "RUNNING",
  "DEBATING",
  "EVALUATING",
  "SIMULATING",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const;

export const TERMINAL_ANALYSIS_STATUSES: readonly AnalysisStatus[] = [
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const;

export const MAX_DEBATE_ROUNDS = 2;
export const MAX_AGENT_RETRIES = 2;

export const AGENT_DISPLAY_NAMES: Record<AgentType, string> = {
  STRATEGIST: "Strategist",
  SKEPTIC: "Skeptic",
  RED_TEAM: "Red Team",
  ADVOCATE: "Advocate",
  RESEARCHER: "Researcher",
  SIMULATOR: "Simulator",
  JUDGE: "Judge",
};

export const AGENT_ROLES: Record<AgentType, string> = {
  STRATEGIST: "Identifies opportunities, strategic options and paths to success.",
  SKEPTIC: "Challenges assumptions, tests weak reasoning and surfaces hidden risks.",
  RED_TEAM: "Adversarially probes the decision for failure modes and worst cases.",
  ADVOCATE: "Builds the strongest case for proceeding with the decision.",
  RESEARCHER: "Gathers traceable external evidence to support or refute claims.",
  SIMULATOR: "Defines measurable variables and scenario assumptions for calculation.",
  JUDGE: "Evaluates all findings, evidence and debate to produce the final verdict.",
};

export const AUTH_COOKIE_ACCESS = "oracle_access_token";
export const AUTH_COOKIE_REFRESH = "oracle_refresh_token";

export const API_PREFIX = "/api/v1";

export const SIMULATION_ENGINE_VERSION = "1.0.0";
