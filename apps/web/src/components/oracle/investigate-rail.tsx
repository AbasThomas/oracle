"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  AGENT_META,
  AGENT_ORDER,
  timeAgo,
  type AgentExecution,
  type Analysis,
  type FeedItem,
  type Finding,
} from "@/lib/oracle";
import { agentState } from "./agent-network";
import { AgentGlyph } from "./agent-glyph";
import { ORACLE_EASE } from "./motion-primitives";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from "lucide-react";

function detectAgentFromLabel(label: string): string | null {
  const upper = label.toUpperCase();
  for (const key of AGENT_ORDER) {
    const needle = key.replace(/_/g, " ");
    if (upper.includes(needle) || upper.includes(key)) return key;
  }
  return null;
}

function formatActiveSummary(executions: AgentExecution[], stage: string | null): string {
  const running = executions
    .filter((e) => e.status === "RUNNING")
    .map((e) => AGENT_META[e.agentType]?.label ?? e.agentType);

  if (running.length === 1) {
    return `${running[0]} is actively investigating your decision.`;
  }
  if (running.length === 2) {
    return `${running[0]} and ${running[1]} are analyzing in parallel.`;
  }
  if (running.length > 2) {
    return `${running.slice(0, 2).join(", ")} +${running.length - 2} more are investigating.`;
  }
  if (stage === "debate" || stage === "DEBATING") {
    return "Specialists are cross-examining each other's assumptions.";
  }
  if (stage === "verdict") {
    return "The Judge is weighing findings and debate to issue a verdict.";
  }
  return "Specialists are coordinating the next stage of investigation.";
}

interface InvestigateRailProps {
  analysis: Analysis;
  analysisActive: boolean;
  stageLabel: string;
  connected: boolean;
  executions: AgentExecution[];
  findings: Finding[];
  findingsByAgent: Record<string, number>;
  feed: FeedItem[];
  selectedAgent: string | null;
  onSelectAgent: (agentType: string | null) => void;
  nextAction: { label: string; onClick: () => void } | null;
  onBrowseFindings: () => void;
}

