"use client";

import { useEffect, useRef, useState } from "react";
import type { AnalysisEvent, ChatProposal } from "@oracle/contracts";

// ---- API shapes (mirror backend responses) ----

export interface AgentExecution {
  id: string;
  agentType: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "SKIPPED" | string;
  model: string | null;
  errorMessage: string | null;
  attempt: number;
  startedAt: string | null;
  completedAt: string | null;
  output?: { summary?: string; spoken_summary?: string; verdict?: VerdictDetail } | null;
}

export interface Analysis {
  id: string;
  decisionId: string;
  status: string;
  currentStage: string | null;
  progress: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  decision: { id: string; title: string; objective: string; description?: string; timeHorizon?: string | null };
  agentExecutions?: AgentExecution[];
}

export interface Finding {
  id: string;
  agentExecutionId: string | null;
  category: string;
  title: string;
  description: string;
  reasoning: string;
  confidence: number;
  assumptions: unknown;
  evidence: unknown;
  createdAt: string;
}

export interface DebateMessage {
  id: string;
  round: number;
  authorAgent: string;
  targetAgent: string | null;
  messageType: string;
  content: string;
  referencedFindings: string[] | null;
  resolutionStatus: string;
  createdAt: string;
}

export interface Evidence {
  id: string;
  findingId: string | null;
  title: string;
  url: string;
  publisher: string | null;
  publishedAt: string | null;
  excerpt: string | null;
}

export type VerdictClassification =
  | "PROCEED"
  | "PROCEED_WITH_CONDITIONS"
  | "RECONSIDER"
  | "DO_NOT_PROCEED"
  | "INSUFFICIENT_EVIDENCE";

/** The saved record a statement of the Judge's came from. */
export interface VerdictSource {
  type: "finding" | "debate" | "evidence";
  id: string;
}
export interface VerdictPoint {
  text: string;
  sources: VerdictSource[];
}
export interface VerdictRisk {
  title: string;
  explanation?: string;
  consequence?: string;
  mitigation?: string;
  severity?: "CRITICAL" | "HIGH" | "MODERATE" | "LOW";
  sources: VerdictSource[];
}
export interface VerdictCondition {
  if: string;
  then: string;
  effect?: "STRENGTHENS" | "WEAKENS";
  sources: VerdictSource[];
}
export interface VerdictAction {
  title: string;
  explanation?: string;
  purpose?: string;
  dependsOn?: string;
  priority?: "FIRST" | "NEXT" | "LATER";
  sources: VerdictSource[];
}

/** Saved with the Judge's run. Analyses from before this existed don't have it. */
export interface VerdictDetail {
  classification: VerdictClassification | null;
  strengths: VerdictPoint[];
  weaknesses: VerdictPoint[];
  opportunities: VerdictPoint[];
  open: (VerdictPoint & { kind: "ASSUMPTION" | "QUESTION" })[];
  risks: VerdictRisk[];
  conditions: VerdictCondition[];
  actions: VerdictAction[];
}

export interface Verdict {
  createdAt?: string;
  summary: string;
  assessment: string;
  strengths: string[] | null;
  weaknesses: string[] | null;
  risks: string[] | null;
  opportunities: string[] | null;
  unresolvedAssumptions: string[] | null;
  recommendations: string[] | null;
  confidence: number;
}

export interface MonthPoint {
  month: number;
  subscribers: number;
  revenue: number;
  costs: number;
  profit: number;
}

export interface SimulationTotals {
  totalRevenue: number;
  totalCosts: number;
  totalProfit: number;
  finalSubscribers: number;
  breakEvenMonth: number | null;
}

export interface Scenario {
  id: string;
  analysisId: string;
  parentScenarioId: string | null;
  name: string;
  scenarioType: "OPTIMISTIC" | "BASELINE" | "ADVERSE" | "CUSTOM";
  description: string;
  assumptions: Record<string, unknown> | null;
  variables: Record<string, unknown> | null;
  outcomes: {
    measurable?: boolean;
    model?: string | null;
    engineVersion?: string | null;
    reason?: string | null;
    appliedDefaults?: string[];
    totals?: SimulationTotals | null;
  } | null;
  risks: string[] | null;
  recommendations: string[] | null;
  createdAt: string;
  simulationRuns?: {
    id: string;
    engineVersion: string;
    createdAt: string;
    output: { monthly?: MonthPoint[] } | null;
  }[];
}

/** A calculated account of how one set of inputs differs from another. */
export interface Difference {
  changes: { keys: string[]; from: Record<string, unknown>; to: Record<string, unknown>; effect: number | null }[];
  outcomes: { key: keyof SimulationTotals; from: number | null; to: number | null }[];
  together: number | null;
}

export interface ScenarioDetail extends Scenario {
  influence: { key: string; effect: number }[];
  difference: Difference | null;
}

export type { ScenarioPerspectives, ScenarioStory, Milestone, ChatProposal } from "@oracle/contracts";

export interface CompareRow {
  id: string;
  name: string;
  scenarioType: string;
  measurable: boolean;
  variables: Record<string, unknown> | null;
  totals: SimulationTotals | null;
  monthlyProfit: number[] | null;
  risks: string[] | null;
  /** Against the first scenario in the comparison. */
  difference: Difference | null;
}

