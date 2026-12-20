"use client";

import { motion } from "motion/react";
import { agentColor, agentColorAlpha } from "@/lib/agent-colors";

export interface AgentGlyphProps {
  agentType: string;
  size?: number;
  active?: boolean;
  completed?: boolean;
  failed?: boolean;
  className?: string;
}

/**
 * Agent glyphs — each agent uses its signature color from the
 * centralized AGENT_COLORS token map.
 *
 * Color usage rules applied here:
 *  - active    → full signature color
 *  - completed → signature color @ 55%
 *  - failed    → signature color @ 30%
 *  - default   → signature color @ 22%
 */
export function AgentGlyph({
  agentType,
  size = 24,
  active = false,
  completed = false,
  failed = false,
  className = "",
}: AgentGlyphProps) {
  const key = agentType.toUpperCase();
  const baseColor = agentColor(key);

  const stroke = active
    ? baseColor
    : completed
      ? agentColorAlpha(key, 0.55)
      : failed
        ? agentColorAlpha(key, 0.3)
        : agentColorAlpha(key, 0.22);

  const subtle = active
    ? agentColorAlpha(key, 0.35)
    : agentColorAlpha(key, 0.12);

  const sw = active ? 1.5 : 1.25;

  switch (key) {
    case "ORACLE":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden>
          <motion.circle
            cx="16" cy="16" r="13"
            stroke={subtle} strokeWidth="1" strokeDasharray="6 6"
            animate={active ? { rotate: 360 } : { rotate: 0 }}
            transition={active ? { duration: 14, repeat: Infinity, ease: "linear" } : { duration: 0.4 }}
            style={{ originX: "16px", originY: "16px" }}
          />
          <line x1="16" y1="2" x2="16" y2="7" stroke={stroke} strokeWidth="1" />
          <line x1="16" y1="25" x2="16" y2="30" stroke={stroke} strokeWidth="1" />
          <line x1="2" y1="16" x2="7" y2="16" stroke={stroke} strokeWidth="1" />
          <line x1="25" y1="16" x2="30" y2="16" stroke={stroke} strokeWidth="1" />
          <motion.polygon
            points="16,8.5 23.5,16 16,23.5 8.5,16"
            stroke={stroke} strokeWidth={sw}
            fill={active ? agentColorAlpha(key, 0.08) : "none"}
            animate={active ? { scale: [1, 1.08, 1] } : { scale: 1 }}
            transition={active ? { duration: 2.6, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
            style={{ originX: "16px", originY: "16px" }}
          />
          <circle cx="16" cy="16" r="1.8" fill={stroke} />
        </svg>
      );

    case "STRATEGIST":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden>
          <circle cx="14" cy="14" r="3" stroke={stroke} strokeWidth={sw} />
          {([[14,10,14,4],[18,14,24,14],[14,18,14,24],[10,14,4,14]] as number[][]).map(([x1,y1,x2,y2], i) => (
            <motion.line
              key={i} x1={x1} y1={y1} x2={x2} y2={y2}
              stroke={stroke} strokeWidth={sw} strokeLinecap="square"
              animate={active ? { pathLength: [0.35, 1, 0.35], opacity: [0.45, 1, 0.45] } : { pathLength: 1, opacity: 1 }}
              transition={active ? { duration: 2.2, delay: i * 0.25, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
            />
          ))}
          <path d="M14 4 L12 6.5 M14 4 L16 6.5" stroke={stroke} strokeWidth="1" />
        </svg>
      );

    case "SKEPTIC":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden>
          <motion.path
            d="M 14 4 A 10 10 0 0 1 24 14" stroke={stroke} strokeWidth={sw}
            animate={active ? { rotate: [0, -14, 0] } : { rotate: 0 }}
            transition={active ? { duration: 2.8, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
            style={{ originX: "14px", originY: "14px" }}
          />
          <motion.path
            d="M 14 24 A 10 10 0 0 1 4 14" stroke={stroke} strokeWidth={sw}
            animate={active ? { rotate: [0, 14, 0] } : { rotate: 0 }}
            transition={active ? { duration: 2.8, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
            style={{ originX: "14px", originY: "14px" }}
          />
          <line x1="8" y1="20" x2="20" y2="8" stroke={subtle} strokeWidth={sw} />
          <circle cx="14" cy="14" r="1.6" fill={stroke} />
        </svg>
      );

    case "RED_TEAM":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden>
          <polygon points="14,3 25,14 14,25 3,14" stroke={subtle} strokeWidth="1" strokeDasharray={failed ? "3 2" : "none"} />
          <motion.line
            x1="9.5" y1="9.5" x2="18.5" y2="18.5" stroke={stroke} strokeWidth={sw}
            animate={active ? { x: [0, -1.2, 0], y: [0, -1.2, 0] } : { x: 0, y: 0 }}
            transition={active ? { duration: 1.8, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
          />
          <motion.line
            x1="18.5" y1="9.5" x2="9.5" y2="18.5" stroke={stroke} strokeWidth={sw}
            animate={active ? { x: [0, 1.2, 0], y: [0, 1.2, 0] } : { x: 0, y: 0 }}
            transition={active ? { duration: 1.8, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
          />
        </svg>
      );

    case "RESEARCHER":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden>
          <motion.circle
            cx="14" cy="14" r="4" stroke={stroke} strokeWidth={sw}
            animate={active ? { r: [3.5, 10.5], opacity: [0.95, 0] } : { r: 4, opacity: 1 }}
            transition={active ? { duration: 2.1, repeat: Infinity, ease: "easeOut" } : { duration: 0.3 }}
          />
          <motion.circle
            cx="14" cy="14" r="7.5" stroke={subtle} strokeWidth="1"
            animate={active ? { r: [3.5, 10.5], opacity: [0.7, 0] } : { r: 7.5, opacity: 1 }}
            transition={active ? { duration: 2.1, delay: 1.05, repeat: Infinity, ease: "easeOut" } : { duration: 0.3 }}
          />
          <circle cx="14" cy="14" r="10.5" stroke={subtle} strokeWidth="1" />
          <circle cx="14" cy="14" r="1.8" fill={stroke} />
        </svg>
      );

    case "ADVOCATE":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden>
          <motion.path
            d="M10 6 H6 V22 H10" stroke={stroke} strokeWidth={sw}
            animate={active ? { x: [0, 2, 0] } : { x: 0 }}
            transition={active ? { duration: 2.4, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
          />
          <motion.path
            d="M18 6 H22 V22 H18" stroke={stroke} strokeWidth={sw}
            animate={active ? { x: [0, -2, 0] } : { x: 0 }}
            transition={active ? { duration: 2.4, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
          />
          <line x1="14" y1="8" x2="14" y2="20" stroke={subtle} strokeWidth="1" />
          <circle cx="14" cy="14" r="2" stroke={stroke} strokeWidth="1.2" />
        </svg>
      );

    case "SIMULATOR":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden>
          <line x1="4" y1="14" x2="11" y2="14" stroke={stroke} strokeWidth={sw} />
          <motion.path
            d="M11 14 C15 14 16 7 22 7" stroke={stroke} strokeWidth={sw}
            animate={active ? { pathLength: [0.2, 1, 1] } : { pathLength: 1 }}
            transition={active ? { duration: 2, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
          />
          <motion.path
            d="M11 14 H23" stroke={stroke} strokeWidth={sw}
            animate={active ? { pathLength: [0.2, 1, 1] } : { pathLength: 1 }}
            transition={active ? { duration: 2, delay: 0.25, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
          />
          <motion.path
            d="M11 14 C15 14 16 21 22 21" stroke={stroke} strokeWidth={sw}
            animate={active ? { pathLength: [0.2, 1, 1] } : { pathLength: 1 }}
            transition={active ? { duration: 2, delay: 0.5, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
          />
          <circle cx="22.5" cy="7" r="1.4" fill={stroke} />
          <circle cx="23.5" cy="14" r="1.4" fill={stroke} />
          <circle cx="22.5" cy="21" r="1.4" fill={stroke} />
        </svg>
      );

    case "JUDGE":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden>
          <motion.path
            d="M4 9 L8 14 L4 19" stroke={subtle} strokeWidth="1.2"
            animate={active ? { x: [0, 2, 0] } : { x: 0 }}
            transition={active ? { duration: 2.2, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
          />
          <motion.path
            d="M24 9 L20 14 L24 19" stroke={subtle} strokeWidth="1.2"
            animate={active ? { x: [0, -2, 0] } : { x: 0 }}
            transition={active ? { duration: 2.2, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
          />
          <polygon
            points="14,5 21,14 14,23 7,14"
            stroke={stroke} strokeWidth={sw}
            fill={active || completed ? agentColorAlpha(key, 0.08) : "none"}
          />
          <circle cx="14" cy="14" r="2" fill={stroke} />
        </svg>
      );

    default:
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden>
          <rect x="6" y="6" width="16" height="16" stroke={stroke} strokeWidth={sw} />
          <circle cx="14" cy="14" r="2" fill={stroke} />
        </svg>
      );
  }
}
