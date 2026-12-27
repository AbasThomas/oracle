"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { agentColor } from "@/lib/agent-colors";
import type { Activity } from "@/lib/narration";
import { AGENT_META, type AgentExecution } from "@/lib/oracle";
import type { AgentOrbState } from "@/lib/orb-agents";
import { LiveOrb } from "./live-orb";
import styles from "./analysis.module.css";

/** Reading order: left and right of ORACLE, top to bottom. The Judge sits below. */
const SEATS = ["STRATEGIST", "SKEPTIC", "ADVOCATE", "RED_TEAM", "RESEARCHER", "SIMULATOR", "JUDGE"];
const SEAT_CLASS = [
  styles.seat1,
  styles.seat2,
  styles.seat3,
  styles.seat4,
  styles.seat5,
  styles.seat6,
  styles.seat7,
];

export type AgentStatus = "waiting" | "working" | "finished" | "failed";

export function agentStatus(exec: AgentExecution | undefined): AgentStatus {
  switch (exec?.status) {
    case "RUNNING":
      return "working";
    case "COMPLETED":
      return "finished";
    case "FAILED":
      return "failed";
    default:
      return "waiting";
  }
}

const STATUS_LABEL: Record<AgentStatus, string> = {
  waiting: "Waiting",
  working: "Working",
  finished: "Finished",
  failed: "Couldn't finish",
};

/** Agents whose turn comes later say so, rather than looking stuck. */
/** For the two that report on another page. */
const LATER_DONE: Record<string, string> = {
  JUDGE: "My verdict is on the Verdict page.",
  SIMULATOR: "The futures I worked out are on the Futures page.",
};
const LATER: Record<string, string> = {
  JUDGE: "Weighs the discussion after the debate.",
  SIMULATOR: "Tests different futures after the verdict.",
};

export function orbStateFor(status: AgentStatus, speaking: boolean): AgentOrbState {
  if (status === "failed") return "failed";
  if (speaking) return "speaking";
  if (status === "working") return "thinking";
  return status === "finished" ? "completed" : "idle";
}

/** Something that just moved between ORACLE and a specialist. */
export interface Courier {
  key: string;
  agent: string;
  toAgent: boolean;
}

interface Props {
  executions: AgentExecution[];
  activity: Activity[];
  findingsByAgent: Record<string, number>;
  /** Agent whose voice is playing right now. */
  speaking: string | null;
  spokenText: string | null;
  selected: string | null;
  onSelect: (agent: string) => void;
  courier: Courier | null;
  heading: string;
  detail: string;
}

