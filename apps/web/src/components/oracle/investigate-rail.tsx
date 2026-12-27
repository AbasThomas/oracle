"use client";

import { useEffect, useRef } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { agentColor } from "@/lib/agent-colors";
import { agentLabel, categoryLabel, countByCategory, displayText, type Activity } from "@/lib/narration";
import { AGENT_META, timeAgo, type AgentExecution, type Finding } from "@/lib/oracle";
import { agentStatus, orbStateFor } from "./agent-network";
import { LiveOrb } from "./live-orb";
import styles from "./analysis.module.css";

export interface Inspecting {
  agent: string;
  findingId?: string;
}

interface Props {
  activity: Activity[];
  findings: Finding[];
  executions: AgentExecution[];
  inspecting: Inspecting | null;
  onInspect: (target: Inspecting | null) => void;
  onAllFindings: () => void;
  speaking: string | null;
  /** Set once every specialist is done. */
  summary: string | null;
  /** Set when the analysis ended before the specialists did. */
  stopped: string | null;
  onProceed: (() => void) | null;
}

const KIND_LABEL: Record<Activity["kind"], string> = {
  briefing: "Briefing",
  started: "Started",
  progress: "Update",
  finding: "Finding",
  finished: "Finished",
  failed: "Couldn't finish",
  ready: "Ready",
};

