"use client";

import { memo } from "react";
import { VoiceOrb } from "react-ai-voice-visualizer";
import {
  toVisualizerState,
  type AgentOrbState,
  type LabAgent,
} from "@/lib/orb-lab";

interface AgentOrbProps {
  agent: LabAgent;
  state: AgentOrbState;
  /** Live audio drive (0-1). Undefined = no audio. */
  volume?: number;
  audioData?: Uint8Array;
  size?: number;
}

function CompletedBadge() {
  return (
    <span className="pointer-events-none absolute -bottom-1 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full border border-emerald-300/60 bg-emerald-500/90 text-[10px] font-bold text-emerald-950 shadow-lg">
      ✓
    </span>
  );
}

export const AgentOrb = memo(function AgentOrb({
  agent,
  state,
  volume,
  audioData,
  size = 96,
}: AgentOrbProps) {
  const completed = state === "completed";

  return (
    <div className="relative flex flex-col items-center gap-2">
      <div className="relative" style={{ width: size, height: size }}>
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
          noiseSpeed={state === "speaking" ? 1.6 : state === "thinking" ? 1.1 : 0.7}
        />
        {completed && <CompletedBadge />}
      </div>
      <div className="text-center">
        <div className="text-xs font-semibold tracking-wide text-zinc-200">
          {agent.name}
        </div>
        <div className="text-[10px] uppercase tracking-widest text-zinc-500">
          {state}
        </div>
      </div>
    </div>
  );
});
