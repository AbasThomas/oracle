"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  AGENT_META,
  AGENT_ORDER,
  STAGE_LABELS,
  timeAgo,
  type AgentExecution,
  type Analysis,
  type FeedItem,
  type Finding,
} from "@/lib/oracle";
import { agentColor, agentColorAlpha } from "@/lib/agent-colors";
import { agentState } from "./agent-network";
import { AgentGlyph } from "./agent-glyph";
import { ORACLE_EASE } from "./motion-primitives";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from "lucide-react";

// ─── helpers ──────────────────────────────────────────────────────────────────

function detectAgentFromLabel(label: string): string | null {
  const upper = label.toUpperCase();
  for (const key of AGENT_ORDER) {
    if (upper.includes(key.replace(/_/g, " ")) || upper.includes(key)) return key;
  }
  return null;
}

function stageDescription(executions: AgentExecution[], stage: string | null): string {
  const running = executions.filter((e) => e.status === "RUNNING").map((e) => AGENT_META[e.agentType]?.label ?? e.agentType);
  if (running.length === 1) return `${running[0]} is investigating.`;
  if (running.length === 2) return `${running[0]} and ${running[1]} are analyzing.`;
  if (running.length > 2)   return `${running.length} specialists are investigating.`;
  if (stage === "debate" || stage === "DEBATING") return "Cross-examining assumptions.";
  if (stage === "verdict") return "The Judge is deliberating.";
  return "Coordinating next stage.";
}

// ─── props ────────────────────────────────────────────────────────────────────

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

// ─── Finding card ─────────────────────────────────────────────────────────────