export function InvestigateRail(props: Props) {
  const { activity, findings, summary, stopped, inspecting, onInspect, onProceed, onAllFindings } = props;

  return (
    <aside className="flex min-h-0 flex-col border-t lg:overflow-hidden border-border bg-background-2 lg:border-l lg:border-t-0">
      {(summary || stopped) && (
        <section
          aria-label="Investigation summary"
          className="shrink-0 border-b border-border p-5 lg:p-6"
        >
          <h2 className={`${styles.title} text-2xl`}>
            {summary ? "Investigation complete" : "Investigation stopped"}
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-foreground">
            {summary ? summary.replace(/^Investigation complete\.\s*/, "") : stopped}
          </p>
          {summary && findings.length > 0 && (
            <dl className="mt-4 hidden lg:flex flex-wrap gap-x-6 gap-y-2">
              {countByCategory(findings).map((c) => (
                <div key={c.category} className="flex flex-row-reverse items-baseline gap-1.5">
                  <dt className="text-sm text-secondary">{c.label}</dt>
                  <dd className="text-lg font-semibold">{c.count}</dd>
                </div>
              ))}
            </dl>
          )}
          {onProceed && (
            <button
              type="button"
              onClick={onProceed}
              className="btn btn-primary mt-6 w-full"
            >
              Proceed to debate
            </button>
          )}
        </section>
      )}

      {inspecting ? (
        <Inspector {...props} inspecting={inspecting} />
      ) : (
        <>
          <div className="flex shrink-0 items-baseline justify-between gap-4 px-5 pb-2 pt-5 lg:px-6">
            <h2 className="text-base font-semibold">Activity</h2>
            {findings.length > 0 && (
              <button
                type="button"
                onClick={onAllFindings}
                className="link -my-3 min-h-[44px] text-[15px] text-secondary hover:text-foreground"
              >
                All {findings.length} {findings.length === 1 ? "finding" : "findings"}
              </button>
            )}
          </div>
          <ol
            role="log"
            aria-label="Investigation activity"
            className="px-3 pb-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto"
          >
            {activity.length === 0 && (
              <li className="px-2 py-3 text-[15px] text-secondary lg:px-3">
                Updates appear here as soon as the first specialist starts.
              </li>
            )}
            {[...activity].reverse().map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  disabled={a.agent === "ORACLE"}
                  onClick={() => onInspect({ agent: a.agent, findingId: a.findingId })}
                  className="flex w-full gap-3 rounded-xl px-2 py-3 text-left transition-colors enabled:hover:bg-white/[0.06] lg:px-3"
                >
                  <span
                    aria-hidden
                    className="mt-[7px] h-2 w-2 shrink-0 rounded-full"
                    style={{ background: agentColor(a.agent) }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-semibold">{agentLabel(a.agent)}</span>
                      <span className="shrink-0 text-sm text-secondary">
                        {a.kind === "finding" ? categoryLabel(a.category) : KIND_LABEL[a.kind]}
                        {a.at ? `, ${timeAgo(a.at)}` : ""}
                      </span>
                    </span>
                    <span
                      className={`mt-0.5 block text-[15px] leading-snug ${a.kind === "finding" ? "text-white" : "text-secondary"}`}
                    >
                      {a.text}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </aside>
  );
}

function Inspector({
  inspecting,
  onInspect,
  activity,
  findings,
  executions,
  speaking,
}: Props & { inspecting: Inspecting }) {
  const { agent, findingId } = inspecting;
  const exec = executions.find((e) => e.agentType === agent);
  const status = agentStatus(exec);
  const mine = findings.filter((f) => f.agentExecutionId === exec?.id);
  const latest = [...activity].reverse().find((a) => a.agent === agent && a.kind !== "finding");
  const backRef = useRef<HTMLButtonElement>(null);
  const targetRef = useRef<HTMLDetailsElement>(null);

  // On a phone the details sit below the agents, so bring them up.
  useEffect(() => {
    backRef.current?.focus({ preventScroll: true });
    if (!matchMedia("(min-width: 1024px)").matches) backRef.current?.scrollIntoView({ block: "start" });
  }, [agent]);
  useEffect(() => {
    if (!targetRef.current) return;
    targetRef.current.open = true;
    targetRef.current.scrollIntoView({ block: "nearest" });
  }, [findingId, agent]);

  return (
    <div className="px-5 pb-8 pt-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-6">
      <button
        ref={backRef}
        type="button"
        onClick={() => onInspect(null)}
        className="-ml-1 flex min-h-[44px] items-center gap-2 px-1 text-[15px] text-secondary hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Activity
      </button>
      <div className="mt-3 flex items-center gap-4">
        <LiveOrb
          agent={agent}
          state={orbStateFor(status, speaking === agent)}
          speaking={speaking === agent}
          size={56}
        />
        <div>
          <h2 className="text-lg font-semibold leading-tight">{agentLabel(agent)}</h2>
          <p className="text-sm text-secondary">{AGENT_META[agent]?.blurb}</p>
        </div>
      </div>
      {latest && <p className="mt-4 text-[15px] leading-relaxed text-foreground">{latest.text}</p>}

      <h3 className="mb-1 mt-7 text-sm text-secondary">
        {mine.length > 0 ? `${mine.length} ${mine.length === 1 ? "finding" : "findings"}` : "Findings"}
      </h3>
      {mine.length === 0 && (
        <p className="flex items-center gap-2 py-2 text-[15px] text-secondary">
          {status === "working" && <Loader2 className="h-4 w-4 animate-spin" />}
          {status === "working"
            ? "Nothing published yet."
            : status === "failed"
              ? "This specialist couldn't finish, so it published nothing."
              : "Nothing yet. This specialist hasn't started."}
        </p>
      )}
      {mine.map((f) => (
        <FindingRow
          key={`${f.id}-${f.id === findingId}`}
          finding={f}
          refTo={f.id === findingId ? targetRef : undefined}
        />
      ))}
    </div>
  );
}

export function FindingRow({ finding, refTo }: { finding: Finding; refTo?: React.Ref<HTMLDetailsElement> }) {
  const assumptions = Array.isArray(finding.assumptions)
    ? finding.assumptions.filter((a): a is string => typeof a === "string")
    : [];
  return (
    <details ref={refTo} className="group border-t border-border py-3.5">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span className="flex justify-between gap-4 text-sm text-secondary">
          {categoryLabel(finding.category)}
          {finding.confidence > 0 && <span>{Math.round(finding.confidence * 100)}% confident</span>}
        </span>
        <span className="mt-0.5 block text-base font-medium leading-snug">{displayText(finding.title)}</span>
        <span className="mt-1 block text-sm text-secondary underline decoration-white/30 underline-offset-4 group-open:hidden">
          Read more
        </span>
      </summary>
      <p className="mt-2 text-[15px] leading-relaxed text-foreground">{displayText(finding.description)}</p>
      {finding.reasoning && (
        <>
          <p className="mt-3 text-sm font-semibold">Why</p>
          <p className="text-[15px] leading-relaxed text-foreground">{displayText(finding.reasoning)}</p>
        </>
      )}
      {assumptions.length > 0 && (
        <>
          <p className="mt-3 text-sm font-semibold">Depends on</p>
          <ul className="list-disc pl-5 text-[15px] leading-relaxed text-foreground">
            {assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
