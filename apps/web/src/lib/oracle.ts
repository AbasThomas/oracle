"use client";

import { useEffect, useRef, useState } from "react";
import type { AnalysisEvent } from "@oracle/contracts";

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
  decision: { id: string; title: string; objective: string; description?: string };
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

export interface Verdict {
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
    totals?: Record<string, number> | null;
  } | null;
  risks: string[] | null;
  recommendations: string[] | null;
}

export interface CompareRow {
  id: string;
  name: string;
  scenarioType: string;
  measurable: boolean;
  metrics: {
    totalRevenue?: number;
    totalCosts?: number;
    totalProfit?: number;
    finalSubscribers?: number;
    breakEvenMonth?: number | null;
  } | null;
  monthlyProfit: number[] | null;
  riskCount: number;
  recommendationCount: number;
}

export interface ChatResponse {
  answer: string;
  suggestions: string[];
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
  "agent.completed": "Agent completed",
  "agent.failed": "Agent failed",
  "finding.created": "Finding published",
  "research.completed": "Research complete",
  "debate.started": "Debate began",
  "debate.message": "Debate message",
  "debate.completed": "Debate concluded",
  "verdict.completed": "Verdict issued",
  "scenario.created": "Scenario created",
  "simulation.completed": "Simulation complete",
  "analysis.completed": "Investigation complete",
  "analysis.failed": "Investigation failed",
};

export function useAnalysisFeed(
  analysisId: string,
  enabled = true,
  onEvent?: (event: AnalysisEvent) => void
) {
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const feedRef = useRef<FeedItem[]>([]);
  const [connected, setConnected] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled) return;
    const source = new EventSource(`/api/v1/analyses/${analysisId}/events`, {
      withCredentials: true,
    });
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.onmessage = (e: MessageEvent) => {
      try {
        const event = JSON.parse(e.data) as AnalysisEvent;
        onEventRef.current?.(event);
        const label = EVENT_LABELS[event.type] ?? event.type;
        const detail =
          typeof event.data?.agent === "string"
            ? ` — ${String(event.data.agent).toLowerCase().replace(/_/g, " ")}`
            : typeof event.data?.title === "string"
              ? ` — ${event.data.title}`
              : "";
        const item: FeedItem = {
          type: event.type,
          label: label + detail,
          at: event.timestamp,
        };
        feedRef.current = [...feedRef.current.slice(-59), item];
        setFeed(feedRef.current);
      } catch {
        // ignore malformed events
      }
    };
    return () => {
      source.close();
      setConnected(false);
    };
  }, [analysisId, enabled]);

  return { feed, connected };
}
