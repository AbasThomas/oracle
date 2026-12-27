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

export const MAX_DEBATE_ROUNDS = 3;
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

export interface SimulationVariable {
  key: string;
  label: string;
  explanation: string;
  kind: "count" | "money" | "rate" | "months";
  /** What the engine accepts. */
  min: number;
  max: number;
  /** The engine can't calculate without it. */
  required: boolean;
  /** Only valid together with this other variable. */
  pairedWith?: string;
}

const MONEY_MAX = 1e13;

/** Every input the simulation engine understands, with the limits it enforces. */
export const SIMULATION_VARIABLES: readonly SimulationVariable[] = [
  { key: "initialSubscribers", label: "Starting customers", explanation: "Paying customers in the first month.", kind: "count", min: 0, max: 1e9, required: true },
  { key: "monthlyPrice", label: "Monthly price", explanation: "What each customer pays per month.", kind: "money", min: 0.01, max: MONEY_MAX, required: true },
  { key: "monthlyGrowthRate", label: "Monthly growth", explanation: "New customers each month who arrive without paid marketing, as a share of current customers.", kind: "rate", min: 0, max: 1, required: false },
  { key: "monthlyChurnRate", label: "Customers lost each month", explanation: "The share of customers who leave every month.", kind: "rate", min: 0, max: 1, required: true },
  { key: "operatingCosts", label: "Running costs per month", explanation: "Fixed costs that continue whatever happens.", kind: "money", min: 0, max: MONEY_MAX, required: true },
  { key: "upfrontInvestment", label: "Upfront investment", explanation: "Money spent before the first month. Break-even waits until this is earned back.", kind: "money", min: 0, max: MONEY_MAX, required: false },
  { key: "monthlyMarketingSpend", label: "Marketing per month", explanation: "Money spent each month to win customers.", kind: "money", min: 0, max: MONEY_MAX, required: false, pairedWith: "customerAcquisitionCost" },
  { key: "customerAcquisitionCost", label: "Cost to win a customer", explanation: "Marketing money needed for one new customer.", kind: "money", min: 0.01, max: MONEY_MAX, required: false, pairedWith: "monthlyMarketingSpend" },
  { key: "months", label: "How far ahead", explanation: "The number of months to simulate.", kind: "months", min: 1, max: 60, required: false },
];

/** Problems with proposed inputs, in words a person can act on. Unknown keys are refused. */
export function simulationInputErrors(variables: Record<string, unknown>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const [key, value] of Object.entries(variables)) {
    const spec = SIMULATION_VARIABLES.find((v) => v.key === key);
    if (!spec) {
      errors[key] = "The simulation doesn't use this.";
    } else if (typeof value !== "number" || !Number.isFinite(value)) {
      errors[key] = "Enter a number.";
    } else if (value < spec.min || value > spec.max) {
      const show = (n: number) => (spec.kind === "rate" ? `${n * 100}%` : n.toLocaleString("en"));
      errors[key] = value < spec.min ? `Must be at least ${show(spec.min)}.` : `Can't be more than ${show(spec.max)}.`;
    } else if (spec.kind === "months" && !Number.isInteger(value)) {
      errors[key] = "Use whole months.";
    } else if (spec.pairedWith && variables[spec.pairedWith] === undefined) {
      errors[key] = "Set marketing per month and cost to win a customer together.";
    }
  }
  return errors;
}
