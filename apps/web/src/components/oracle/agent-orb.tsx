"use client";

import { memo, useEffect, useState } from "react";
import { VoiceOrb } from "react-ai-voice-visualizer";
import { Orb, defineOrbTheme, type OrbThemeConfig } from "orb-ui";
import { useReducedMotion } from "motion/react";
import { AlertTriangle } from "lucide-react";
import { orbAgent, toOrbUiState, toVisualizerState, type AgentOrbState } from "@/lib/orb-agents";
import { agentColorAlpha } from "@/lib/agent-colors";

export type OrbRenderer = "orbui" | "visualizer";

interface AgentOrbProps {
  /** Real agent type: ORACLE, STRATEGIST, SKEPTIC, RED_TEAM, RESEARCHER, ADVOCATE, SIMULATOR, JUDGE. */
  agentType: string;
  state: AgentOrbState;
  /** Live audio drive 0–1 for the speaking agent. */
  volume?: number;
  /** Frequency bins (Uint8Array) for the visualizer renderer. */
  audioData?: Uint8Array;
  size?: number;
  library?: OrbRenderer;
  className?: string;
}

const WHITE: [number, number, number] = [255, 255, 255];
const BLACK: [number, number, number] = [8, 10, 24];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(hex: string, target: [number, number, number], amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const m = (c: number, t: number) => Math.round(c + (t - c) * amount);
  // The Cloud WebGL shader receives its palette from Orb UI as hex strings.
  // CSS rgb() values render in fallback DOM but cannot be compiled into the
  // shader, leaving the white launch-dot fallback visible.
  return `#${[m(r, target[0]), m(g, target[1]), m(b, target[2])]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

/** orb-ui 'cloud' theme re-tinted per agent from AGENT_COLORS — diffuse atmospheric sphere. */
/**
 * ORACLE and the Judge have no colour of their own. Pure white hides the cloud's
 * movement, so they get a full range of greys, and stir a little more.
 */
const GREYS: Record<string, [deep: string, upper: string, lower: string, highlight: string]> = {
  ORACLE: ["#2F3338", "#757A81", "#B4B9BF", "#F7F8F9"],
  JUDGE: ["#1D2024", "#565B62", "#8F959C", "#E3E6E9"],
};

function agentTheme(agentType: string): OrbThemeConfig {
  const agent = orbAgent(agentType);
  const grey = GREYS[agent.id];
  return {
    name: "cloud",
    preset: "balanced",
    appearance: {
      deepColor: grey?.[0] ?? mix(agent.color, BLACK, 0.55),
      upperColor: grey?.[1] ?? agent.color,
      lowerColor: grey?.[2] ?? mix(agent.color, WHITE, 0.35),
      highlightColor: grey?.[3] ?? mix(agent.color, WHITE, 0.75),
      launchColor: agent.color,
      spinnerColor: agent.color,
    },
    geometry: {
      diameterRatio: 1,
    },
    motion: {
      idleSpeed: grey ? 0.42 : 0.22,
      listeningBaseSpeed: grey ? 1.1 : 0.8,
      speakingBaseSpeed: grey ? 2.5 : 2,
      speakingSpeedRange: 2.4,
      stateTransitionMs: 350,
      // Voices average well below full scale, so let quieter sound move the orb too,
      // and follow each syllable closely.
      responseExponent: 0.65,
      activityRiseMs: 90,
      activityFallMs: 210,
    },
  } as OrbThemeConfig;
}

const themeCache = new Map<string, OrbThemeConfig>();
function themeFor(agentType: string): OrbThemeConfig {
  let t = themeCache.get(agentType);
  if (!t) {
    t = defineOrbTheme(agentTheme(agentType));
    themeCache.set(agentType, t);
  }
  return t;
}

/** Static, non-animated orb for prefers-reduced-motion users. */
function StaticOrb({ agentType, state, size }: { agentType: string; state: AgentOrbState; size: number }) {
  const agent = orbAgent(agentType);
  const ring =
    state === "failed"
      ? "#F06464"
      : state === "speaking" || state === "challenging"
        ? agent.color
        : agentColorAlpha(agentType, state === "thinking" ? 0.55 : 0.3);
  return (
    <div
      className="rounded-full"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 34% 30%, ${GREYS[agent.id]?.[3] ?? agent.accent} 0%, ${GREYS[agent.id]?.[2] ?? agent.color} 52%, ${GREYS[agent.id]?.[0] ?? mix(agent.color, BLACK, 0.6)} 100%)`,
        border: `1.5px solid ${ring}`,
        boxShadow: state === "failed" ? "0 0 18px -4px rgba(240,100,100,0.5)" : undefined,
      }}
    />
  );
}

