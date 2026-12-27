/**
 * ORB integration — maps real agent types (ORACLE, STRATEGIST, …) onto the
 * orb-lab visual model: per-agent name/color/accent plus the shared
 * AgentOrbState machine. Colors come from agent-colors.ts (single source of
 * truth); accents are derived by lightening the base color.
 */

import { AGENT_COLORS, agentColor } from "./agent-colors";
import { AGENT_META } from "./oracle";
import type { AgentOrbState } from "./orb-lab";

export type { AgentOrbState } from "./orb-lab";
export { toOrbUiState, toVisualizerState } from "./orb-lab";

export interface OrbAgentConfig {
  id: string;
  name: string;
  color: string;
  accent: string;
}

function lightenHex(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const m = (c: number) => Math.round(c + (255 - c) * amount);
  return `#${[m(r), m(g), m(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function buildOrbAgents(): Record<string, OrbAgentConfig> {
  const out: Record<string, OrbAgentConfig> = {};
  for (const id of Object.keys(AGENT_COLORS)) {
    const color = agentColor(id);
    out[id] = {
      id,
      name: AGENT_META[id]?.label ?? id,
      color,
      accent: lightenHex(color, 0.35),
    };
  }
  return out;
}

export const ORB_AGENTS: Record<string, OrbAgentConfig> = buildOrbAgents();

export function orbAgent(agentType: string | null | undefined): OrbAgentConfig {
  const key = (agentType ?? "ORACLE").toUpperCase();
  return ORB_AGENTS[key] ?? ORB_AGENTS.ORACLE;
}

/**
 * Map the network's visual execution state onto the orb state machine.
 * `speaking` wins over everything — the orb reflects the voice, not the
 * pipeline stage, while TTS is actually playing for that agent.
 */
export function orbStateForNode(
  visualState: "idle" | "queued" | "working" | "done" | "failed",
  isSpeaking: boolean,
  isListening = false
): AgentOrbState {
  if (visualState === "failed") return "failed";
  if (isSpeaking) return "speaking";
  if (isListening) return "listening";
  switch (visualState) {
    case "working":
      return "thinking";
    case "done":
      return "completed";
    default:
      return "idle";
  }
}
