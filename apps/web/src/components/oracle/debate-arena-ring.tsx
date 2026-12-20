"use client";

import { useMemo } from "react";
import { motion } from "motion/react";
import { AGENT_META, AGENT_ORDER } from "@/lib/oracle";
import { agentColor, agentColorAlpha } from "@/lib/agent-colors";
import { AgentGlyph } from "./agent-glyph";
import { ORACLE_EASE } from "./motion-primitives";

interface DebateArenaRingProps {
  speakingAgent: string | null;
  targetAgent: string | null;
  messageType: string | null;
  converged?: boolean;
  onSelectAgent?: (agent: string) => void;
}

const CX = 112;
const CY = 92;
const RX = 76;
const RY = 62;

export function DebateArenaRing({
  speakingAgent,
  targetAgent,
  messageType,
  converged = false,
  onSelectAgent,
}: DebateArenaRingProps) {
  const positions = useMemo(() => {
    const order = ["JUDGE", ...AGENT_ORDER.filter((a) => a !== "JUDGE")];
    return order.map((agentType, i) => {
      const angle  = (i / order.length) * Math.PI * 2 - Math.PI / 2;
      const rScale = converged ? 0.56 : 1;
      return {
        agentType,
        x: CX + Math.cos(angle) * RX * rScale,
        y: CY + Math.sin(angle) * RY * rScale,
      };
    });
  }, [converged]);

  const posMap = useMemo(() => new Map(positions.map((p) => [p.agentType, p])), [positions]);

  const srcKey    = speakingAgent?.toUpperCase() ?? null;
  const tgtKey    = targetAgent?.toUpperCase() ?? null;
  const srcPos    = srcKey ? posMap.get(srcKey) : null;
  const tgtPos    = tgtKey ? posMap.get(tgtKey) : null;
  const srcColor  = agentColor(srcKey);
  const tgtColor  = agentColor(tgtKey);
  const isChallenge = messageType?.toUpperCase() === "CHALLENGE";

  // Midpoint for the signal to change color (for debate: src color → tgt color)
  const midX = srcPos && tgtPos ? (srcPos.x + tgtPos.x) / 2 : null;
  const midY = srcPos && tgtPos ? (srcPos.y + tgtPos.y) / 2 : null;

  return (
    <div className="flex flex-col items-center px-5 pb-4 pt-5">
      <div className="relative h-[184px] w-[224px]">
        <svg viewBox="0 0 224 184" className="absolute inset-0 h-full w-full" aria-hidden>
          {/* Orbital ring */}
          <ellipse
            cx={CX} cy={CY} rx={RX} ry={RY}
            fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={0.75}
          />

          {/* Spokes — colored by each agent */}
          {positions.map((p) => {
            const isActive = p.agentType === srcKey || p.agentType === tgtKey;
            const color    = agentColor(p.agentType);
            return (
              <line
                key={`spoke-${p.agentType}`}
                x1={CX} y1={CY} x2={p.x} y2={p.y}
                stroke={
                  converged
                    ? agentColorAlpha(p.agentType, 0.22)
                    : isActive
                      ? agentColorAlpha(p.agentType, 0.35)
                      : agentColorAlpha(p.agentType, 0.06)
                }
                strokeWidth={0.75}
              />
            );
          })}

          {/* Active debate line: src color → tgt color */}
          {srcPos && tgtPos && srcPos.agentType !== tgtPos.agentType && (
            <defs>
              <linearGradient id="debate-line-grad" x1={srcPos.x} y1={srcPos.y} x2={tgtPos.x} y2={tgtPos.y} gradientUnits="userSpaceOnUse">
                <stop offset="0%"   stopColor={srcColor} stopOpacity="0.9" />
                <stop offset="100%" stopColor={tgtColor} stopOpacity="0.9" />
              </linearGradient>
            </defs>
          )}
          {srcPos && tgtPos && srcPos.agentType !== tgtPos.agentType && (
            <motion.line
              key={`${srcPos.agentType}-${tgtPos.agentType}`}
              x1={srcPos.x} y1={srcPos.y} x2={tgtPos.x} y2={tgtPos.y}
              stroke="url(#debate-line-grad)"
              strokeWidth={1.25}
              strokeDasharray={isChallenge ? "3 3" : undefined}
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.38, ease: ORACLE_EASE }}
            />
          )}

          {/* Signal particle: src color arrives at tgt */}
          {srcPos && tgtPos && srcPos.agentType !== tgtPos.agentType && (
            <>
              {/* Primary: src color */}
              <circle r="2.2" fill={srcColor}>
                <animateMotion
                  dur="1.4s"
                  repeatCount="indefinite"
                  path={`M ${srcPos.x} ${srcPos.y} L ${tgtPos.x} ${tgtPos.y}`}
                />
              </circle>
              {/* Secondary: tgt color, offset — arrives "in response" */}
              {srcColor !== tgtColor && (
                <circle r="1.6" fill={tgtColor} opacity="0.75">
                  <animateMotion
                    dur="1.8s"
                    begin="0.7s"
                    repeatCount="indefinite"
                    path={`M ${tgtPos.x} ${tgtPos.y} L ${srcPos.x} ${srcPos.y}`}
                  />
                </circle>
              )}
            </>
          )}
        </svg>

        {/* Central ORACLE hub */}
        <div
          style={{ left: CX - 20, top: CY - 20 }}
          className="absolute flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-[#080808]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="ORACLE" className="h-7 w-7 rounded-xl object-contain" draggable={false} />
        </div>

        {/* Agent nodes */}
        {positions.map((p) => {
          const isSpeaking = p.agentType === srcKey;
          const isTarget   = p.agentType === tgtKey;
          const color      = agentColor(p.agentType);
          const borderColor = isSpeaking
            ? agentColorAlpha(p.agentType, 0.9)
            : isTarget
              ? agentColorAlpha(p.agentType, 0.55)
              : agentColorAlpha(p.agentType, 0.15);

          return (
            <motion.button
              key={p.agentType}
              type="button"
              onClick={() => onSelectAgent?.(p.agentType)}
              title={AGENT_META[p.agentType]?.label ?? p.agentType}
              animate={{
                left:  p.x - 14,
                top:   p.y - 14,
                scale: isSpeaking ? 1.15 : 1,
              }}
              transition={{ duration: 0.42, ease: ORACLE_EASE }}
              style={{
                borderColor,
                boxShadow: isSpeaking
                  ? `0 0 14px -3px ${agentColorAlpha(p.agentType, 0.5)}`
                  : isTarget
                    ? `0 0 8px -3px ${agentColorAlpha(p.agentType, 0.3)}`
                    : undefined,
                background: isSpeaking ? agentColorAlpha(p.agentType, 0.12) : "#0A0A0A",
              }}
              className="absolute flex h-7 w-7 items-center justify-center rounded-full border transition-all duration-200"
            >
              {/* Speaking pulse ring */}
              {isSpeaking && (
                <span
                  className="pointer-events-none absolute -inset-1.5 animate-ping rounded-full border opacity-40"
                  style={{ borderColor: color }}
                />
              )}
              <AgentGlyph agentType={p.agentType} size={13} active={isSpeaking} completed={!isSpeaking} />
            </motion.button>
          );
        })}
      </div>

      {/* Status caption */}
      <div className="mt-1.5 h-5 text-center">
        {speakingAgent ? (
          <p className="text-[11px]">
            <span style={{ color: agentColor(srcKey) }}>
              {AGENT_META[srcKey ?? ""]?.label ?? speakingAgent}
            </span>
            {targetAgent && (
              <>
                <span className="mx-1.5 text-white/25">→</span>
                <span style={{ color: agentColor(tgtKey) }}>
                  {AGENT_META[tgtKey ?? ""]?.label ?? targetAgent}
                </span>
              </>
            )}
          </p>
        ) : converged ? (
          <p className="text-[11px] text-white/50">Council converged</p>
        ) : (
          <p className="text-[11px] text-white/30">Council ready</p>
        )}
      </div>
    </div>
  );
}
