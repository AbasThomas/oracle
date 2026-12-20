"use client";

import { Check } from "lucide-react";

const STAGES = [
  { key: "planning", label: "Parse" },
  { key: "agents", label: "Investigate" },
  { key: "debate", label: "Debate" },
  { key: "verdict", label: "Evaluate" },
  { key: "futures", label: "Simulate" },
] as const;

const STAGE_INDEX: Record<string, number> = {
  planning: 0,
  agents: 1,
  debate: 2,
  verdict: 3,
  scenarios: 4,
  simulation: 4,
  complete: 5,
};

export function StageStepper({
  stage,
  status,
}: {
  stage: string | null;
  status: string;
}) {
  const idx = STAGE_INDEX[stage ?? ""] ?? 0;
  const failed = status === "FAILED" || status === "CANCELLED";
  const done = status === "COMPLETED";

  return (
    <div className="flex items-center gap-1.5" aria-label="Investigation progress">
      {STAGES.map((s, i) => {
        const state = done || i < idx ? "done" : i === idx && !failed ? "active" : "todo";
        return (
          <div key={s.key} className="flex items-center gap-1.5">
            {i > 0 && (
              <span
                className={`h-px w-3 sm:w-5 ${state !== "todo" ? "bg-white/40" : "bg-border"}`}
              />
            )}
            <span
              className={`flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.14em] transition-colors ${
                state === "active"
                  ? "text-white"
                  : state === "done"
                    ? "text-secondary"
                    : "text-muted/60"
              }`}
            >
              <span
                className={`flex h-3.5 w-3.5 items-center justify-center rounded-[2px] border text-[8px] ${
                  state === "active"
                    ? "border-white text-white"
                    : state === "done"
                      ? "border-border-strong text-secondary"
                      : "border-border text-muted/60"
                }`}
              >
                {state === "done" ? <Check className="h-2.5 w-2.5" /> : i + 1}
              </span>
              <span className="hidden xl:inline">{s.label}</span>
            </span>
          </div>
        );
      })}
      {failed && (
        <span className="ml-2 font-mono text-[9px] uppercase tracking-[0.14em] text-foreground">
          {status.toLowerCase()}
        </span>
      )}
    </div>
  );
}
