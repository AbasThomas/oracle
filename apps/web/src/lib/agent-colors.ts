/**
 * ORACLE Agent Color Identity System
 *
 * Single source of truth for every agent's signature color.
 * Import from here — never hardcode agent colors anywhere else.
 *
 * Rules:
 * - Colors only touch agent-attributed elements (nodes, edges, glyphs,
 *   finding tags, activity markers, debate indicators).
 * - Backgrounds, body text and UI chrome stay black / white / grey.
 * - Completed state: color at 50% opacity.
 * - Idle / queued state: color at 25% opacity.
 * - Active state: full color.
 */

export const AGENT_COLORS: Record<string, string> = {
  ORACLE:     "#FFFFFF",
  STRATEGIST: "#4F8CFF",
  SKEPTIC:    "#D6A34A",
  RED_TEAM:   "#F06464",
  RESEARCHER: "#35BFA0",
  ADVOCATE:   "#A78BFA",
  SIMULATOR:  "#E58BC4",
  JUDGE:      "#F2F2F2",
};

/** Returns the hex color for an agent key (falls back to white). */
export function agentColor(agentType: string | null | undefined): string {
  if (!agentType) return AGENT_COLORS.ORACLE;
  return AGENT_COLORS[agentType.toUpperCase()] ?? "#FFFFFF";
}

/**
 * Returns the color at a given opacity as rgba(r,g,b,a).
 * `opacity` is 0–1.
 */
export function agentColorAlpha(
  agentType: string | null | undefined,
  opacity: number
): string {
  const hex = agentColor(agentType);
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${opacity})`;
}

/**
 * State-aware color helper.
 * - active:    full color
 * - completed: color @ 55% opacity
 * - failed:    color @ 30% opacity
 * - queued:    color @ 25% opacity
 * - idle:      color @ 20% opacity
 */
export type AgentColorState = "active" | "completed" | "failed" | "queued" | "idle";

export function agentColorForState(
  agentType: string | null | undefined,
  state: AgentColorState
): string {
  const opacities: Record<AgentColorState, number> = {
    active:    1,
    completed: 0.55,
    failed:    0.3,
    queued:    0.25,
    idle:      0.2,
  };
  return agentColorAlpha(agentType, opacities[state]);
}