function FindingCard({
  finding,
  agentType,
  index,
}: {
  finding: Finding;
  agentType: string;
  index: number;
}) {
  const [open, setOpen] = useState(false);
  const color = agentColor(agentType);
  const assumptions = Array.isArray(finding.assumptions) ? (finding.assumptions as string[]) : [];
  const evidence = Array.isArray(finding.evidence)
    ? (finding.evidence as { title?: string; url?: string; summary?: string }[])
    : [];
  const hasDetail = !!finding.reasoning || assumptions.length > 0 || evidence.length > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: Math.min(index * 0.05, 0.2), ease: ORACLE_EASE }}
      className="overflow-hidden rounded-xl border transition-all duration-200"
      style={{
        borderColor: open ? agentColorAlpha(agentType, 0.3) : "rgba(255,255,255,0.07)",
        background: open ? agentColorAlpha(agentType, 0.04) : "#0E0E0E",
      }}
    >
      <button
        type="button"
        onClick={() => hasDetail && setOpen((v) => !v)}
        className={`w-full p-4 text-left ${hasDetail ? "cursor-pointer" : "cursor-default"}`}
      >
        <div className="flex items-start gap-2.5">
          {/* Color bar */}
          <span
            className="mt-1 h-full min-h-[3rem] w-[2px] shrink-0 rounded-full"
            style={{ background: agentColorAlpha(agentType, open ? 0.9 : 0.35) }}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-mono text-[9.5px] uppercase tracking-[0.12em]"
                style={{ color: agentColorAlpha(agentType, 0.65) }}
              >
                {finding.category}
              </span>
              <div className="flex items-center gap-1.5">
                {typeof finding.confidence === "number" && finding.confidence > 0 && (
                  <span className="font-mono text-[9.5px]" style={{ color: agentColorAlpha(agentType, 0.5) }}>
                    {Math.round(finding.confidence * 100)}%
                  </span>
                )}
                {hasDetail && (
                  <ChevronDown
                    className="h-3 w-3 text-white/30 transition-transform duration-200"
                    style={{ transform: open ? "rotate(180deg)" : "rotate(0deg)" }}
                  />
                )}
              </div>
            </div>
            <h3 className="mt-1 text-[13px] font-medium leading-snug text-white/90">
              {finding.title}
            </h3>
            <p className="mt-1 text-[12px] leading-relaxed text-white/55">
              {finding.description}
            </p>
          </div>
        </div>
      </button>

      <AnimatePresence initial={false}>
        {open && hasDetail && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: ORACLE_EASE }}
            className="overflow-hidden"
          >
            <div
              className="space-y-3 border-t p-4 text-[12px]"
              style={{ borderColor: agentColorAlpha(agentType, 0.12) }}
            >
              {finding.reasoning && (
                <div>
                  <p className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] text-white/30">Reasoning</p>
                  <p className="leading-relaxed text-white/65">{finding.reasoning}</p>
                </div>
              )}
              {assumptions.length > 0 && (
                <div>
                  <p className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] text-white/30">Assumptions</p>
                  <ul className="space-y-1 text-white/55">
                    {assumptions.map((a, i) => (
                      <li key={i} className="flex gap-2"><span className="text-white/20">·</span><span>{a}</span></li>
                    ))}
                  </ul>
                </div>
              )}
              {evidence.length > 0 && (
                <div>
                  <p className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] text-white/30">Evidence</p>
                  <ul className="space-y-1.5">
                    {evidence.map((ev, i) => (
                      <li key={i}>
                        {ev.url ? (
                          <a href={ev.url} target="_blank" rel="noreferrer"
                            className="inline-flex items-center gap-1 text-white/70 underline underline-offset-2 decoration-white/25 hover:decoration-white/60">
                            {ev.title || ev.url}<ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-white/60">{ev.title || ev.summary}</span>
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
}

// ─── Agent dock ───────────────────────────────────────────────────────────────

function AgentDock({
  executions,
  analysisActive,
  findingsByAgent,
  selectedAgent,
  onSelect,
}: {
  executions: AgentExecution[];
  analysisActive: boolean;
  findingsByAgent: Record<string, number>;
  selectedAgent: string | null;
  onSelect: (a: string) => void;
}) {
  return (
    <div className="shrink-0 border-t border-white/[0.06] bg-[#060606] px-4 py-3">
      <div className="flex items-center justify-around">
        {AGENT_ORDER.map((agentType) => {
          const exec  = executions.find((e) => e.agentType === agentType);
          const st    = agentState(exec, analysisActive);
          const color = agentColor(agentType);
          const count = findingsByAgent[agentType] ?? 0;
          const isSelected = selectedAgent === agentType;

          return (
            <button
              key={agentType}
              type="button"
              title={AGENT_META[agentType]?.label ?? agentType}
              onClick={() => onSelect(agentType)}
              className="flex flex-col items-center gap-1 px-1 transition-opacity"
              style={{ opacity: selectedAgent && !isSelected ? 0.3 : 1 }}
            >
              <div className="relative">
                <AgentGlyph
                  agentType={agentType}
                  size={20}
                  active={st === "working"}
                  completed={st === "done"}
                  failed={st === "failed"}
                />
                {/* State dot */}
                <span
                  className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-[#060606]"
                  style={{
                    background:
                      st === "working" ? color :
                      st === "done"    ? agentColorAlpha(agentType, 0.6) :
                      st === "failed"  ? "rgba(255,100,100,0.6)" :
                                         "rgba(255,255,255,0.1)",
                  }}
                >
                  {st === "working" && (
                    <motion.span
                      className="absolute inset-0 rounded-full"
                      animate={{ scale: [1, 1.8, 1], opacity: [0.8, 0, 0.8] }}
                      transition={{ duration: 1.2, repeat: Infinity }}
                      style={{ background: color }}
                    />
                  )}
                </span>
              </div>
              {count > 0 && (
                <span
                  className="font-mono text-[9px] tabular-nums"
                  style={{ color: agentColorAlpha(agentType, isSelected ? 0.8 : 0.4) }}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Main rail ────────────────────────────────────────────────────────────────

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
  const [feedExpanded, setFeedExpanded] = useState(false);
  const [expandedFindingId, setExpandedFindingId] = useState<string | null>(null);

  const selectedExec = selectedAgent ? executions.find((e) => e.agentType === selectedAgent) : undefined;
  const selectedState = selectedAgent ? agentState(selectedExec, analysisActive) : "idle";
  const selectedColor = selectedAgent ? agentColor(selectedAgent) : "#FFFFFF";
  const selectedFindings = selectedAgent
    ? findings.filter((f) => executions.find((e) => e.id === f.agentExecutionId)?.agentType === selectedAgent)
    : [];

  const cycleAgent = (dir: -1 | 1) => {
    if (!selectedAgent) return;
    const idx = AGENT_ORDER.indexOf(selectedAgent as (typeof AGENT_ORDER)[number]);
    if (idx === -1) return;
    setExpandedFindingId(null);
    onSelectAgent(AGENT_ORDER[(idx + dir + AGENT_ORDER.length) % AGENT_ORDER.length]);
  };

  const completedCount = executions.filter((e) => e.status === "COMPLETED").length;
  const recentFeed = [...feed].reverse().slice(0, feedExpanded ? 40 : 6);

  return (
    <aside className="flex h-full min-h-0 flex-col border-t border-white/[0.07] bg-[#060606] lg:border-l lg:border-t-0">
      <AnimatePresence mode="wait">

        {/* ── AGENT INSPECTOR ───────────────────────────────────────────── */}
        {selectedAgent ? (
          <motion.div
            key={`inspector-${selectedAgent}`}
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 14 }}
            transition={{ duration: 0.22, ease: ORACLE_EASE }}
            className="flex h-full min-h-0 flex-col"
          >
            {/* Inspector header */}
            <div className="border-b border-white/[0.06] px-5 py-4">
              {/* Nav */}
              <div className="mb-4 flex items-center justify-between">
                <button
                  onClick={() => { setExpandedFindingId(null); onSelectAgent(null); }}
                  className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/30 transition-colors hover:text-white/65"
                >
                  <ArrowLeft className="h-3 w-3" /> All agents
                </button>
                <div className="flex items-center gap-0.5">
                  <button onClick={() => cycleAgent(-1)} className="rounded p-1 text-white/30 hover:bg-white/[0.05] hover:text-white/70"><ChevronLeft className="h-3.5 w-3.5" /></button>
                  <button onClick={() => cycleAgent(1)}  className="rounded p-1 text-white/30 hover:bg-white/[0.05] hover:text-white/70"><ChevronRight className="h-3.5 w-3.5" /></button>
                </div>
              </div>

              {/* Identity */}
              <div className="flex items-center gap-3">
                <motion.div key={selectedAgent} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.25, ease: ORACLE_EASE }}>
                  <AgentGlyph agentType={selectedAgent} size={36} active={selectedState === "working"} completed={selectedState === "done"} failed={selectedState === "failed"} />
                </motion.div>
                <div className="min-w-0 flex-1">
                  <motion.h2 key={selectedAgent} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2, delay: 0.06 }}
                    className="text-[14px] font-semibold leading-tight" style={{ color: selectedColor }}>
                    {AGENT_META[selectedAgent]?.label ?? selectedAgent}
                  </motion.h2>
                  <p className="mt-0.5 text-[11.5px] text-white/40">{AGENT_META[selectedAgent]?.blurb}</p>
                </div>
                {/* Status badge */}
                <span
                  className="shrink-0 rounded-full px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.1em]"
                  style={{
                    background: selectedState === "working" ? agentColorAlpha(selectedAgent, 0.15) : "rgba(255,255,255,0.05)",
                    color: selectedState === "working" ? selectedColor : selectedState === "done" ? agentColorAlpha(selectedAgent, 0.6) : "rgba(255,255,255,0.3)",
                  }}
                >
                  {selectedState === "working" && (
                    <motion.span className="mr-1 inline-block h-1.5 w-1.5 rounded-full" animate={{ opacity: [1, 0.2, 1] }} transition={{ duration: 0.9, repeat: Infinity }} style={{ background: selectedColor }} />
                  )}
                  {selectedState}
                </span>
              </div>

              {/* Findings count */}
              {selectedFindings.length > 0 && (
                <div className="mt-3 flex items-center gap-2 rounded-lg px-3 py-2" style={{ background: agentColorAlpha(selectedAgent, 0.07) }}>
                  <span className="font-mono text-[18px] font-light tabular-nums" style={{ color: selectedColor }}>{selectedFindings.length}</span>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/35">
                    {selectedFindings.length === 1 ? "finding" : "findings"}
                  </span>
                </div>
              )}
            </div>

            {/* Findings */}
            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {selectedFindings.length === 0 ? (
                selectedState === "working" ? (
                  <div className="relative overflow-hidden rounded-xl border p-4"
                    style={{ borderColor: agentColorAlpha(selectedAgent, 0.18), background: agentColorAlpha(selectedAgent, 0.04) }}>
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-px overflow-hidden" style={{ background: agentColorAlpha(selectedAgent, 0.15) }}>
                      <div className="animate-oracle-shimmer h-full w-1/2" style={{ background: `linear-gradient(to right, transparent, ${selectedColor}, transparent)` }} />
                    </div>
                    <div className="flex items-center gap-2">
                      <motion.span className="h-1.5 w-1.5 rounded-full" animate={{ opacity: [1, 0.2, 1] }} transition={{ duration: 0.9, repeat: Infinity }} style={{ background: selectedColor }} />
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.12em]" style={{ color: agentColorAlpha(selectedAgent, 0.6) }}>Investigating…</span>
                    </div>
                    <div className="mt-3 space-y-2">
                      {[0.75, 1, 0.85].map((w, i) => (
                        <motion.div key={i} className="h-2.5 rounded" style={{ width: `${w * 100}%`, background: agentColorAlpha(selectedAgent, 0.08) }}
                          animate={{ opacity: [0.5, 1, 0.5] }} transition={{ duration: 1.6, delay: i * 0.2, repeat: Infinity }} />
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-[12px] text-white/30">
                    {selectedState === "queued" ? "Waiting for dispatch…" : "No findings published."}
                  </p>
                )
              ) : (
                selectedFindings.map((f, i) => (
                  <FindingCard key={f.id} finding={f} agentType={selectedAgent} index={i} />
                ))
              )}
            </div>

            {/* Agent dock still visible in inspector */}
            <AgentDock
              executions={executions}
              analysisActive={analysisActive}
              findingsByAgent={findingsByAgent}
              selectedAgent={selectedAgent}
              onSelect={(a) => onSelectAgent(a === selectedAgent ? null : a)}
            />
          </motion.div>

        ) : (

          /* ── DEFAULT VIEW ─────────────────────────────────────────────── */
          <motion.div
            key="default"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: ORACLE_EASE }}
            className="flex h-full min-h-0 flex-col"
          >
            {/* Stage header */}
            <div className="border-b border-white/[0.06] px-5 py-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-1.5 w-1.5">
                    {analysisActive && connected && (
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-70" />
                    )}
                    <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${connected ? "bg-white" : "bg-white/20"}`} />
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
                    {analysisActive ? stageLabel : "Complete"}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-white/25">
                  {completedCount}/{AGENT_ORDER.length}
                </span>
              </div>

              {/* Progress — labeled clearly */}
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/25">Agents completed</span>
                  <span className="font-mono text-[9px] text-white/35">{completedCount} of {AGENT_ORDER.length}</span>
                </div>
                <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <motion.div
                    className="h-full rounded-full bg-white"
                    animate={{ width: `${(completedCount / AGENT_ORDER.length) * 100}%` }}
                    transition={{ duration: 0.6, ease: ORACLE_EASE }}
                  />
                </div>
              </div>

              {/* Summary */}
              <AnimatePresence mode="wait">
                <motion.p
                  key={stageLabel}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.2 }}
                  className="mt-3 text-[12.5px] leading-relaxed text-white/60"
                >
                  {analysisActive ? stageDescription(executions, analysis.currentStage) : "Investigation complete."}
                </motion.p>
              </AnimatePresence>

              {/* Next action */}
              {nextAction && (
                <button
                  onClick={nextAction.onClick}
                  className="mt-3.5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-[12px] font-medium text-black transition hover:opacity-90"
                >
                  {nextAction.label}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Live feed */}
            <div className="flex-1 overflow-y-auto px-2 py-2">
              {feed.length === 0 ? (
                <p className="px-3 py-4 text-[11.5px] text-white/25">Waiting for events…</p>
              ) : (
                <>
                  <div className="mb-1 flex items-center justify-between px-3">
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/25">Live activity</span>
                    {feed.length > 6 && (
                      <button onClick={() => setFeedExpanded((v) => !v)}
                        className="font-mono text-[9px] text-white/25 hover:text-white/55">
                        {feedExpanded ? "Less" : `+${feed.length - 6} more`}
                      </button>
                    )}
                  </div>
                  <ul className="space-y-0.5">
                    {recentFeed.map((f, i) => {
                      const agent = detectAgentFromLabel(f.label);
                      const isNew = i === 0;
                      return (
                        <motion.li
                          key={`${f.at}-${i}`}
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.2, ease: ORACLE_EASE }}
                        >
                          <button
                            type="button"
                            disabled={!agent}
                            onClick={() => agent && onSelectAgent(agent)}
                            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors ${agent ? "cursor-pointer hover:bg-white/[0.04]" : "cursor-default"}`}
                          >
                            <div className="mt-0.5 h-4 w-4 shrink-0">
                              {agent ? (
                                <AgentGlyph agentType={agent} size={14} completed={!isNew} active={isNew} />
                              ) : (
                                <span className="mt-1 block h-1.5 w-1.5 rounded-full bg-white/20" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[11.5px] leading-snug text-white/65">{f.label}</p>
                              {agent && (
                                <p className="font-mono text-[9px] uppercase tracking-[0.09em]" style={{ color: agentColorAlpha(agent, 0.5) }}>
                                  {AGENT_META[agent]?.label ?? agent}
                                </p>
                              )}
                            </div>
                            <span className="shrink-0 font-mono text-[9.5px] text-white/22">{timeAgo(f.at)}</span>
                          </button>
                        </motion.li>
                      );
                    })}
                  </ul>

                  {/* Browse all findings */}
                  {findings.length > 0 && !feedExpanded && (
                    <button
                      onClick={onBrowseFindings}
                      className="mx-3 mt-3 flex w-[calc(100%-1.5rem)] items-center justify-between rounded-xl border border-white/[0.07] bg-[#0E0E0E] px-4 py-2.5 transition-colors hover:border-white/14 hover:bg-[#131313]"
                    >
                      <span className="text-[12px] text-white/60">All {findings.length} findings</span>
                      <ArrowRight className="h-3.5 w-3.5 text-white/30" />
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Agent dock */}
            <AgentDock
              executions={executions}
              analysisActive={analysisActive}
              findingsByAgent={findingsByAgent}
              selectedAgent={selectedAgent}
              onSelect={onSelectAgent}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