export interface ChatResponse {
  answer: string;
  suggestions: string[];
  /** A change worth trying. Only the person can run it. */
  proposal?: ChatProposal | null;
}

// ---- Constants ----

export const AGENT_ORDER = [
  "STRATEGIST",
  "SKEPTIC",
  "RED_TEAM",
  "RESEARCHER",
  "ADVOCATE",
  "SIMULATOR",
  "JUDGE",
] as const;

export const AGENT_META: Record<string, { label: string; blurb: string; ring: number }> = {
  ORACLE: { label: "ORACLE", blurb: "Orchestrator", ring: 0 },
  STRATEGIST: { label: "Strategist", blurb: "Opportunities & paths", ring: 1 },
  SKEPTIC: { label: "Skeptic", blurb: "Challenges assumptions", ring: 1 },
  RED_TEAM: { label: "Red Team", blurb: "Failure modes", ring: 1 },
  RESEARCHER: { label: "Researcher", blurb: "External evidence", ring: 1 },
  ADVOCATE: { label: "Advocate", blurb: "Strongest case", ring: 1 },
  SIMULATOR: { label: "Simulator", blurb: "Alternative futures", ring: 1 },
  JUDGE: { label: "Judge", blurb: "Final verdict", ring: 1 },
};

export const STAGE_LABELS: Record<string, string> = {
  planning: "Understanding",
  agents: "Investigation",
  debate: "Debate",
  verdict: "Evaluation",
  scenarios: "Scenario generation",
  simulation: "Simulation",
  complete: "Complete",
};

export const TERMINAL = ["COMPLETED", "FAILED", "CANCELLED"];

/** Removes a known decision-parser artefact without altering genuine titles. */
export function displayDecisionTitle(title: string): string {
  return title.replace(/\?med$/i, "?").replace(/\s{2,}/g, " ").trim();
}

export function formatMoney(n: number | null | undefined): string {
  if (n == null) return "—";
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function timeAgo(iso: string): string {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ---- SSE hook: subscribes to analysis events, returns event feed + triggers invalidation ----

export interface FeedItem {
  type: string;
  label: string;
  at: string;
}

const EVENT_LABELS: Record<string, string> = {
  "analysis.started": "Investigation started",
  "analysis.stage_changed": "Stage changed",
  "agent.started": "Agent activated",
  "agent.thinking": "Agent retrying",
  "agent.progress": "Agent progress",
  "agent.output": "Agent output",
  "agent.completed": "Agent completed",
  "agent.failed": "Agent failed",
  "provider.fallback": "Switching AI provider",
  "finding.created": "Finding published",
  "research.completed": "Research complete",
  "debate.started": "Debate began",
  "debate.message": "Debate message",
  "debate.completed": "Debate concluded",
  "verdict.completed": "Verdict issued",
  "analysis.synthesizing": "Synthesizing results",
  "scenario.created": "Scenario created",
  "simulation.completed": "Simulation complete",
  "analysis.completed": "Investigation complete",
  "analysis.failed": "Investigation failed",
};

/** An event with its position in the server's log. */
export type LoggedEvent = AnalysisEvent & { id?: string };

const EVENT_TYPES = Object.keys(EVENT_LABELS);

function eventKey(event: LoggedEvent): string {
  return event.id ?? `${event.type}|${event.timestamp}|${JSON.stringify(event.data)}`;
}

/**
 * Subscribes to an analysis. `events` holds every event once and in order, even
 * though the server replays its log each time the connection is re-established.
 *
 * The server says when an analysis is over, and the connection closes. Pass a new
 * `run` to open it again, after an analysis has been resumed.
 */
export function useAnalysisEvents(analysisId: string, onEvent?: (event: LoggedEvent) => void, onEnd?: () => void, run = 0) {
  const [events, setEvents] = useState<LoggedEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  useEffect(() => {
    const seen = new Set<string>();
    let source: EventSource;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    setEvents([]);

    const receive = (e: MessageEvent) => {
      let event: LoggedEvent;
      try {
        event = JSON.parse(e.data) as LoggedEvent;
      } catch {
        return;
      }
      if (!event.type) return;
      const key = eventKey(event);
      if (seen.has(key)) return;
      seen.add(key);
      setEvents((prev) => [...prev, event]);
      onEventRef.current?.(event);
    };
    const open = () => {
      source = new EventSource(`/api/v1/analyses/${analysisId}/events`, { withCredentials: true });
      source.onopen = () => {
        failures = 0;
        setConnected(true);
      };
      source.onerror = () => {
        setConnected(false);
        // The browser reconnects after a drop, but gives up for good on an error page.
        if (source.readyState !== EventSource.CLOSED) return;
        retry = setTimeout(open, Math.min(30_000, 2000 * 2 ** failures++));
      };
      source.addEventListener("stream.end", () => {
        source.close();
        setConnected(false);
        onEndRef.current?.();
      });
      source.onmessage = receive;
      // The API names its events, and named events never reach onmessage.
      for (const type of EVENT_TYPES) source.addEventListener(type, receive);
    };
    open();
    return () => {
      clearTimeout(retry);
      source.close();
      setConnected(false);
    };
  }, [analysisId, run]);

  return { events, connected };
}