export function AgentNetwork({
  executions,
  activity,
  findingsByAgent,
  speaking,
  spokenText,
  selected,
  onSelect,
  courier,
  heading,
  detail,
}: Props) {
  const seatsRef = useRef<HTMLDivElement>(null);
  const [hubSize, setHubSize] = useState(0);
  const [paths, setPaths] = useState<Record<string, string>>({});

  // Lines are drawn from the laid-out cards, so they always meet their edges.
  useLayoutEffect(() => {
    const seats = seatsRef.current;
    if (!seats) return;
    const measure = () => {
      const orb = seats.querySelector<HTMLElement>("[data-hub]")!;
      setHubSize(orb.offsetWidth);
      const box = seats.getBoundingClientRect();
      const hub = orb.getBoundingClientRect();
      const cx = hub.left + hub.width / 2 - box.left;
      const cy = hub.top + hub.height / 2 - box.top;
      const r = hub.width / 2 + 14;
      const next: Record<string, string> = {};
      for (const card of seats.querySelectorAll<HTMLElement>("[data-agent]")) {
        const c = card.getBoundingClientRect();
        const midX = c.left + c.width / 2 - box.left;
        const midY = c.top + c.height / 2 - box.top;
        if (Math.abs(midX - cx) < 8) {
          const label = seats.querySelector<HTMLElement>("[data-hub-label]")!.getBoundingClientRect();
          next[card.dataset.agent!] = `M ${cx} ${label.bottom - box.top + 12} L ${cx} ${c.top - box.top}`;
          continue;
        }
        const side = midX < cx ? -1 : 1;
        const edge = (side < 0 ? c.right : c.left) - box.left;
        // Out from ORACLE, along a shared rail in the gutter, into the card.
        const start = cx + side * r;
        const rail = edge - side * 28;
        const drop = midY - cy;
        const corner = Math.min(16, Math.abs(drop) / 2);
        const turn = Math.sign(drop) * corner;
        next[card.dataset.agent!] =
          Math.abs(drop) < 2
            ? `M ${start} ${cy} L ${edge} ${midY}`
            : `M ${start} ${cy} L ${rail - side * corner} ${cy} Q ${rail} ${cy} ${rail} ${cy + turn} ` +
              `L ${rail} ${midY - turn} Q ${rail} ${midY} ${rail + side * corner} ${midY} L ${edge} ${midY}`;
      }
      setPaths((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(seats);
    seats.querySelectorAll("[data-agent], [data-hub-label]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const statusOf = (agent: string) => agentStatus(executions.find((e) => e.agentType === agent));

  // Rails are shared, so whoever is active is drawn last, on top.
  const isLive = (agent: string) => speaking === agent || statusOf(agent) === "working";
  const drawOrder = [...SEATS].sort((a, b) => Number(isLive(a)) - Number(isLive(b)));

  return (
    <div className={`${styles.network} overflow-y-auto`}>
      <div ref={seatsRef} className={styles.seats}>
        <svg aria-hidden className={styles.lines}>
          {drawOrder.map((agent) => {
            const status = statusOf(agent);
            const live = isLive(agent);
            return (
              <path
                key={agent}
                d={paths[agent]}
                fill="none"
                strokeWidth={live ? 2 : 1}
                stroke={
                  live
                    ? agentColor(agent)
                    : status === "finished"
                      ? "rgba(255,255,255,0.34)"
                      : "rgba(255,255,255,0.16)"
                }
                className="transition-[stroke] duration-500"
              />
            );
          })}
          {courier && paths[courier.agent] && (
            <circle
              key={courier.key}
              r="5"
              fill={agentColor(courier.agent)}
              className={styles.courier}
              style={{
                offsetPath: `path("${paths[courier.agent]}")`,
                animationDirection: courier.toAgent ? "normal" : "reverse",
              }}
            />
          )}
        </svg>

        <div className={styles.hub}>
          <div data-hub className="relative shrink-0" style={{ width: "var(--hub)", height: "var(--hub)" }}>
            {hubSize > 0 && (
              <LiveOrb
                agent="ORACLE"
                state={
                  speaking === "ORACLE"
                    ? "speaking"
                    : executions.some((e) => e.status === "RUNNING")
                      ? "thinking"
                      : "idle"
                }
                speaking={speaking === "ORACLE"}
                size={hubSize}
              />
            )}
          </div>
          <div data-hub-label>
            <p className="text-xl font-light tracking-[-0.02em]">
              {heading}
            </p>
            <p className="mt-1 text-sm text-secondary">{detail}</p>
          </div>
        </div>

        {SEATS.map((agent, i) => {
          const status = statusOf(agent);
          const isSpeaking = speaking === agent;
          const latest = [...activity].reverse().find((a) => a.agent === agent && a.kind !== "finding");
          const line =
            (isSpeaking && spokenText) ||
            latest?.text ||
            (status === "waiting" ? (LATER[agent] ?? "Waiting for its turn.") : (status === "finished" ? (LATER_DONE[agent] ?? "") : ""));
          const count = findingsByAgent[agent] ?? 0;
          return (
            <button
              key={agent}
              type="button"
              data-agent={agent}
              aria-pressed={selected === agent}
              onClick={() => onSelect(agent)}
              className={`${SEAT_CLASS[i]} ${styles.card} relative flex flex-col rounded-2xl border bg-[#0e0e0e] text-left transition-[border-color,background-color] duration-300 hover:bg-[#161616]`}
              style={{
                borderColor: isSpeaking
                  ? agentColor(agent)
                  : selected === agent
                    ? "rgba(255,255,255,0.7)"
                    : "rgba(255,255,255,0.14)",
              }}
            >
              <span className="flex w-full items-center gap-3">
                <LiveOrb
                  agent={agent}
                  state={orbStateFor(status, isSpeaking)}
                  speaking={isSpeaking}
                  size={44}
                />
                <span className="min-w-0 flex-1">
                  <span className={`${styles.name} block text-base font-semibold leading-tight`}>
                    {AGENT_META[agent].label}
                  </span>
                  <span className={`${styles.words} block truncate text-sm text-secondary`}>
                    {AGENT_META[agent].blurb}
                  </span>
                </span>
              </span>
              <span
                className={`${styles.words} mt-3 line-clamp-3 text-sm leading-snug ${status === "waiting" && !isSpeaking ? "text-secondary" : "text-foreground"}`}
              >
                {line}
              </span>
              <span className={`${styles.foot} mt-auto flex justify-between gap-3 pt-3 text-sm`}>
                <span
                  style={{
                    color: isSpeaking || status === "working" ? agentColor(agent) : "rgba(255,255,255,0.6)",
                  }}
                >
                  {isSpeaking ? "Speaking" : STATUS_LABEL[status]}
                </span>
                {count > 0 && (
                  <span className={`${styles.count} text-secondary`}>
                    {count} {count === 1 ? "finding" : "findings"}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
