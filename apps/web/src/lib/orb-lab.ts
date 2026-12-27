/**
 * ORB-LAB — shared state model for the animated agent orb prototypes.
 * Library-agnostic: each renderer maps AgentOrbState onto its own state enum.
 */

export type AgentOrbState =
  | "idle"
  | "thinking"
  | "speaking"
  | "listening"
  | "challenging"
  | "completed"
  | "failed";

export interface LabAgent {
  id: string;
  name: string;
  role: string;
  /** Primary orb color. */
  color: string;
  /** Secondary/gradient color. */
  accent: string;
  /** Kokoro voice id (onnx-community/Kokoro-82M-v1.0-ONNX voices/). */
  voice: string;
  /** Speaking rate multiplier — 1.0 is the model default; ~0.9–1.1 sounds most natural. */
  speed?: number;
  /** Short canned line spoken by the TTS test button. */
  phrase: string;
}

export const LAB_AGENTS: LabAgent[] = [
  { id: "analyst", name: "Analyst", role: "Evidence & research", color: "#22d3ee", accent: "#0e7490", voice: "af_heart", phrase: "The evidence points to three viable paths forward. Let me walk you through the strongest signals." },
  { id: "challenger", name: "Challenger", role: "Stress-tests claims", color: "#f59e0b", accent: "#b45309", voice: "am_puck", phrase: "Wait — that assumption does not survive contact with the data. Here is where the plan breaks." },
  { id: "strategist", name: "Strategist", role: "Paths & trade-offs", color: "#8b5cf6", accent: "#6d28d9", voice: "bm_fable", phrase: "Weighing the options, the balanced path offers the best risk-adjusted return." },
  { id: "synthesizer", name: "Synthesizer", role: "Scenarios & futures", color: "#14b8a6", accent: "#0f766e", voice: "af_bella", phrase: "Across the optimistic, baseline, and adverse scenarios, one pattern holds steady." },
  { id: "arbiter", name: "Arbiter", role: "Final verdict", color: "#dc2626", accent: "#991b1b", voice: "am_michael", phrase: "The verdict is in. Proceed with validation first — the upside is real but unproven." },
];

export const ORB_STATES: { id: AgentOrbState; label: string; hint: string }[] = [
  { id: "idle", label: "Idle", hint: "Breathing ambient loop" },
  { id: "thinking", label: "Thinking", hint: "Working / processing" },
  { id: "speaking", label: "Communicating", hint: "Producing output" },
  { id: "listening", label: "Listening", hint: "Receiving input" },
  { id: "challenging", label: "Challenging", hint: "Contesting a finding" },
  { id: "completed", label: "Completed", hint: "Done — settled glow" },
  { id: "failed", label: "Failed", hint: "Error state" },
];

/* ------------------------------------------------------------------ */
/* Library state mapping                                               */
/* ------------------------------------------------------------------ */

export type VisualizerState = "idle" | "listening" | "thinking" | "speaking";
export type OrbUiState = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "error";

/** react-ai-voice-visualizer has no 'completed'/'failed' — render as idle + badge. */
export function toVisualizerState(s: AgentOrbState): VisualizerState {
  if (s === "completed" || s === "failed") return "idle";
  return s === "challenging" ? "speaking" : s;
}

/** orb-ui has no 'completed'/'challenging' — idle/speaking + badge, 'error' for failed. */
export function toOrbUiState(s: AgentOrbState): OrbUiState {
  if (s === "failed") return "error";
  if (s === "completed") return "idle";
  return s === "challenging" ? "speaking" : s;
}

/* ------------------------------------------------------------------ */
/* Real agent type → lab agent mapping (for SSE integration)           */
/* ------------------------------------------------------------------ */

const AGENT_TYPE_TO_LAB: Record<string, string> = {
  RESEARCHER: "analyst",
  SKEPTIC: "challenger",
  RED_TEAM: "challenger",
  STRATEGIST: "strategist",
  ADVOCATE: "strategist",
  SIMULATOR: "synthesizer",
  JUDGE: "arbiter",
};

export function labAgentForAgentType(agentType: string | undefined | null): string | null {
  if (!agentType) return null;
  return AGENT_TYPE_TO_LAB[agentType.toUpperCase()] ?? null;
}

export interface SseEventLike {
  type: string;
  data?: Record<string, unknown>;
}

/**
 * Maps a persisted/SSE analysis event to per-agent orb state transitions.
 * Returns a partial map of lab-agent-id → state. Pure — no fake activity;
 * states only change when a real event arrives.
 */
export function statesFromEvent(event: SseEventLike): Record<string, AgentOrbState> {
  const out: Record<string, AgentOrbState> = {};
  const agent = typeof event.data?.agent === "string" ? event.data.agent : null;
  const labId = labAgentForAgentType(agent);

  switch (event.type) {
    case "agent.started":
    case "agent.thinking":
      if (labId) out[labId] = "thinking";
      break;
    case "agent.output":
      if (labId) out[labId] = "speaking";
      break;
    case "agent.completed":
      if (labId) out[labId] = "completed";
      break;
    case "agent.failed":
      if (labId) out[labId] = "failed";
      break;
    case "debate.message": {
      const msgType = typeof event.data?.messageType === "string" ? event.data.messageType.toUpperCase() : "";
      const author = labAgentForAgentType(
        typeof event.data?.authorAgent === "string" ? String(event.data.authorAgent).toUpperCase() : null
      );
      const target = labAgentForAgentType(
        typeof event.data?.targetAgent === "string" ? String(event.data.targetAgent).toUpperCase() : null
      );
      if (author) out[author] = msgType === "CHALLENGE" ? "challenging" : "speaking";
      if (target) out[target] = "listening";
      break;
    }
    case "verdict.completed":
      out.arbiter = "speaking";
      break;
    case "analysis.synthesizing":
      // Judge/scenario synthesis phase — arbiter + synthesizer active.
      out.arbiter = "thinking";
      out.synthesizer = "thinking";
      break;
    case "scenario.created":
    case "simulation.completed":
      out.synthesizer = "completed";
      break;
    case "analysis.completed":
      for (const a of LAB_AGENTS) out[a.id] = "completed";
      break;
    case "analysis.failed":
    case "analysis.started":
      for (const a of LAB_AGENTS) out[a.id] = "idle";
      break;
    default:
      break;
  }
  return out;
}
