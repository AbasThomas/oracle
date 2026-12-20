"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useMutation } from "@tanstack/react-query";
import { motion, AnimatePresence, useSpring, useTransform } from "motion/react";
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
import { ORACLE_EASE } from "./motion-primitives";
import { agentColor, agentColorAlpha } from "@/lib/agent-colors";
import {
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";

// ─── constants ────────────────────────────────────────────────────────────────

const ROUND_META = [
  { round: 1, title: "Opening",   desc: "Initial positions from investigation findings" },
  { round: 2, title: "Challenge", desc: "Direct cross-examination & counter-evidence" },
  { round: 3, title: "Rebuttal",  desc: "Defenses, revisions & position shifts" },
  { round: 4, title: "Final",     desc: "Concluded positions and open uncertainties" },
];

const PLAYBACK_SPEED    = 3800;
const CHARS_PER_TICK    = 4;
const TYPEWRITER_INTERVAL = 18;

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

// ─── Typewriter (only during playback) ───────────────────────────────────────

function TypewriterText({ text, playing, color }: { text: string; playing: boolean; color: string }) {
  const [revealed, setRevealed] = useState(playing ? 0 : text.length);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setRevealed(playing ? 0 : text.length);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing) { setRevealed(text.length); return; }
    setRevealed(0);
    timer.current = setInterval(() => {
      setRevealed((r) => {
        if (r >= text.length) { if (timer.current) clearInterval(timer.current); return r; }
        return Math.min(r + CHARS_PER_TICK, text.length);
      });
    }, TYPEWRITER_INTERVAL);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [text, playing]);

  const done = revealed >= text.length;
  return (
    <span>
      {text.slice(0, revealed)}
      {!done && playing && (
        <motion.span
          animate={{ opacity: [1, 0, 1] }}
          transition={{ duration: 0.7, repeat: Infinity }}
          className="ml-px inline-block h-[1em] w-[2px] translate-y-[1px] rounded-sm align-middle"
          style={{ background: color }}
        />
      )}
    </span>
  );
}

// ─── Argument card ────────────────────────────────────────────────────────────

