"use client";

import type { AgentOrbState } from "@/lib/orb-agents";
import { useVoiceLevel } from "@/lib/voice-level";
import { AgentOrb } from "./agent-orb";

/** An agent's orb, moved by the real voice while that agent is the one speaking. */
export function LiveOrb({
  agent,
  state,
  speaking,
  size,
}: {
  agent: string;
  state: AgentOrbState;
  speaking: boolean;
  size: number;
}) {
  const { level, freq } = useVoiceLevel(speaking);
  return (
    <AgentOrb
      agentType={agent}
      state={state}
      volume={speaking ? level : undefined}
      audioData={speaking ? freq : undefined}
      size={size}
    />
  );
}
