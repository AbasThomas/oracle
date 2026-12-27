"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { agentColor, agentColorAlpha } from "@/lib/agent-colors";
import { agentLabel } from "@/lib/narration";
import type { AgentOrbState } from "@/lib/orb-agents";
import { LiveOrb } from "./live-orb";
import { reportUnscaledSize } from "./orb-measure";
import styles from "./analysis.module.css";

/** Clockwise from the top. Challengers sit opposite the agents they question. */
const TABLE = ["ORACLE", "SKEPTIC", "RED_TEAM", "JUDGE", "RESEARCHER", "ADVOCATE", "STRATEGIST"];
const LISTENER_SCALE = 0.52;

interface Props {
  /** Whose line is in focus, spoken or selected. */
  speaker: string | null;
  target: string | null;
  /** True while that line is coming out of the speakers. */
  audible: boolean;
  stateOf: (agent: string) => AgentOrbState;
  children: ReactNode;
}

export function RoundTable({ speaker, target, audible, stateOf, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const size = Math.round(Math.max(64, Math.min(132, box.h * 0.23, box.w * 0.22)));
  useLayoutEffect(() => reportUnscaledSize(ref.current), [size, box.w > 0]);

  // Too small to hold words in the middle: they go underneath instead.
  const compact = box.w < 600;
  const foot = compact ? 34 : 0;
  const cx = box.w / 2;
  const cy = (box.h - foot) / 2 - (compact ? 0 : 8);
  const rx = Math.max(0, Math.min(box.w / 2 - size / 2 - 12, 430));
  const ry = Math.max(0, Math.min((box.h - foot) / 2 - size / 2 - (compact ? 4 : 24), 300));
  const angleOf = (agent: string) => (TABLE.indexOf(agent) / TABLE.length) * Math.PI * 2 - Math.PI / 2;
  const point = (angle: number) => ({ x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry });

  // The connection runs along the table's edge, never across the words.
  let link: string | null = null;
  if (speaker && target && speaker !== target && TABLE.includes(speaker) && TABLE.includes(target)) {
    const turn = (angleOf(target) - angleOf(speaker) + Math.PI * 2) % (Math.PI * 2);
    const from = point(angleOf(speaker));
    const to = point(angleOf(target));
    link = `M ${from.x} ${from.y} A ${rx} ${ry} 0 0 ${turn <= Math.PI ? 1 : 0} ${to.x} ${to.y}`;
  }

  return (
    <div ref={ref} className="relative h-full w-full overflow-hidden">
      {box.w > 0 && (
        <>
          <svg aria-hidden className="absolute inset-0 h-full w-full">
            <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="rgba(255,255,255,0.16)" />
            {link && speaker && (
              <path
                key={link}
                d={link}
                fill="none"
                stroke={agentColor(speaker)}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            )}
            {link && speaker && (
              <circle
                key={`${link}-dot`}
                r="6"
                fill={agentColor(speaker)}
                className={styles.courier}
                style={{ offsetPath: `path("${link}")` }}
              />
            )}
          </svg>
          {TABLE.map((agent) => {
            const { x, y } = point(angleOf(agent));
            const active = agent === speaker;
            const scale = active ? 1 : LISTENER_SCALE;
            return (
              <div key={agent}>
                <div
                  className={styles.seat}
                  style={{
                    width: size,
                    height: size,
                    transform: `translate(${x - size / 2}px, ${y - size / 2}px) scale(${scale})`,
                  }}
                >
                  <LiveOrb agent={agent} state={stateOf(agent)} speaking={active && audible} size={size} />
                </div>
                {/* No room for names around a phone-sized table; the caption names both sides. */}
                {!compact && (
                  <span
                    className={`${styles.seat} whitespace-nowrap rounded bg-background px-1.5 text-sm ${active ? "font-semibold" : agent === target ? "" : "text-secondary"}`}
                    style={{
                      transform: `translate(${x}px, ${y + (size * scale) / 2 + 10}px) translateX(-50%)`,
                      color: active
                        ? agentColor(agent)
                        : agent === target
                          ? agentColorAlpha(agent, 0.9)
                          : undefined,
                    }}
                  >
                    {agentLabel(agent)}
                  </span>
                )}
              </div>
            );
          })}
        </>
      )}
      <div
        className="absolute flex flex-col items-center justify-center text-center"
        style={
          compact
            ? { left: 0, right: 0, bottom: 0, height: foot }
            : {
                left: cx - (rx - size * 0.55),
                width: Math.max(0, (rx - size * 0.55) * 2),
                top: cy - ry + size * 0.62,
                height: Math.max(0, ry * 2 - size * 1.1),
              }
        }
      >
        {children}
      </div>
    </div>
  );
}
