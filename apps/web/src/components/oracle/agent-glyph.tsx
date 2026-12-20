"use client";

import { motion } from "motion/react";
import {
  Crosshair,
  Strategy,
  Question,
  Sword,
  Microscope,
  Scales,
  Tree,
  Gavel,
  Square,
} from "@phosphor-icons/react";
import { agentColor, agentColorAlpha } from "@/lib/agent-colors";
import { ORACLE_EASE } from "./motion-primitives";

export interface AgentGlyphProps {
  agentType: string;
  size?: number;
  active?: boolean;
  completed?: boolean;
  failed?: boolean;
  className?: string;
}

type PhosphorWeight = "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
type IconEntry = { Icon: React.FC<{ size?: number; weight?: PhosphorWeight; color?: string }>; weight: PhosphorWeight };

/** Phosphor icon + default weight per agent */
const AGENT_ICON: Record<string, IconEntry> = {
  ORACLE:     { Icon: Crosshair,  weight: "thin"    },
  STRATEGIST: { Icon: Strategy,   weight: "regular" },
  SKEPTIC:    { Icon: Question,   weight: "regular" },
  RED_TEAM:   { Icon: Sword,      weight: "regular" },
  RESEARCHER: { Icon: Microscope, weight: "regular" },
  ADVOCATE:   { Icon: Scales,     weight: "regular" },
  SIMULATOR:  { Icon: Tree,       weight: "regular" },
  JUDGE:      { Icon: Gavel,      weight: "regular" },
};

export function AgentGlyph({
  agentType,
  size = 24,
  active = false,
  completed = false,
  failed = false,
  className = "",
}: AgentGlyphProps) {
  const key   = agentType.toUpperCase();
  const entry = AGENT_ICON[key] ?? { Icon: Square, weight: "regular" as const };
  const { Icon, weight } = entry;

  const color = active
    ? agentColor(key)
    : completed
      ? agentColorAlpha(key, 0.6)
      : failed
        ? agentColorAlpha(key, 0.3)
        : agentColorAlpha(key, 0.28);

  // ORACLE gets a special animated container
  if (key === "ORACLE") {
    return (
      <span className={`relative inline-flex items-center justify-center ${className}`} style={{ width: size, height: size }}>
        {active && (
          <motion.span
            aria-hidden
            className="absolute inset-0 rounded-full"
            style={{ border: `1px solid ${agentColorAlpha("ORACLE", 0.25)}` }}
            animate={{ scale: [1, 1.5, 1], opacity: [0.5, 0, 0.5] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          />
        )}
        <Icon
          size={size}
          weight={active ? "bold" : weight}
          color={color}
        />
      </span>
    );
  }

  // All specialist agents — icon with optional active pulse ring
  return (
    <span className={`relative inline-flex items-center justify-center ${className}`} style={{ width: size, height: size }}>
      {active && (
        <motion.span
          aria-hidden
          className="absolute inset-0 rounded-full"
          style={{ border: `1px solid ${agentColorAlpha(key, 0.4)}` }}
          animate={{ scale: [1, 1.6, 1], opacity: [0.6, 0, 0.6] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
        />
      )}
      <motion.span
        animate={active ? { scale: [1, 1.06, 1] } : { scale: 1 }}
        transition={active ? { duration: 2.4, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3, ease: ORACLE_EASE }}
      >
        <Icon
          size={size}
          weight={active ? "fill" : completed ? "regular" : failed ? "light" : "light"}
          color={color}
        />
      </motion.span>
    </span>
  );
}