export const AgentOrb = memo(function AgentOrb({
  agentType,
  state,
  volume,
  audioData,
  size = 96,
  library = "orbui",
  className = "",
}: AgentOrbProps) {
  const agent = orbAgent(agentType);
  const uiState = toOrbUiState(state);
  // Cloud deliberately fades a passive `idle` surface. In ORACLE, each agent
  // remains an inspectable presence after it has completed, so use Cloud's
  // calm, full-size thinking treatment for that visual-only state. The
  // surrounding label still exposes the real execution status.
  const cloudState = uiState === "idle" ? "thinking" : uiState;
  const reducedMotion = useReducedMotion();
  // matchMedia fallback for environments where the motion hook isn't hydrated yet
  const [mediaReduced, setMediaReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setMediaReduced(mq.matches);
    const fn = (e: MediaQueryListEvent) => setMediaReduced(e.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  const staticOrb = reducedMotion || mediaReduced;

  return (
    <div className={`relative ${className}`} style={{ width: size, height: size }}>
      {/* Agent-color socket — guarantees identity at any size/state for cloud theme */}
      <span
        aria-hidden
        data-socket
        className="absolute rounded-full"
        style={{
          inset: size >= 80 ? "-7%" : "-9%",
          border: `1px solid ${agentColorAlpha(agentType, state === "idle" || state === "completed" ? 0.16 : 0.4)}`,
          background: `radial-gradient(circle, ${agentColorAlpha(agentType, 0.1)} 0%, transparent 68%)`,
        }}
      />
      {/* Tint the Cloud atmosphere with the active specialist's identity while
          leaving orb-ui responsible for the actual audio-reactive motion. */}
      <span
        aria-hidden
        className="pointer-events-none absolute rounded-full"
        style={{
          inset: "4%",
          opacity: state === "speaking" || state === "challenging" ? 0.16 : state === "thinking" || state === "listening" ? 0.1 : 0.045,
          background: GREYS[agent.id] ? undefined : `radial-gradient(circle at 35% 28%, ${agent.accent}, ${agent.color} 58%, transparent 74%)`,
          mixBlendMode: "screen",
        }}
      />
      {staticOrb ? (
        <StaticOrb agentType={agentType} state={state} size={size} />
      ) : library === "visualizer" ? (
        <VoiceOrb
          audioData={audioData}
          volume={volume}
          state={toVisualizerState(state)}
          size={size}
          primaryColor={agent.color}
          secondaryColor={agent.accent}
          glowColor={agent.color}
          glowIntensity={state === "idle" ? 0.35 : 0.7}
          noiseScale={0.28}
          noiseSpeed={state === "speaking" || state === "challenging" ? 1.6 : state === "thinking" ? 1.1 : 0.7}
        />
      ) : (
        <Orb
          state={cloudState}
          theme={themeFor(agentType)}
          size={size}
          disabled
          interactive={false}
          signal={{
            state: cloudState,
            inputVolume: volume ?? 0,
            outputVolume: volume ?? 0,
          }}
        />
      )}

      {/* Failed badge — both renderers get a clear error indicator */}
      {state === "failed" && (
        <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-black bg-[#F06464]">
          <AlertTriangle className="h-2.5 w-2.5 text-black" strokeWidth={2.5} />
        </span>
      )}
    </div>
  );
});
