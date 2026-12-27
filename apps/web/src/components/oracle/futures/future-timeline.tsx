"use client";

import { useEffect, useMemo, useState } from "react";
import { Pause, Play } from "lucide-react";
import { amount, momentAt, monthlyOf, runningTotal, type Moment } from "@/lib/futures";
import type { Scenario } from "@/lib/oracle";
import styles from "./futures.module.css";

const W = 1000;
const H = 56;
const STEP_MS = 750;

interface Props {
  scenario: Scenario;
  color: string;
  moments: Moment[];
  /** The month being looked at, or the position of a moment when there are no months. */
  at: number;
  onMove: (at: number) => void;
  waiting: boolean;
}

/** Move through one future, month by month. Hypothetical time, never live. */
export function FutureTimeline({ scenario, color, moments, at, onMove, waiting }: Props) {
  const monthly = monthlyOf(scenario);
  const last = monthly.length;
  const [playing, setPlaying] = useState(false);

  useEffect(() => setPlaying(false), [scenario.id]);
  useEffect(() => {
    if (!playing) return;
    if (at >= last) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => onMove(at + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, at, last, onMove]);

  const total = useMemo(() => runningTotal(scenario), [scenario]);

  if (last === 0) {
    return (
      <section aria-label="Timeline" className="border-t border-border px-4 py-3 lg:px-6">
        {moments.length === 0 ? (
          <p className="text-[15px] text-secondary">
            {waiting ? "Working out how this future unfolds." : "No stages were described for this future."}
          </p>
        ) : (
          <ol className="flex gap-6 overflow-x-auto">
            {moments.map((m, i) => (
              <li key={m.title} className="shrink-0">
                <button
                  type="button"
                  onClick={() => onMove(i)}
                  aria-current={i === at ? "step" : undefined}
                  className={`min-h-[44px] max-w-[220px] border-t-2 pt-2 text-left text-[15px] leading-snug transition-colors ${
                    i === at ? "border-current text-white" : "border-border-strong text-secondary hover:text-foreground"
                  }`}
                >
                  <span className="block text-sm">{m.when}</span>
                  {m.title}
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
    );
  }

  const low = Math.min(0, ...total);
  const high = Math.max(0, ...total);
  const x = (month: number) => (last === 1 ? W / 2 : ((month - 1) / (last - 1)) * W);
  const y = (v: number) => 4 + (1 - (v - low) / (high - low || 1)) * (H - 8);
  const now = monthly[at - 1];
  const moment = momentAt(moments, at);
  const toggle = () => {
    if (!playing && at >= last) onMove(1);
    setPlaying(!playing);
  };

  return (
    <section aria-label="Timeline" className="border-t border-border px-4 pb-3 pt-3 lg:px-6">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-[15px]">
        <strong className="w-[78px] font-semibold tabular-nums">Month {at}</strong>
        <span className="min-w-0 flex-1 truncate" aria-live="polite">
          {moment ? (
            <>
              {moment.title}
              {moment.month !== at && <span className="text-secondary"> since month {moment.month}</span>}
            </>
          ) : (
            <span className="text-secondary">The start</span>
          )}
        </span>
        <span className="flex flex-wrap gap-x-5 tabular-nums text-secondary">
          <span className="hidden sm:inline">
            Customers <span className="text-white">{amount(now.subscribers)}</span>
          </span>
          <span className="hidden sm:inline">
            Profit this month <span className="text-white">{amount(now.profit)}</span>
          </span>
          <span>
            Total so far <span className="text-white">{amount(total[at - 1])}</span>
          </span>
        </span>
      </div>
      <div className="mt-2 flex items-center gap-4">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? "Pause" : "Watch this future unfold"}
          title={playing ? "Pause" : "Watch this future unfold"}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/30 transition-colors hover:bg-white hover:text-black"
        >
          {playing ? <Pause aria-hidden className="h-4 w-4 fill-current" /> : <Play aria-hidden className="h-4 w-4 fill-current" />}
        </button>
        <div className="min-w-0 flex-1 px-1.5">
          <div className={`${styles.track} relative h-14`}>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
              <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="#383838" vectorEffect="non-scaling-stroke" />
              <polyline points={total.map((v, i) => `${x(i + 1)},${y(v)}`).join(" ")} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={2} vectorEffect="non-scaling-stroke" />
              <polyline points={total.slice(0, at).map((v, i) => `${x(i + 1)},${y(v)}`).join(" ")} fill="none" stroke={color} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
              <line x1={x(at)} x2={x(at)} y1={0} y2={H} stroke="#F5F5F5" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            </svg>
            <span
              aria-hidden
              className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"
              style={{ left: `${x(at) / 10}%`, top: `${(y(total[at - 1]) / H) * 100}%` }}
            />
            <input
              type="range"
              min={1}
              max={last}
              value={at}
              onChange={(e) => {
                setPlaying(false);
                onMove(Number(e.target.value));
              }}
              aria-label="Month"
              aria-valuetext={`Month ${at}. ${moment?.title ?? "The start"}`}
              className={styles.scrub}
            />
          </div>
          <div className="relative mt-1 h-6">
            {moments.map((m, i) => (
              <button
                key={`${m.month}-${m.title}`}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  onMove(m.month!);
                }}
                title={`Month ${m.month}: ${m.title}`}
                aria-label={`Month ${m.month}: ${m.title}`}
                className="group absolute top-0 flex h-6 w-6 -translate-x-1/2 items-center justify-center"
                style={{ left: `${x(m.month!) / 10}%`, zIndex: i }}
              >
                <span
                  className={`block h-2.5 w-2.5 transition-transform group-hover:scale-150 ${m.turningPoint ? "rotate-45" : "rounded-full"} ${
                    m === moment ? "scale-125 bg-white" : "bg-[#7a7a7a]"
                  }`}
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