export function InvestigateRail({
  analysis,
  analysisActive,
  stageLabel,
  connected,
  executions,
  findings,
  findingsByAgent,
  feed,
  selectedAgent,
  onSelectAgent,
  nextAction,
  onBrowseFindings,
}: InvestigateRailProps) {
  const [railTab, setRailTab] = useState<"overview" | "activity">("overview");
  const [expandedFindingId, setExpandedFindingId] = useState<string | null>(null);

  const selectedExec = selectedAgent
    ? executions.find((e) => e.agentType === selectedAgent)
    : undefined;
  const selectedState = selectedAgent ? agentState(selectedExec, analysisActive) : "idle";
  const selectedFindings = selectedAgent
    ? findings.filter(
        (f) => executions.find((e) => e.id === f.agentExecutionId)?.agentType === selectedAgent
      )
    : [];

  const cycleAgent = (dir: -1 | 1) => {
    if (!selectedAgent) return;
    const idx = AGENT_ORDER.indexOf(selectedAgent as (typeof AGENT_ORDER)[number]);
    if (idx === -1) return;
    const nextIdx = (idx + dir + AGENT_ORDER.length) % AGENT_ORDER.length;
    setExpandedFindingId(null);
    onSelectAgent(AGENT_ORDER[nextIdx]);
  };

  const completedCount = executions.filter((e) => e.status === "COMPLETED").length;

  return (
    <aside className="flex h-full min-h-0 flex-col border-t border-white/[0.07] bg-[#070707] lg:border-l lg:border-t-0">
      <AnimatePresence mode="wait">
        {selectedAgent ? (
          <motion.div
            key={`inspector-${selectedAgent}`}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            transition={{ duration: 0.2, ease: ORACLE_EASE }}
            className="flex h-full min-h-0 flex-col"
          >
            {/* Inspector header */}
            <div className="border-b border-white/[0.06] px-6 py-5">
              <div className="mb-4 flex items-center justify-between">
                <button
                  onClick={() => {
                    setExpandedFindingId(null);
                    onSelectAgent(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-[12px] text-white/50 transition hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  All specialists
                </button>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => cycleAgent(-1)}
                    aria-label="Previous specialist"
                    className="rounded-md p-1 text-white/45 transition hover:bg-white/[0.07] hover:text-white"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => cycleAgent(1)}
                    aria-label="Next specialist"
                    className="rounded-md p-1 text-white/45 transition hover:bg-white/[0.07] hover:text-white"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <AgentGlyph
                    agentType={selectedAgent}
                    size={38}
                    active={selectedState === "working"}
                    completed={selectedState === "done"}
                    failed={selectedState === "failed"}
                  />
                  <div>
                    <h2 className="text-[15px] font-medium text-white">
                      {AGENT_META[selectedAgent]?.label ?? selectedAgent}
                    </h2>
                    <p className="text-[12px] text-white/50">
                      {AGENT_META[selectedAgent]?.blurb}
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${
                    selectedState === "working"
                      ? "bg-white/15 text-white"
                      : selectedState === "done"
                        ? "bg-white/[0.07] text-white/75"
                        : "bg-white/[0.04] text-white/45"
                  }`}
                >
                  {selectedState === "working" && (
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                  )}
                  {selectedState === "working"
                    ? "Live"
                    : selectedState === "done"
                      ? "Done"
                      : selectedState === "failed"
                        ? "Failed"
                        : "Queued"}
                </span>
              </div>
            </div>

            {/* Inspector findings list */}
            <div className="flex-1 space-y-3 overflow-y-auto p-6">
              {selectedFindings.length === 0 ? (
                selectedState === "working" ? (
                  <div className="space-y-3">
                    <div className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#101010] p-4">
                      <div className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] overflow-hidden bg-white/10">
                        <div className="animate-oracle-shimmer h-full w-1/2 bg-gradient-to-r from-transparent via-white to-transparent" />
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-white/60">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                        Analyzing &amp; gathering evidence…
                      </div>
                      <div className="mt-3 space-y-2">
                        <div className="h-3 w-3/4 rounded bg-white/[0.06]" />
                        <div className="h-2.5 w-full rounded bg-white/[0.04]" />
                        <div className="h-2.5 w-5/6 rounded bg-white/[0.04]" />
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[13px] text-white/45">
                    {selectedState === "queued"
                      ? "Waiting for orchestrator dispatch…"
                      : "No findings published by this specialist."}
                  </p>
                )
              ) : (
                selectedFindings.map((f, idx) => {
                  const open = expandedFindingId === f.id;
                  const assumptions = Array.isArray(f.assumptions)
                    ? (f.assumptions as string[])
                    : [];
                  const evidence = Array.isArray(f.evidence)
                    ? (f.evidence as { title?: string; url?: string; summary?: string }[])
                    : [];
                  const hasDetails =
                    !!f.reasoning || assumptions.length > 0 || evidence.length > 0;

                  return (
                    <motion.div
                      key={f.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.24,
                        delay: Math.min(idx * 0.04, 0.2),
                        ease: ORACLE_EASE,
                      }}
                      className={`rounded-xl border transition-colors ${
                        open
                          ? "border-white/25 bg-[#131313]"
                          : "border-white/[0.06] bg-[#0E0E0E] hover:border-white/15"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          hasDetails && setExpandedFindingId(open ? null : f.id)
                        }
                        className={`w-full p-4 text-left ${
                          hasDetails ? "cursor-pointer" : "cursor-default"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
                            {f.category}
                          </span>
                          <div className="flex items-center gap-2">
                            {typeof f.confidence === "number" && f.confidence > 0 && (
                              <span className="font-mono text-[10px] text-white/50">
                                {Math.round(f.confidence * 100)}%
                              </span>
                            )}
                            {hasDetails && (
                              <ChevronDown
                                className={`h-3.5 w-3.5 text-white/40 transition-transform duration-200 ${
                                  open ? "rotate-180" : ""
                                }`}
                              />
                            )}
                          </div>
                        </div>
                        <h3 className="mt-1.5 text-[13px] font-medium leading-snug text-white">
                          {f.title}
                        </h3>
                        <p className="mt-1.5 text-[12px] leading-relaxed text-white/60">
                          {f.description}
                        </p>
                      </button>

                      <AnimatePresence initial={false}>
                        {open && hasDetails && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.22, ease: ORACLE_EASE }}
                            className="overflow-hidden border-t border-white/[0.06]"
                          >
                            <div className="space-y-3 p-4 text-[12px]">
                              {f.reasoning && (
                                <div>
                                  <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.16em] text-white/40">
                                    Reasoning
                                  </div>
                                  <p className="leading-relaxed text-white/75">{f.reasoning}</p>
                                </div>
                              )}
                              {assumptions.length > 0 && (
                                <div>
                                  <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.16em] text-white/40">
                                    Assumptions
                                  </div>
                                  <ul className="space-y-1 text-white/65">
                                    {assumptions.map((a, i) => (
                                      <li key={i} className="flex gap-2">
                                        <span className="text-white/30">·</span>
                                        <span>{a}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {evidence.length > 0 && (
                                <div>
                                  <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.16em] text-white/40">
                                    Evidence
                                  </div>
                                  <ul className="space-y-1.5">
                                    {evidence.map((ev, i) => (
                                      <li key={i} className="text-white/70">
                                        {ev.url ? (
                                          <a
                                            href={ev.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1 text-white underline decoration-white/30 underline-offset-2 hover:decoration-white"
                                          >
                                            <span>{ev.title || ev.url}</span>
                                            <ExternalLink className="h-3 w-3" />
                                          </a>
                                        ) : (
                                          <span>{ev.title || ev.summary}</span>
                                        )}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  );
                })
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="rail-overview"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: ORACLE_EASE }}
            className="flex h-full min-h-0 flex-col"
          >
            {/* Dynamic Stage & Progress Header */}
            <div className="border-b border-white/[0.06] px-6 py-5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/50">
                  {analysisActive ? `Stage · ${stageLabel}` : analysis.status}
                </span>
                <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-white/50">
                  <span className="relative flex h-1.5 w-1.5">
                    {analysisActive && connected && (
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                    )}
                    <span
                      className={`relative inline-flex h-1.5 w-1.5 rounded-full ${
                        connected ? "bg-white" : "bg-white/25"
                      }`}
                    />
                  </span>
                  {connected ? "Live" : "Synced"}
                </span>
              </div>

              {/* Compact progress readout */}
              <div className="mt-3 flex items-center gap-3">
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                  <motion.div
                    className="h-full rounded-full bg-white"
                    animate={{ width: `${analysis.progress}%` }}
                    transition={{ duration: 0.6, ease: ORACLE_EASE }}
                  />
                </div>
                <span className="font-mono text-[10px] text-white/55">
                  {analysis.progress}%
                </span>
              </div>

              <p className="mt-3 text-[13px] leading-relaxed text-white/80">
                {analysisActive
                  ? formatActiveSummary(executions, analysis.currentStage)
                  : "Investigation complete. Review findings, debate, or read the Judge's verdict."}
              </p>

              {nextAction && (
                <button
                  onClick={nextAction.onClick}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-[12px] font-medium text-black transition hover:opacity-90"
                >
                  <span>{nextAction.label}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Rail Switcher */}
            <div className="flex gap-6 border-b border-white/[0.06] px-6">
              {(["overview", "activity"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setRailTab(t)}
                  className={`border-b-2 py-3 text-[12px] font-medium capitalize transition-colors ${
                    railTab === t
                      ? "border-white text-white"
                      : "border-transparent text-white/45 hover:text-white"
                  }`}
                >
                  {t === "overview"
                    ? `Specialists (${completedCount}/${AGENT_ORDER.length})`
                    : `Activity (${feed.length})`}
                </button>
              ))}
            </div>

            {/* Rail Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {railTab === "overview" ? (
                <div className="space-y-1.5">
                  {AGENT_ORDER.map((agentType) => {
                    const exec = executions.find((e) => e.agentType === agentType);
                    const st = agentState(exec, analysisActive);
                    const count = findingsByAgent[agentType] ?? 0;
                    const meta = AGENT_META[agentType];
                    const isWorking = st === "working";

                    return (
                      <button
                        key={agentType}
                        onClick={() => onSelectAgent(agentType)}
                        className={`group relative flex w-full items-center justify-between overflow-hidden rounded-xl px-3 py-2.5 text-left transition-all ${
                          isWorking
                            ? "bg-white/[0.05] ring-1 ring-white/15 hover:bg-white/[0.08]"
                            : "hover:bg-[#121212]"
                        }`}
                      >
                        {isWorking && (
                          <span className="absolute inset-y-2 left-0 w-[2px] rounded-full bg-white" />
                        )}
                        <div className="flex items-center gap-3">
                          <AgentGlyph
                            agentType={agentType}
                            size={26}
                            active={isWorking}
                            completed={st === "done"}
                            failed={st === "failed"}
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-[13px] font-medium text-white">
                                {meta?.label ?? agentType}
                              </span>
                              {isWorking && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-white/90">
                                  <span className="h-1 w-1 animate-pulse rounded-full bg-white" />
                                  Live
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-white/45">{meta?.blurb}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {count > 0 ? (
                            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white/[0.1] px-1.5 font-mono text-[10px] text-white">
                              {count}
                            </span>
                          ) : st === "done" ? (
                            <Check className="h-3.5 w-3.5 text-white/40" />
                          ) : (
                            <span className="font-mono text-[10px] text-white/35">
                              {st === "working" ? "…" : st}
                            </span>
                          )}
                          <ChevronRight className="h-3.5 w-3.5 text-white/0 transition-colors group-hover:text-white/45" />
                        </div>
                      </button>
                    );
                  })}

                  {findings.length > 0 && (
                    <button
                      onClick={onBrowseFindings}
                      className="mt-4 flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-[#111111] px-4 py-3 text-[12px] text-white/85 transition hover:border-white/20 hover:bg-[#171717] hover:text-white"
                    >
                      <span>Browse all {findings.length} findings</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {feed.length === 0 && (
                    <li className="px-2 py-4 text-[12px] text-white/45">
                      Waiting for investigation events…
                    </li>
                  )}
                  {[...feed]
                    .reverse()
                    .slice(0, 40)
                    .map((f, i) => {
                      const matchedAgent = detectAgentFromLabel(f.label);
                      return (
                        <motion.li
                          key={`${f.at}-${i}`}
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.2, ease: ORACLE_EASE }}
                        >
                          <button
                            type="button"
                            disabled={!matchedAgent}
                            onClick={() => matchedAgent && onSelectAgent(matchedAgent)}
                            className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-[12px] transition-colors ${
                              matchedAgent
                                ? "cursor-pointer hover:bg-white/[0.05]"
                                : "cursor-default"
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {matchedAgent ? (
                                <AgentGlyph agentType={matchedAgent} size={18} completed />
                              ) : (
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white/30" />
                              )}
                              <span className="truncate leading-snug text-white/80">
                                {f.label}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] text-white/35">
                              {timeAgo(f.at)}
                            </span>
                          </button>
                        </motion.li>
                      );
                    })}
                </ul>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
