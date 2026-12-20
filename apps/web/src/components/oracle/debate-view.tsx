"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { motion, AnimatePresence } from "motion/react";
import { api } from "@/lib/api";
import {
  AGENT_META,
  AGENT_ORDER,
  type AgentExecution,
  type ChatResponse,
  type DebateMessage,
  type Finding,
} from "@/lib/oracle";
import { AgentGlyph } from "./agent-glyph";
import { DebateArenaRing } from "./debate-arena-ring";
import { ORACLE_EASE } from "./motion-primitives";
import { agentColor, agentColorAlpha } from "@/lib/agent-colors";
import {
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";

const ROLE_STANCE: Record<string, string> = {
  STRATEGIST: "Defending",
  SKEPTIC: "Challenging",
  RESEARCHER: "Supporting",
  RED_TEAM: "Attacking",
  ADVOCATE: "Defending",
  SIMULATOR: "Modeling",
  JUDGE: "Observing",
};

const ROUND_META: { round: number; title: string; desc: string }[] = [
  { round: 1, title: "Opening",   desc: "Initial positions from investigation findings" },
  { round: 2, title: "Challenge", desc: "Direct cross-examination & counter-evidence" },
  { round: 3, title: "Rebuttal",  desc: "Defenses, revisions & position shifts" },
  { round: 4, title: "Final",     desc: "Final positions, uncertainty & conditions" },
];

type ParticipationMode = "challenge" | "what_if" | "council";

interface Intervention {
  id: string;
  mode: ParticipationMode;
  prompt: string;
  targetAgent?: string;
  answer: string;
  suggestions: string[];
}

export interface DebateViewProps {
  analysisId: string;
  decisionTitle: string;
  messages: DebateMessage[];
  findings?: Finding[];
  executions?: AgentExecution[];
  analysisActive?: boolean;
  debateActive?: boolean;
  verdictReady?: boolean;
  onRevealVerdict?: () => void;
}

function agentLabel(name: string | null | undefined) {
  if (!name) return "Council";
  return AGENT_META[name.toUpperCase()]?.label ?? name;
}

// ─── Transcript row ───────────────────────────────────────────────────────────

function TranscriptRow({
  m,
  isCurrent,
  onClick,
}: {
  m: DebateMessage;
  isCurrent: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex w-full items-start gap-3 border-b border-white/[0.05] py-3 text-left transition-colors last:border-0 ${
        isCurrent ? "text-white" : "text-white/45 hover:text-white/80"
      }`}
    >
      {/* Round + type tag */}
      <div className="mt-0.5 flex w-14 shrink-0 flex-col items-start gap-0.5">
        <span className={`font-mono text-[10px] tabular-nums ${isCurrent ? "text-white/60" : "text-white/25"}`}>
          R{String(m.round).padStart(2, "0")}
        </span>
        <span className={`font-mono text-[9px] uppercase tracking-[0.1em] ${isCurrent ? "text-white/40" : "text-white/20"}`}>
          {m.messageType.slice(0, 4)}
        </span>
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <AgentGlyph agentType={m.authorAgent.toUpperCase()} size={22} completed={!isCurrent} active={isCurrent} />
          <span className="text-[12px] font-medium leading-tight" style={{ color: isCurrent ? agentColor(m.authorAgent.toUpperCase()) : undefined }}>
            {agentLabel(m.authorAgent)}
          </span>
          {m.targetAgent && (
            <span className="text-[11px] text-white/30">
              → {agentLabel(m.targetAgent)}
            </span>
          )}
        </div>
        <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-white/50">
          {m.content}
        </p>
      </div>

      {/* Resolution dot */}
      <span
        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
          m.resolutionStatus.toUpperCase() === "RESOLVED"
            ? "bg-white/50"
            : "bg-white/[0.12]"
        }`}
        title={m.resolutionStatus.toLowerCase()}
      />
    </button>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function DebateView({
  analysisId,
  decisionTitle,
  messages,
  findings = [],
  analysisActive = false,
  debateActive = false,
  verdictReady = false,
  onRevealVerdict,
}: DebateViewProps) {
  const [introDone, setIntroDone]   = useState(false);
  const [mobilePanel, setMobilePanel] = useState<"council" | "stage" | "brief">("stage");
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying]       = useState(false);
  const [filterAgent, setFilterAgent] = useState<string | null>(null);
  const [expandedEvidenceId, setExpandedEvidenceId] = useState<string | null>(null);
  const [mode, setMode]             = useState<ParticipationMode>("challenge");
  const [input, setInput]           = useState("");
  const [interventions, setInterventions] = useState<Intervention[]>([]);

  // Brief atmospheric intro
  useEffect(() => {
    const t = setTimeout(() => setIntroDone(true), 820);
    return () => clearTimeout(t);
  }, []);

  // Keep pointer at latest when live
  useEffect(() => {
    if (messages.length === 0) return;
    if (debateActive) setActiveIndex(messages.length - 1);
    else if (activeIndex >= messages.length) setActiveIndex(messages.length - 1);
  }, [messages.length, debateActive]); // eslint-disable-line react-hooks/exhaustive-deps

  // Playback stepper
  useEffect(() => {
    if (!playing || messages.length === 0) return;
    const t = setInterval(() => {
      setActiveIndex((prev) => {
        if (prev >= messages.length - 1) { setPlaying(false); return prev; }
        return prev + 1;
      });
    }, 3400);
    return () => clearInterval(t);
  }, [playing, messages.length]);

  const findingsById = useMemo(() => new Map(findings.map((f) => [f.id, f])), [findings]);

  const visibleMessages = useMemo(
    () =>
      filterAgent
        ? messages.filter(
            (m) =>
              m.authorAgent.toUpperCase() === filterAgent ||
              m.targetAgent?.toUpperCase() === filterAgent
          )
        : messages,
    [messages, filterAgent]
  );

  const currentMessage = visibleMessages[Math.min(activeIndex, Math.max(0, visibleMessages.length - 1))] ?? null;

  const participatingAgents = useMemo(() => {
    const s = new Set<string>();
    for (const m of messages) {
      s.add(m.authorAgent.toUpperCase());
      if (m.targetAgent) s.add(m.targetAgent.toUpperCase());
    }
    return AGENT_ORDER.filter((a) => s.has(a) || a === "JUDGE");
  }, [messages]);

  const contributionsByAgent = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of messages) { const k = m.authorAgent.toUpperCase(); map[k] = (map[k] ?? 0) + 1; }
    return map;
  }, [messages]);

  const maxRound       = useMemo(() => Math.max(1, ...messages.map((m) => m.round), 4), [messages]);
  const currentRound   = currentMessage?.round ?? 1;

  const unresolvedChallenges = useMemo(
    () => messages.filter((m) => m.messageType.toUpperCase() === "CHALLENGE" && m.resolutionStatus.toUpperCase() === "UNRESOLVED"),
    [messages]
  );
  const resolvedCount  = useMemo(() => messages.filter((m) => m.resolutionStatus.toUpperCase() === "RESOLVED").length, [messages]);

  const keyDiscoveries = useMemo(
    () => [...findings].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0)).slice(0, 4),
    [findings]
  );
  const riskFindings   = useMemo(
    () => findings.filter((f) => /risk|threat|failure|weakness|skeptic|warning/i.test(f.category)),
    [findings]
  );
  const avgConfidence  = useMemo(() => {
    const scored = findings.filter((f) => typeof f.confidence === "number" && f.confidence > 0);
    if (!scored.length) return null;
    return Math.round(scored.reduce((acc, f) => acc + f.confidence, 0) / scored.length * 100);
  }, [findings]);

  const currentEvidence = useMemo(
    () => (currentMessage?.referencedFindings ?? []).map((id) => findingsById.get(id)).filter((f): f is Finding => !!f),
    [currentMessage, findingsById]
  );
  const relatedResponses = useMemo(() => {
    if (!currentMessage) return [];
    const author = currentMessage.authorAgent.toUpperCase();
    return messages.filter((m) => m.id !== currentMessage.id && m.round >= currentMessage.round && m.targetAgent?.toUpperCase() === author);
  }, [messages, currentMessage]);

  const askMutation = useMutation({
    mutationFn: async (payload: { prompt: string; mode: ParticipationMode }) => {
      const targetAgent = payload.mode === "challenge" && currentMessage ? currentMessage.authorAgent.toUpperCase() : undefined;
      const prefix =
        payload.mode === "challenge" && currentMessage
          ? `[Challenge to ${agentLabel(currentMessage.authorAgent)} regarding: "${currentMessage.content.slice(0, 140)}…"] `
          : payload.mode === "what_if"
            ? "[New assumption / What-if constraint for the council] "
            : "[Question to the entire council] ";
      const res = await api.post<ChatResponse>(`/analyses/${analysisId}/chat`, {
        message: `${prefix}${payload.prompt}`,
        context: { view: "debate", agentType: targetAgent },
      });
      return { res, targetAgent };
    },
    onSuccess: ({ res, targetAgent }, vars) => {
      setInterventions((prev) => [
        ...prev,
        { id: `${Date.now()}`, mode: vars.mode, prompt: vars.prompt, targetAgent, answer: res.answer, suggestions: res.suggestions ?? [] },
      ]);
    },
  });

  const submitIntervention = (text?: string) => {
    const q = (text ?? input).trim();
    if (!q || askMutation.isPending) return;
    setInput("");
    askMutation.mutate({ prompt: q, mode });
  };

  const atFinal           = messages.length > 0 && activeIndex >= visibleMessages.length - 1 && !debateActive;
  const councilConcluded  = !debateActive && (verdictReady || atFinal);

  // ─── Intro screen ─────────────────────────────────────────────────────────
  if (!introDone || messages.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-black px-6 text-center">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: ORACLE_EASE }}
          className="flex flex-col items-center"
        >
          <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-[#0A0A0A]">
            <motion.span
              aria-hidden
              className="absolute -inset-2.5 rounded-full border border-white/[0.08]"
              animate={{ scale: [1, 1.12, 1], opacity: [0.4, 0, 0.4] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="ORACLE"
              className="h-12 w-12 rounded-2xl object-contain"
              draggable={false}
            />
          </div>
          <p className="mt-7 font-mono text-[10px] uppercase tracking-[0.24em] text-white/35">
            Council Session
          </p>
          <p className="mt-3 max-w-sm font-serif text-[22px] font-normal leading-snug text-white">
            {messages.length > 0
              ? "Preparing council arguments."
              : analysisActive
                ? "Assembling opening positions…"
                : "No debate recorded."}
          </p>
          {messages.length > 0 && (
            <button
              onClick={() => setIntroDone(true)}
              className="mt-6 font-mono text-[10px] uppercase tracking-[0.16em] text-white/30 transition-colors hover:text-white/70"
            >
              Enter →
            </button>
          )}
        </motion.div>
      </div>
    );
  }

  // ─── Main layout ──────────────────────────────────────────────────────────
  return (
    <div className="flex h-full min-h-0 flex-col bg-black text-white">

      {/* ── Top control bar ──────────────────────────────────────────────── */}
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-white/[0.06] px-5 py-2.5 sm:px-7">
        {/* Status */}
        <div className="flex min-w-0 items-center gap-3">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${debateActive ? "animate-pulse bg-white" : "bg-white/30"}`} />
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/60">
            {debateActive ? "Live" : "Archive"}
          </span>
          <span className="hidden h-3 w-px bg-white/[0.1] sm:block" />
          <span className="hidden truncate font-mono text-[11px] text-white/30 sm:block">
            {participatingAgents.length} agents · Round {String(currentRound).padStart(2, "0")} / {String(maxRound).padStart(2, "0")}
          </span>
        </div>

        {/* Playback controls */}
        <div className="flex shrink-0 items-center gap-0.5">
          <ControlBtn onClick={() => { setActiveIndex(0); setPlaying(true); }} title="Replay">
            <RotateCcw className="h-3.5 w-3.5" />
          </ControlBtn>
          <ControlBtn onClick={() => setPlaying((p) => !p)}>
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span className="hidden text-[11px] sm:inline">{playing ? "Pause" : "Play"}</span>
          </ControlBtn>
          <span className="mx-1.5 h-3 w-px bg-white/[0.1]" />
          <ControlBtn onClick={() => { setPlaying(false); setActiveIndex((i) => Math.max(0, i - 1)); }} disabled={activeIndex <= 0} aria-label="Previous">
            <ChevronLeft className="h-3.5 w-3.5" />
          </ControlBtn>
          <span className="w-10 text-center font-mono text-[11px] tabular-nums text-white/40">
            {activeIndex + 1}/{visibleMessages.length}
          </span>
          <ControlBtn onClick={() => { setPlaying(false); setActiveIndex((i) => Math.min(visibleMessages.length - 1, i + 1)); }} disabled={activeIndex >= visibleMessages.length - 1} aria-label="Next">
            <ChevronRight className="h-3.5 w-3.5" />
          </ControlBtn>
        </div>
      </div>

      {/* ── Mobile tab bar ───────────────────────────────────────────────── */}
      <div className="flex shrink-0 border-b border-white/[0.06] lg:hidden">
        {(["council", "stage", "brief"] as const).map((key) => (
          <button
            key={key}
            onClick={() => setMobilePanel(key)}
            className={`flex-1 py-2.5 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors ${
              mobilePanel === key ? "text-white" : "text-white/35"
            }`}
          >
            {key === "brief" ? "Brief" : key.charAt(0).toUpperCase() + key.slice(1)}
          </button>
        ))}
      </div>

      {/* ── 3-column arena ───────────────────────────────────────────────── */}
      <div className="grid min-h-0 flex-1 lg:grid-cols-[256px_1fr_272px]">

        {/* LEFT — Agent Council ──────────────────────────────────────────── */}
        <aside className={`flex min-h-0 flex-col border-r border-white/[0.06] bg-[#040404] lg:flex ${mobilePanel === "council" ? "flex" : "hidden"}`}>
          {/* Arena ring */}
          <DebateArenaRing
            speakingAgent={currentMessage?.authorAgent ?? null}
            targetAgent={currentMessage?.targetAgent ?? null}
            messageType={currentMessage?.messageType ?? null}
            converged={councilConcluded && !playing}
            onSelectAgent={(a) => { setFilterAgent((p) => (p === a ? null : a)); setActiveIndex(0); }}
          />

          {/* Roster header */}
          <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/30">
              Roster
            </span>
            {filterAgent && (
              <button
                onClick={() => { setFilterAgent(null); setActiveIndex(0); }}
                className="font-mono text-[10px] text-white/40 transition hover:text-white/80"
              >
                Clear filter
              </button>
            )}
          </div>

          {/* Agent list */}
          <div className="flex-1 overflow-y-auto px-2 pb-4">
            {participatingAgents.map((agentType) => {
              const isSpeaking  = currentMessage?.authorAgent.toUpperCase() === agentType;
              const isTarget    = currentMessage?.targetAgent?.toUpperCase() === agentType;
              const isFiltered  = filterAgent === agentType;
              const count       = contributionsByAgent[agentType] ?? 0;

              return (
                <button
                  key={agentType}
                  type="button"
                  onClick={() => { setFilterAgent((p) => (p === agentType ? null : agentType)); setActiveIndex(0); }}
                  className={`relative flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors ${
                    isSpeaking ? "bg-white/[0.07]" : isFiltered ? "bg-white/[0.05]" : "hover:bg-white/[0.03]"
                  }`}
                >
                  {/* Active speaker bar — agent color */}
                  {isSpeaking && (
                    <span
                      className="absolute inset-y-2 left-0 w-[2px] rounded-r-full"
                      style={{ background: agentColor(agentType) }}
                    />
                  )}

                  <AgentGlyph agentType={agentType} size={22} active={isSpeaking} completed={!isSpeaking && count > 0} />

                  <div className="min-w-0 flex-1">
                    <div
                      className="text-[12.5px] font-medium leading-tight"
                      style={{ color: isSpeaking ? agentColor(agentType) : isFiltered ? agentColorAlpha(agentType, 0.85) : "rgba(255,255,255,0.75)" }}
                    >
                      {AGENT_META[agentType]?.label ?? agentType}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-white/30">
                      {isSpeaking ? "Speaking" : isTarget ? "Responding" : (ROLE_STANCE[agentType] ?? "Member")}
                    </div>
                  </div>

                  <span className="font-mono text-[11px] tabular-nums text-white/25">
                    {count > 0 ? count : "·"}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* CENTER — Debate Stage ─────────────────────────────────────────── */}
        <main className={`flex min-h-0 flex-col bg-black lg:flex ${mobilePanel === "stage" ? "flex" : "hidden"}`}>

          {/* Round tabs */}
          <div className="flex shrink-0 items-center gap-1 border-b border-white/[0.06] px-6 sm:gap-0 sm:px-8">
            {ROUND_META.map((r) => {
              const active   = currentRound === r.round;
              const hasRound = messages.some((m) => m.round === r.round);
              return (
                <button
                  key={r.round}
                  type="button"
                  disabled={!hasRound}
                  onClick={() => {
                    const idx = visibleMessages.findIndex((m) => m.round === r.round);
                    if (idx !== -1) { setPlaying(false); setActiveIndex(idx); }
                  }}
                  title={r.desc}
                  className={`relative shrink-0 px-3 py-3 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors sm:px-4 ${
                    active ? "text-white" : hasRound ? "text-white/35 hover:text-white/70" : "cursor-default text-white/15"
                  }`}
                >
                  {r.title}
                  {active && (
                    <motion.span
                      layoutId="debate-round-line"
                      transition={{ duration: 0.2, ease: ORACLE_EASE }}
                      className="absolute inset-x-0 bottom-0 h-px bg-white"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Stage scroll area */}
          <div className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-[680px] px-6 py-8 sm:px-10">

              {/* Active argument ─────────────────────────────────────── */}
              <AnimatePresence mode="wait">
                {currentMessage && (
                  <motion.article
                    key={currentMessage.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: ORACLE_EASE }}
                  >
                    {/* Speaker header */}
                    <div className="mb-5 flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <AgentGlyph agentType={currentMessage.authorAgent.toUpperCase()} size={32} active />
                        <div>
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-[14px] font-semibold" style={{ color: agentColor(currentMessage.authorAgent.toUpperCase()) }}>
                              {agentLabel(currentMessage.authorAgent)}
                            </span>
                            {currentMessage.targetAgent && (
                              <>
                                <span className="font-mono text-[11px] text-white/25">→</span>
                                <span className="text-[13px]" style={{ color: agentColorAlpha(currentMessage.targetAgent.toUpperCase(), 0.75) }}>
                                  {agentLabel(currentMessage.targetAgent)}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-white/30">
                            {currentMessage.messageType.toLowerCase()} · Round {currentMessage.round}
                          </div>
                        </div>
                      </div>

                      {/* Resolution badge — minimal */}
                      <span className={`mt-1 flex shrink-0 items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                        currentMessage.resolutionStatus.toUpperCase() === "RESOLVED" ? "text-white/50" : "text-white/20"
                      }`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${
                          currentMessage.resolutionStatus.toUpperCase() === "RESOLVED" ? "bg-white/50" : "bg-white/15"
                        }`} />
                        {currentMessage.resolutionStatus.toLowerCase()}
                      </span>
                    </div>

                    {/* Body */}
                    <p className="text-[15px] leading-[1.85] text-white/85">
                      {currentMessage.content}
                    </p>

                    {/* Evidence */}
                    {currentEvidence.length > 0 && (
                      <div className="mt-7">
                        <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-white/25">
                          Supporting evidence
                        </p>
                        <div className="divide-y divide-white/[0.06] border-y border-white/[0.06]">
                          {currentEvidence.map((ev) => {
                            const open = expandedEvidenceId === ev.id;
                            return (
                              <button
                                key={ev.id}
                                type="button"
                                onClick={() => setExpandedEvidenceId(open ? null : ev.id)}
                                className="w-full py-3 text-left"
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <span className="text-[13px] font-medium text-white/80">{ev.title}</span>
                                  <div className="flex shrink-0 items-center gap-2">
                                    <span className="font-mono text-[10px] text-white/30">{ev.category.toLowerCase()}</span>
                                    <ChevronDown className={`h-3.5 w-3.5 text-white/30 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
                                  </div>
                                </div>
                                {open && (
                                  <p className="mt-2 text-[13px] leading-relaxed text-white/55">
                                    {ev.description}
                                  </p>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Linked replies */}
                    {relatedResponses.length > 0 && (
                      <div className="mt-7">
                        <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-white/25">
                          Replies
                        </p>
                        <div className="space-y-2">
                          {relatedResponses.slice(0, 2).map((resp) => (
                            <button
                              key={resp.id}
                              type="button"
                              onClick={() => {
                                const idx = visibleMessages.findIndex((m) => m.id === resp.id);
                                if (idx !== -1) { setPlaying(false); setActiveIndex(idx); }
                              }}
                              className="group flex w-full items-start gap-3 border-l border-white/10 py-1 pl-4 text-left transition-all hover:border-white/40"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="text-[12px] font-medium text-white/65 group-hover:text-white">
                                  {agentLabel(resp.authorAgent)}
                                </span>
                                <span className="ml-2 font-mono text-[10px] capitalize text-white/30">
                                  {resp.messageType.toLowerCase()}
                                </span>
                                <p className="mt-0.5 line-clamp-1 text-[12px] text-white/45">
                                  {resp.content}
                                </p>
                              </div>
                              <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-white/20 transition-colors group-hover:text-white/60" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </motion.article>
                )}
              </AnimatePresence>

              {/* Interventions */}
              {interventions.length > 0 && (
                <section className="mt-10 space-y-6 border-t border-white/[0.06] pt-8">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/25">
                    Your interventions
                  </p>
                  {interventions.map((item) => (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="border-l-2 border-white/20 pl-5"
                    >
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/35">
                        {item.mode === "challenge" && item.targetAgent
                          ? `Challenged ${agentLabel(item.targetAgent)}`
                          : item.mode === "what_if"
                            ? "What-if constraint"
                            : "Asked the council"}
                      </p>
                      <p className="mt-1.5 text-[13.5px] font-semibold text-white">
                        {item.prompt}
                      </p>
                      <p className="mt-2.5 text-[13.5px] leading-relaxed text-white/65">
                        {item.answer}
                      </p>
                      {item.suggestions.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-3">
                          {item.suggestions.map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => submitIntervention(s)}
                              className="text-[12px] text-white/40 underline decoration-white/15 underline-offset-4 transition-colors hover:text-white/80 hover:decoration-white/40"
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  ))}
                </section>
              )}

              {/* Transcript */}
              <section className="mt-10 border-t border-white/[0.06] pt-8">
                <div className="mb-4 flex items-center justify-between">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/25">
                    Transcript
                  </p>
                  <span className="font-mono text-[10px] text-white/20">
                    {visibleMessages.length} exchanges
                  </span>
                </div>
                <div>
                  {visibleMessages.map((m, idx) => (
                    <TranscriptRow
                      key={m.id}
                      m={m}
                      isCurrent={currentMessage?.id === m.id}
                      onClick={() => { setPlaying(false); setActiveIndex(idx); }}
                    />
                  ))}
                </div>
              </section>

              {/* Verdict CTA */}
              {councilConcluded && onRevealVerdict && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: ORACLE_EASE }}
                  className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-white/[0.06] pt-8 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-serif text-[20px] font-normal text-white">
                      The council has reached its conclusions.
                    </p>
                    <p className="mt-1 text-[12px] text-white/40">
                      {findings.length} findings · {messages.length} exchanges · {unresolvedChallenges.length} open
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onRevealVerdict}
                    className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-white px-5 py-2.5 font-mono text-[11px] tracking-[0.08em] text-black transition-opacity hover:opacity-90"
                  >
                    Read verdict
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              )}
            </div>
          </div>

          {/* ── Participation bar ────────────────────────────────────────── */}
          <div className="shrink-0 border-t border-white/[0.06] bg-[#040404] px-6 py-4 sm:px-10">
            <div className="mx-auto max-w-[680px]">
              <form
                onSubmit={(e) => { e.preventDefault(); submitIntervention(); }}
                className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0C0C0C] transition-colors focus-within:border-white/20"
              >
                <div className="flex items-center gap-2 px-4 py-3">
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={
                      mode === "challenge" && currentMessage
                        ? `Challenge ${agentLabel(currentMessage.authorAgent)}'s argument…`
                        : mode === "what_if"
                          ? "Introduce a new constraint or assumption…"
                          : "Ask the council a question…"
                    }
                    className="flex-1 bg-transparent text-[13px] text-white placeholder:text-white/25 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!input.trim() || askMutation.isPending}
                    aria-label="Send"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-black transition-opacity hover:opacity-90 disabled:opacity-25"
                  >
                    {askMutation.isPending
                      ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      : <ArrowUp className="h-3.5 w-3.5" />}
                  </button>
                </div>
                {/* Mode selector inside box */}
                <div className="flex items-center gap-5 border-t border-white/[0.06] px-4 py-2">
                  {([["challenge", "Challenge"], ["what_if", "What if"], ["council", "Ask council"]] as const).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={`font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
                        mode === m ? "text-white" : "text-white/30 hover:text-white/60"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </form>
            </div>
          </div>
        </main>

        {/* RIGHT — Session Brief ─────────────────────────────────────────── */}
        <aside className={`flex min-h-0 flex-col border-l border-white/[0.06] bg-[#040404] lg:flex ${mobilePanel === "brief" ? "flex" : "hidden"}`}>

          {/* Evidence strength */}
          <div className="border-b border-white/[0.06] px-5 py-5">
            <p className="mb-4 font-mono text-[10px] uppercase tracking-[0.18em] text-white/30">
              Session brief
            </p>
            <div className="grid grid-cols-3 gap-3">
              <Metric value={avgConfidence !== null ? `${avgConfidence}%` : "—"} label="Evidence" />
              <Metric value={resolvedCount}                label="Resolved" />
              <Metric value={unresolvedChallenges.length} label="Open" />
            </div>
            <div className="mt-4 h-px w-full bg-white/[0.07]">
              <div
                className="h-full bg-white/70 transition-all duration-700"
                style={{ width: `${avgConfidence ?? 0}%` }}
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">

            {/* Open disagreements */}
            <div className="px-5 py-5">
              <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-white/30">
                Open challenges · {unresolvedChallenges.length}
              </p>
              {unresolvedChallenges.length === 0 ? (
                <p className="text-[12px] text-white/25">None.</p>
              ) : (
                <div className="space-y-3">
                  {unresolvedChallenges.slice(0, 4).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        const idx = visibleMessages.findIndex((m) => m.id === c.id);
                        if (idx !== -1) { setPlaying(false); setActiveIndex(idx); setMobilePanel("stage"); }
                      }}
                      className="group w-full text-left"
                    >
                      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/30 group-hover:text-white/50">
                        {agentLabel(c.authorAgent)}{c.targetAgent ? ` → ${agentLabel(c.targetAgent)}` : ""}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-white/55 group-hover:text-white/80">
                        {c.content}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Key discoveries */}
            {keyDiscoveries.length > 0 && (
              <div className="px-5 py-5">
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-white/30">
                  Key discoveries
                </p>
                <div className="space-y-3">
                  {keyDiscoveries.map((f) => (
                    <div key={f.id}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[12.5px] font-medium leading-snug text-white/75">
                          {f.title}
                        </span>
                        {typeof f.confidence === "number" && f.confidence > 0 && (
                          <span className="shrink-0 font-mono text-[10px] tabular-nums text-white/25">
                            {Math.round(f.confidence * 100)}%
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Emerging risks */}
            {riskFindings.length > 0 && (
              <div className="px-5 py-5">
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-white/30">
                  Risks · {riskFindings.length}
                </p>
                <div className="space-y-3">
                  {riskFindings.slice(0, 3).map((r) => (
                    <div key={r.id}>
                      <p className="text-[12.5px] font-medium text-white/75">{r.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-white/40">
                        {r.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </aside>

      </div>
    </div>
  );
}

// ─── Small helpers ────────────────────────────────────────────────────────────

function ControlBtn({
  children,
  onClick,
  disabled,
  title,
  "aria-label": ariaLabel,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  "aria-label"?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-20"
    >
      {children}
    </button>
  );
}

function Metric({ value, label }: { value: string | number; label: string }) {
  return (
    <div>
      <span className="block font-mono text-[20px] font-light tabular-nums leading-none text-white">
        {value}
      </span>
      <span className="mt-1 block font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/30">
        {label}
      </span>
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="flex h-52 items-center justify-center border border-dashed border-white/[0.07] px-6 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-white/20">
      {text}
    </div>
  );
}