function ArgumentCard({
  message,
  allMessages,
  findingsById,
  isCurrent,
  isPlaying,
  messageKey,
  onClick,
}: {
  message: DebateMessage;
  allMessages: DebateMessage[];
  findingsById: Map<string, Finding>;
  isCurrent: boolean;
  isPlaying: boolean;
  messageKey: number;
  onClick: () => void;
}) {
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const authorKey  = message.authorAgent.toUpperCase();
  const targetKey  = message.targetAgent?.toUpperCase() ?? null;
  const color      = agentColor(authorKey);
  const msgType    = message.messageType.toUpperCase();

  // Find the message this one is responding to
  const parentMsg = useMemo(() => {
    if (!message.targetAgent) return null;
    // Find the most recent message from targetAgent in a prior round, or same round
    return allMessages
      .filter(
        (m) =>
          m.id !== message.id &&
          m.authorAgent.toUpperCase() === targetKey &&
          (m.round < message.round || (m.round === message.round && m.id < message.id)),
      )
      .at(-1) ?? null;
  }, [allMessages, message, targetKey]);

  const evidence = useMemo(
    () =>
      (message.referencedFindings ?? [])
        .map((id) => findingsById.get(id))
        .filter((f): f is Finding => !!f),
    [message.referencedFindings, findingsById],
  );

  const isChallenge  = msgType === "CHALLENGE";
  const isRebuttal   = msgType === "REBUTTAL" || msgType === "RESPONSE";
  const isResolved   = message.resolutionStatus?.toUpperCase() === "RESOLVED";

  // Type tag colors
  const typeTagStyle: React.CSSProperties =
    isChallenge
      ? { color: agentColorAlpha(authorKey, 0.9), background: agentColorAlpha(authorKey, 0.12) }
      : isRebuttal
        ? { color: "rgba(255,255,255,0.6)", background: "rgba(255,255,255,0.06)" }
        : { color: "rgba(255,255,255,0.4)", background: "rgba(255,255,255,0.04)" };

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: ORACLE_EASE }}
      className="relative"
    >
      {/* Left border — speaker color, thicker when current */}
      <div
        className="absolute inset-y-0 left-0 w-[3px] rounded-full transition-all duration-300"
        style={{
          background: isCurrent ? color : agentColorAlpha(authorKey, 0.2),
          opacity: isCurrent ? 1 : 0.6,
        }}
      />

      <div
        className={`ml-5 cursor-pointer rounded-r-xl border-y border-r transition-all duration-200 ${
          isCurrent
            ? "border-white/10 bg-[#0D0D0D]"
            : "border-white/[0.05] bg-transparent hover:border-white/[0.08] hover:bg-[#0A0A0A]"
        }`}
        onClick={onClick}
      >
        {/* Card header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-4">
          <div className="flex items-center gap-2.5">
            <AgentGlyph
              agentType={authorKey}
              size={isCurrent ? 24 : 20}
              active={isCurrent && isPlaying}
              completed={!isCurrent}
            />
            <div>
              <span
                className="block text-[13px] font-semibold leading-tight"
                style={{ color }}
              >
                {agentLabel(message.authorAgent)}
              </span>
              {targetKey && (
                <span className="mt-0.5 flex items-center gap-1 text-[11px]">
                  <span style={{ color: agentColorAlpha(authorKey, 0.4) }}>→</span>
                  <span style={{ color: agentColorAlpha(targetKey, 0.65) }}>
                    {agentLabel(message.targetAgent)}
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 pt-0.5">
            <span
              className="rounded-full px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em]"
              style={typeTagStyle}
            >
              {message.messageType.toLowerCase()}
            </span>
            <span className="font-mono text-[10px] text-white/20">
              R{String(message.round).padStart(2, "0")}
            </span>
            {isResolved && (
              <Check className="h-3 w-3 text-white/35" />
            )}
          </div>
        </div>

        {/* Quoted parent message (for challenges / rebuttals) */}
        {parentMsg && (isChallenge || isRebuttal) && (
          <div className="mx-5 mt-3 overflow-hidden rounded-lg border-l-2 pl-3 pr-3 py-2.5"
            style={{
              borderColor: agentColorAlpha(targetKey ?? "ORACLE", 0.4),
              background: agentColorAlpha(targetKey ?? "ORACLE", 0.04),
            }}
          >
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] mb-1" style={{ color: agentColorAlpha(targetKey ?? "ORACLE", 0.5) }}>
              {isChallenge ? "Challenging" : "Responding to"} {agentLabel(message.targetAgent)}
            </p>
            <p className="text-[12px] leading-relaxed text-white/50 line-clamp-2">
              {parentMsg.content}
            </p>
          </div>
        )}

        {/* Body */}
        <div className="px-5 pb-4 pt-3">
          <p className="text-[14.5px] leading-[1.85] text-white/85">
            {isCurrent && isPlaying ? (
              <TypewriterText text={message.content} playing={isPlaying} color={color} />
            ) : (
              message.content
            )}
          </p>

          {/* Evidence */}
          {evidence.length > 0 && (
            <div className="mt-4">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setEvidenceOpen((v) => !v); }}
                className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] transition-colors"
                style={{ color: evidenceOpen ? agentColorAlpha(authorKey, 0.7) : "rgba(255,255,255,0.3)" }}
              >
                <ChevronDown
                  className="h-3 w-3 transition-transform duration-200"
                  style={{ transform: evidenceOpen ? "rotate(180deg)" : "rotate(0deg)" }}
                />
                {evidence.length} {evidence.length === 1 ? "finding" : "findings"} referenced
              </button>

              <AnimatePresence initial={false}>
                {evidenceOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: ORACLE_EASE }}
                    className="overflow-hidden"
                  >
                    <div className="mt-2 space-y-2">
                      {evidence.map((f) => {
                        const evArr = Array.isArray(f.evidence)
                          ? (f.evidence as { title?: string; url?: string; summary?: string }[])
                          : [];
                        return (
                          <div
                            key={f.id}
                            className="rounded-lg border p-3"
                            style={{ borderColor: agentColorAlpha(authorKey, 0.15), background: agentColorAlpha(authorKey, 0.04) }}
                          >
                            <p className="font-mono text-[9px] uppercase tracking-[0.12em] mb-1" style={{ color: agentColorAlpha(authorKey, 0.55) }}>
                              {f.category}
                            </p>
                            <p className="text-[12.5px] font-medium text-white/80">{f.title}</p>
                            {f.description && (
                              <p className="mt-1 text-[12px] leading-relaxed text-white/50">{f.description}</p>
                            )}
                            {evArr.map((ev, i) => (
                              <div key={i} className="mt-2 border-t border-white/[0.06] pt-2">
                                {ev.url ? (
                                  <a
                                    href={ev.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 text-[11.5px] text-white/70 underline underline-offset-2 decoration-white/25 hover:decoration-white/60"
                                  >
                                    {ev.title || ev.url}
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                ) : (
                                  <p className="text-[11.5px] text-white/55">{ev.title || ev.summary}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </motion.article>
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
  const [introDone,     setIntroDone]   = useState(false);
  const [activeIndex,   setActiveIndex] = useState(0);
  const [playing,       setPlaying]     = useState(false);
  const [filterAgent,   setFilterAgent] = useState<string | null>(null);
  const [filterType,    setFilterType]  = useState<string | null>(null);
  const [mode,          setMode]        = useState<ParticipationMode>("challenge");
  const [input,         setInput]       = useState("");
  const [interventions, setInterventions] = useState<Intervention[]>([]);
  const [messageKey,    setMessageKey]  = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Brief intro
  useEffect(() => {
    const t = setTimeout(() => setIntroDone(true), 650);
    return () => clearTimeout(t);
  }, []);

  // Keep at latest when live
  useEffect(() => {
    if (!messages.length) return;
    if (debateActive) setActiveIndex(messages.length - 1);
    else if (activeIndex >= messages.length) setActiveIndex(messages.length - 1);
  }, [messages.length, debateActive]); // eslint-disable-line react-hooks/exhaustive-deps

  // Playback stepper
  useEffect(() => {
    if (!playing || !messages.length) return;
    const t = setInterval(() => {
      setActiveIndex((prev) => {
        const next = prev + 1;
        if (next >= visibleMessages.length) { setPlaying(false); return prev; }
        setMessageKey((k) => k + 1);
        return next;
      });
    }, PLAYBACK_SPEED);
    return () => clearInterval(t);
  }, [playing, messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const findingsById = useMemo(() => new Map(findings.map((f) => [f.id, f])), [findings]);

  const participants = useMemo(() => {
    const s = new Set<string>();
    for (const m of messages) {
      s.add(m.authorAgent.toUpperCase());
      if (m.targetAgent) s.add(m.targetAgent.toUpperCase());
    }
    return AGENT_ORDER.filter((a) => s.has(a));
  }, [messages]);

  const contributionCount = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of messages) {
      const k = m.authorAgent.toUpperCase();
      map[k] = (map[k] ?? 0) + 1;
    }
    return map;
  }, [messages]);

  const visibleMessages = useMemo(() => {
    let ms = messages;
    if (filterAgent) ms = ms.filter((m) => m.authorAgent.toUpperCase() === filterAgent || m.targetAgent?.toUpperCase() === filterAgent);
    if (filterType)  ms = ms.filter((m) => m.messageType.toUpperCase() === filterType);
    return ms;
  }, [messages, filterAgent, filterType]);

  const safeIndex    = Math.min(activeIndex, Math.max(0, visibleMessages.length - 1));
  const currentMsg   = visibleMessages[safeIndex] ?? null;
  const currentRound = currentMsg?.round ?? 1;
  const maxRound     = useMemo(() => Math.max(1, ...messages.map((m) => m.round)), [messages]);
  const activeColor  = currentMsg ? agentColor(currentMsg.authorAgent.toUpperCase()) : "#FFFFFF";

  const roundCounts = useMemo(() => {
    const map: Record<number, number> = {};
    for (const m of messages) map[m.round] = (map[m.round] ?? 0) + 1;
    return map;
  }, [messages]);

  const goTo = useCallback((idx: number) => {
    setPlaying(false);
    setActiveIndex(idx);
    setMessageKey((k) => k + 1);
  }, []);

  // Scroll current card into view
  useEffect(() => {
    if (!scrollRef.current) return;
    const el = scrollRef.current.querySelector("[data-current='true']");
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [safeIndex]);

  // Scrubber
  const rawProgress  = visibleMessages.length > 1 ? safeIndex / (visibleMessages.length - 1) : 0;
  const springProg   = useSpring(rawProgress, { stiffness: 120, damping: 20 });
  const scrubWidth   = useTransform(springProg, [0, 1], ["0%", "100%"]);

  const unresolvedCount = useMemo(
    () => messages.filter((m) => m.messageType.toUpperCase() === "CHALLENGE" && m.resolutionStatus?.toUpperCase() !== "RESOLVED").length,
    [messages],
  );

  const askMutation = useMutation({
    mutationFn: async (payload: { prompt: string; mode: ParticipationMode }) => {
      const targetAgent = payload.mode === "challenge" && currentMsg ? currentMsg.authorAgent.toUpperCase() : undefined;
      const prefix =
        payload.mode === "challenge" && currentMsg
          ? `[Challenge to ${agentLabel(currentMsg.authorAgent)}: "${currentMsg.content.slice(0, 120)}…"] `
          : payload.mode === "what_if"
            ? "[What-if constraint] "
            : "[Question to council] ";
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
      setInput("");
    },
  });

  const submit = (text?: string) => {
    const q = (text ?? input).trim();
    if (!q || askMutation.isPending) return;
    setInput("");
    askMutation.mutate({ prompt: q, mode });
  };

  const atFinal         = messages.length > 0 && safeIndex >= visibleMessages.length - 1 && !debateActive;
  const councilDone     = !debateActive && (verdictReady || atFinal);
  const messageTypes    = useMemo(() => [...new Set(messages.map((m) => m.messageType.toUpperCase()))], [messages]);

  // ─── Entry screen ──────────────────────────────────────────────────────────
  if (!introDone || messages.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-black px-8">
        {/* Logo */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, ease: ORACLE_EASE }}
          className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0D0D0D]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="ORACLE" className="h-8 w-8 rounded-xl object-contain" draggable={false} />
        </motion.div>

        {/* Headline */}
        <motion.h2
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.12, ease: ORACLE_EASE }}
          className="mt-6 font-serif text-[26px] font-normal leading-snug tracking-[-0.015em] text-white text-center"
        >
          {messages.length > 0
            ? "The specialists have argued."
            : analysisActive
              ? "Debate is assembling."
              : "No debate recorded."}
        </motion.h2>

        {/* Agent glyph row */}
        {participants.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3, duration: 0.4 }}
            className="mt-7 flex items-center gap-4"
          >
            {participants.map((a, i) => (
              <motion.div
                key={a}
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.4 }}
                transition={{ delay: 0.35 + i * 0.06, duration: 0.3 }}
              >
                <AgentGlyph agentType={a} size={20} completed />
              </motion.div>
            ))}
          </motion.div>
        )}

        {/* CTA */}
        {messages.length > 0 && (
          <motion.button
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.7, duration: 0.3 }}
            onClick={() => setIntroDone(true)}
            className="mt-10 flex items-center gap-1.5 text-[13px] text-white/40 transition-colors hover:text-white/70"
          >
            Begin
            <ArrowRight className="h-3.5 w-3.5" />
          </motion.button>
        )}
      </div>
    );
  }

  // ─── Main layout ───────────────────────────────────────────────────────────
  return (
    <div className="flex h-full min-h-0 flex-col bg-black text-white">

      {/* ── Top bar ─────────────────────────────────────────────────────── */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-5 py-2 sm:px-7">
        {/* Left: status */}
        <div className="flex items-center gap-2.5">
          <motion.span
            className="h-2 w-2 shrink-0 rounded-full"
            animate={debateActive ? { scale: [1, 1.4, 1], opacity: [1, 0.4, 1] } : { scale: 1, opacity: 0.25 }}
            transition={{ duration: 1.1, repeat: debateActive ? Infinity : 0, ease: "easeInOut" }}
            style={{ background: debateActive ? activeColor : "white" }}
          />
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/50">
            {debateActive ? "Live" : "Archive"}
          </span>
          <span className="hidden h-3.5 w-px bg-white/[0.1] sm:block" />
          <span className="hidden font-mono text-[11px] text-white/25 sm:block">
            {participants.length} specialists · {messages.length} exchanges
            {unresolvedCount > 0 && ` · ${unresolvedCount} open`}
          </span>
        </div>

        {/* Right: playback pill */}
        <div className="flex items-center gap-px rounded-full border border-white/[0.1] bg-[#0E0E0E] px-1 py-1">
          <CtrlBtn onClick={() => { setActiveIndex(0); setMessageKey((k) => k + 1); setPlaying(true); }} title="Replay">
            <RotateCcw className="h-3.5 w-3.5" />
          </CtrlBtn>
          <CtrlBtn
            onClick={() => {
              if (!playing && safeIndex >= visibleMessages.length - 1) { setActiveIndex(0); setMessageKey((k) => k + 1); }
              setPlaying((p) => !p);
            }}
          >
            <AnimatePresence mode="wait" initial={false}>
              {playing
                ? <motion.span key="p" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.7, opacity: 0 }} transition={{ duration: 0.12 }}><Pause className="h-3.5 w-3.5" /></motion.span>
                : <motion.span key="pl" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.7, opacity: 0 }} transition={{ duration: 0.12 }}><Play className="h-3.5 w-3.5" /></motion.span>
              }
            </AnimatePresence>
            <span className="hidden text-[11px] sm:inline">{playing ? "Pause" : "Play"}</span>
          </CtrlBtn>
          <span className="mx-1 h-3 w-px bg-white/[0.1]" />
          <CtrlBtn onClick={() => goTo(Math.max(0, safeIndex - 1))} disabled={safeIndex <= 0}><ChevronLeft className="h-3.5 w-3.5" /></CtrlBtn>
          <span className="w-10 text-center font-mono text-[11px] tabular-nums text-white/35">{safeIndex + 1}/{visibleMessages.length}</span>
          <CtrlBtn onClick={() => goTo(Math.min(visibleMessages.length - 1, safeIndex + 1))} disabled={safeIndex >= visibleMessages.length - 1}><ChevronRight className="h-3.5 w-3.5" /></CtrlBtn>
        </div>
      </div>

      {/* ── Scrubber ─────────────────────────────────────────────────────── */}
      <div
        className="group relative h-4 w-full shrink-0 cursor-pointer"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          goTo(Math.round(((e.clientX - r.left) / r.width) * (visibleMessages.length - 1)));
        }}
      >
        <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 bg-white/[0.05]">
          <motion.div className="h-full" style={{ width: scrubWidth, background: activeColor }} />
          {/* Round boundary ticks */}
          {ROUND_META.map((r) => {
            const firstIdx = visibleMessages.findIndex((m) => m.round === r.round);
            if (firstIdx < 0 || firstIdx === 0) return null;
            const pct = visibleMessages.length > 1 ? (firstIdx / (visibleMessages.length - 1)) * 100 : 0;
            return (
              <span
                key={r.round}
                className="absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-white/20"
                style={{ left: `${pct}%` }}
              />
            );
          })}
          {/* Thumb */}
          <motion.div
            className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border border-black opacity-0 transition-opacity duration-150 group-hover:opacity-100"
            style={{ left: scrubWidth, x: "-50%", background: activeColor }}
          />
        </div>
      </div>

      {/* ── Round navigation ─────────────────────────────────────────────── */}
      <div className="flex shrink-0 items-center gap-1 border-b border-white/[0.06] px-5 py-2 sm:px-7">
        {ROUND_META.map((r) => {
          const hasRound  = (roundCounts[r.round] ?? 0) > 0;
          const isCurrent = currentRound === r.round;
          const isDone    = hasRound && r.round < currentRound;
          return (
            <button
              key={r.round}
              type="button"
              disabled={!hasRound}
              onClick={() => {
                const idx = visibleMessages.findIndex((m) => m.round === r.round);
                if (idx !== -1) goTo(idx);
              }}
              className={`relative flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-all duration-150 ${
                isCurrent
                  ? "bg-white/10 text-white"
                  : isDone
                    ? "text-white/40 hover:text-white/65"
                    : hasRound
                      ? "text-white/30 hover:text-white/55"
                      : "cursor-default text-white/15"
              }`}
            >
              {isDone && <Check className="h-2.5 w-2.5 opacity-50" />}
              <span>{r.title}</span>
              {hasRound && (
                <span
                  className="rounded-full px-1 font-mono text-[9px]"
                  style={isCurrent
                    ? { background: agentColorAlpha(currentMsg?.authorAgent.toUpperCase() ?? "ORACLE", 0.2), color: activeColor }
                    : { background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.3)" }
                  }
                >
                  {roundCounts[r.round]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Participant strip ─────────────────────────────────────────────── */}
      <div className="flex shrink-0 items-center gap-4 border-b border-white/[0.06] px-5 py-3 sm:px-7">
        {/* Filter: agents */}
        <div className="flex items-center gap-3">
          {participants.map((a) => {
            const isActive = filterAgent === a;
            const count    = contributionCount[a] ?? 0;
            return (
              <button
                key={a}
                type="button"
                title={agentLabel(a)}
                onClick={() => setFilterAgent((p) => (p === a ? null : a))}
                className="flex flex-col items-center gap-0.5 transition-opacity"
                style={{ opacity: filterAgent && !isActive ? 0.25 : 1 }}
              >
                <AgentGlyph agentType={a} size={20} completed={!isActive} active={isActive} />
                {count > 0 && (
                  <span
                    className="font-mono text-[9px] tabular-nums"
                    style={{ color: agentColorAlpha(a, isActive ? 0.8 : 0.4) }}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Filter: type */}
        {messageTypes.length > 1 && (
          <div className="ml-auto flex items-center gap-1">
            {messageTypes.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType((p) => (p === t ? null : t))}
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] transition-colors ${
                  filterType === t
                    ? "border-white/20 bg-white/[0.07] text-white/80"
                    : "border-white/[0.07] text-white/30 hover:text-white/55"
                }`}
              >
                {t.toLowerCase()}
              </button>
            ))}
          </div>
        )}

        {/* Clear */}
        {(filterAgent || filterType) && (
          <button
            type="button"
            onClick={() => { setFilterAgent(null); setFilterType(null); }}
            className="ml-1 font-mono text-[9px] uppercase tracking-[0.1em] text-white/25 hover:text-white/55"
          >
            Clear
          </button>
        )}
      </div>

      {/* ── Argument feed ─────────────────────────────────────────────────── */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-5 py-6 sm:px-8">

          {visibleMessages.length === 0 ? (
            <p className="py-10 text-center font-mono text-[11px] uppercase tracking-[0.14em] text-white/25">
              No messages match this filter.
            </p>
          ) : (
            <div className="space-y-3">
              {/* Round section headers */}
              {(() => {
                const els: React.ReactNode[] = [];
                let lastRound = -1;
                visibleMessages.forEach((m, idx) => {
                  if (m.round !== lastRound) {
                    lastRound = m.round;
                    const meta = ROUND_META.find((r) => r.round === m.round);
                    els.push(
                      <div key={`round-${m.round}`} className={`flex items-center gap-3 ${idx > 0 ? "mt-6 pt-6 border-t border-white/[0.06]" : ""}`}>
                        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/25">
                          {String(m.round).padStart(2, "0")} · {meta?.title ?? `Round ${m.round}`}
                        </span>
                        <span className="h-px flex-1 bg-white/[0.05]" />
                        <span className="font-mono text-[9px] text-white/15">{roundCounts[m.round] ?? 0}</span>
                      </div>
                    );
                  }
                  const isCurrent = currentMsg?.id === m.id;
                  els.push(
                    <div key={m.id} data-current={isCurrent ? "true" : undefined}>
                      <ArgumentCard
                        message={m}
                        allMessages={messages}
                        findingsById={findingsById}
                        isCurrent={isCurrent}
                        isPlaying={playing}
                        messageKey={messageKey}
                        onClick={() => goTo(idx)}
                      />
                    </div>
                  );
                });
                return els;
              })()}
            </div>
          )}

          {/* Interventions */}
          {interventions.length > 0 && (
            <div className="mt-8 space-y-4 border-t border-white/[0.06] pt-8">
              <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/25">Your interventions</p>
              {interventions.map((item) => (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="border-l-2 border-white/15 pl-4"
                >
                  <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/30">
                    {item.mode === "challenge" && item.targetAgent
                      ? `Challenged ${agentLabel(item.targetAgent)}`
                      : item.mode === "what_if" ? "What-if" : "Council"}
                  </p>
                  <p className="mt-1 text-[13px] font-semibold text-white">{item.prompt}</p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-white/65">{item.answer}</p>
                  {item.suggestions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {item.suggestions.map((s) => (
                        <button key={s} type="button" onClick={() => submit(s)}
                          className="text-[12px] text-white/35 underline underline-offset-2 decoration-white/15 hover:text-white/70"
                        >{s}</button>
                      ))}
                    </div>
                  )}
                </motion.div>
              ))}
            </div>
          )}

          {/* Verdict CTA */}
          {councilDone && onRevealVerdict && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: ORACLE_EASE }}
              className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-white/[0.08] pt-8 sm:flex-row sm:items-center"
            >
              <div>
                <p className="font-serif text-[19px] text-white">The council has concluded.</p>
                <p className="mt-1 text-[12px] text-white/35">{findings.length} findings · {messages.length} exchanges · {unresolvedCount} unresolved</p>
              </div>
              <button
                type="button"
                onClick={onRevealVerdict}
                className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-white px-5 py-2.5 font-mono text-[11px] tracking-[0.08em] text-black transition-opacity hover:opacity-90"
              >
                Read verdict <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          )}

          {/* Bottom padding for composer */}
          <div className="h-6" />
        </div>
      </div>

      {/* ── Sticky composer ───────────────────────────────────────────────── */}
      <div className="shrink-0 border-t border-white/[0.06] bg-black px-5 py-3 sm:px-7">
        <form
          onSubmit={(e) => { e.preventDefault(); submit(); }}
          className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0C0C0C] transition-colors focus-within:border-white/18"
        >
          <div className="flex items-center gap-2 px-3.5 py-2.5">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                mode === "challenge" && currentMsg
                  ? `Challenge ${agentLabel(currentMsg.authorAgent)}'s argument…`
                  : mode === "what_if"
                    ? "Introduce a new assumption or constraint…"
                    : "Ask the council a question…"
              }
              className="flex-1 bg-transparent text-[13px] text-white placeholder:text-white/22 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || askMutation.isPending}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-black transition-opacity hover:opacity-90 disabled:opacity-20"
            >
              {askMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowUp className="h-3.5 w-3.5" />}
            </button>
          </div>
          <div className="flex items-center gap-4 border-t border-white/[0.05] px-3.5 py-1.5">
            {([["challenge", "Challenge"], ["what_if", "What if"], ["council", "Ask council"]] as const).map(([m, label]) => (
              <button key={m} type="button" onClick={() => setMode(m)}
                className={`font-mono text-[9.5px] uppercase tracking-[0.1em] transition-colors ${mode === m ? "text-white/80" : "text-white/25 hover:text-white/55"}`}
              >{label}</button>
            ))}
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function CtrlBtn({
  children, onClick, disabled, title, "aria-label": al,
}: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; title?: string; "aria-label"?: string }) {
  return (
    <button
      type="button" onClick={onClick} disabled={disabled} title={title} aria-label={al}
      className="inline-flex h-7 items-center gap-1.5 rounded-full px-2 text-white/45 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-20"
    >
      {children}
    </button>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="flex h-48 items-center justify-center border border-dashed border-white/[0.07] text-center font-mono text-[10px] uppercase tracking-[0.12em] text-white/20">
      {text}
    </div>
  );
}
