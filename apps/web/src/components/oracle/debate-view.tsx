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

// ─── constants ────────────────────────────────────────────────────────────────

const ROLE_STANCE: Record<string, string> = {
  STRATEGIST: "Defending",
  SKEPTIC:    "Challenging",
  RESEARCHER: "Supporting",
  RED_TEAM:   "Attacking",
  ADVOCATE:   "Defending",
  SIMULATOR:  "Modeling",
  JUDGE:      "Observing",
};

const ROUND_META = [
  { round: 1, title: "Opening",   desc: "Initial positions from investigation findings" },
  { round: 2, title: "Challenge", desc: "Direct cross-examination & counter-evidence" },
  { round: 3, title: "Rebuttal",  desc: "Defenses, revisions & position shifts" },
  { round: 4, title: "Final",     desc: "Final positions, uncertainty & conditions" },
];

// How long each message stays on screen during playback (ms)
const PLAYBACK_SPEED = 3800;
// How many characters to reveal per frame during typewriter animation
const CHARS_PER_TICK = 4;
// How often the typewriter ticks (ms)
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

// ─── Typewriter body ─────────────────────────────────────────────────────────

function TypewriterText({
  text,
  playing,
  color,
}: {
  text: string;
  playing: boolean;
  color: string;
}) {
  const [revealed, setRevealed] = useState(0);
  const rafRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // Reset on new text
    setRevealed(playing ? 0 : text.length);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing) {
      setRevealed(text.length);
      return;
    }
    setRevealed(0);
    rafRef.current = setInterval(() => {
      setRevealed((r) => {
        if (r >= text.length) {
          if (rafRef.current) clearInterval(rafRef.current);
          return r;
        }
        return Math.min(r + CHARS_PER_TICK, text.length);
      });
    }, TYPEWRITER_INTERVAL);
    return () => { if (rafRef.current) clearInterval(rafRef.current); };
  }, [text, playing]);

  const done = revealed >= text.length;

  return (
    <p className="text-[16px] leading-[1.9] text-white/85">
      {text.slice(0, revealed)}
      {/* Blinking cursor during reveal */}
      {!done && playing && (
        <motion.span
          animate={{ opacity: [1, 0, 1] }}
          transition={{ duration: 0.7, repeat: Infinity }}
          className="ml-px inline-block h-[1.1em] w-[2px] translate-y-[2px] rounded-sm"
          style={{ background: color }}
        />
      )}
    </p>
  );
}

// ─── Transcript row ───────────────────────────────────────────────────────────

function TranscriptRow({
  m,
  isCurrent,
  isPlaying,
  onClick,
}: {
  m: DebateMessage;
  isCurrent: boolean;
  isPlaying: boolean;
  onClick: () => void;
}) {
  const color = agentColor(m.authorAgent.toUpperCase());

  return (
    <motion.button
      layout
      type="button"
      onClick={onClick}
      className={`group flex w-full items-start gap-3 border-b border-white/[0.05] py-3 text-left transition-colors last:border-0 ${
        isCurrent ? "text-white" : "text-white/40 hover:text-white/75"
      }`}
    >
      {/* Left accent bar — speaker color when current */}
      <span
        className="mt-1 h-10 w-[2px] shrink-0 rounded-full transition-all duration-300"
        style={{
          background: isCurrent ? color : "rgba(255,255,255,0.06)",
          opacity: isCurrent ? 1 : 0.5,
        }}
      />

      {/* Round + type */}
      <div className="mt-0.5 flex w-10 shrink-0 flex-col items-start gap-0.5">
        <span className={`font-mono text-[10px] tabular-nums ${isCurrent ? "text-white/60" : "text-white/20"}`}>
          R{String(m.round).padStart(2, "0")}
        </span>
        <span className={`font-mono text-[9px] uppercase tracking-[0.1em] ${isCurrent ? "text-white/35" : "text-white/15"}`}>
          {m.messageType.slice(0, 4)}
        </span>
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <AgentGlyph
            agentType={m.authorAgent.toUpperCase()}
            size={14}
            completed={!isCurrent}
            active={isCurrent && isPlaying}
          />
          <span
            className="text-[12px] font-medium leading-tight transition-colors duration-200"
            style={{ color: isCurrent ? color : undefined }}
          >
            {agentLabel(m.authorAgent)}
          </span>
          {m.targetAgent && (
            <span className="text-[11px] text-white/25">
              → {agentLabel(m.targetAgent)}
            </span>
          )}
        </div>
        <p className="mt-1 line-clamp-1 text-[12px] leading-relaxed text-white/40">
          {m.content}
        </p>
      </div>

      {/* Resolution dot */}
      <span
        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
        style={{
          background:
            m.resolutionStatus.toUpperCase() === "RESOLVED"
              ? "rgba(255,255,255,0.45)"
              : "rgba(255,255,255,0.1)",
        }}
        title={m.resolutionStatus.toLowerCase()}
      />
    </motion.button>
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
  const [introDone,       setIntroDone]       = useState(false);
  const [mobilePanel,     setMobilePanel]     = useState<"council" | "stage" | "brief">("stage");
  const [activeIndex,     setActiveIndex]     = useState(0);
  const [playing,         setPlaying]         = useState(false);
  const [filterAgent,     setFilterAgent]     = useState<string | null>(null);
  const [expandedEvidenceId, setExpandedEvidenceId] = useState<string | null>(null);
  const [mode,            setMode]            = useState<ParticipationMode>("challenge");
  const [input,           setInput]           = useState("");
  const [interventions,   setInterventions]   = useState<Intervention[]>([]);
  // key increments each time we transition to a new message during playback
  // — used to restart the typewriter and ring signal
  const [messageKey, setMessageKey] = useState(0);

  const transcriptRef = useRef<HTMLDivElement>(null);

  // Sync to latest when live
  useEffect(() => {
    if (messages.length === 0) return;
    if (debateActive) setActiveIndex(messages.length - 1);
    else if (activeIndex >= messages.length) setActiveIndex(messages.length - 1);
  }, [messages.length, debateActive]); // eslint-disable-line react-hooks/exhaustive-deps

  const visibleMessages = useMemo(
    () =>
      filterAgent
        ? messages.filter(
            (m) =>
              m.authorAgent.toUpperCase() === filterAgent ||
              m.targetAgent?.toUpperCase() === filterAgent,
          )
        : messages,
    [messages, filterAgent],
  );

  // Clamp index to visible list
  const safeIndex = Math.min(activeIndex, Math.max(0, visibleMessages.length - 1));
  const currentMessage = visibleMessages[safeIndex] ?? null;

  // Advance during playback — uses visibleMessages length
  useEffect(() => {
    if (!playing || visibleMessages.length === 0) return;
    const t = setInterval(() => {
      setActiveIndex((prev) => {
        const next = prev + 1;
        if (next >= visibleMessages.length) {
          setPlaying(false);
          return prev;
        }
        setMessageKey((k) => k + 1); // triggers typewriter + ring reset
        return next;
      });
    }, PLAYBACK_SPEED);
    return () => clearInterval(t);
  }, [playing, visibleMessages.length]);

  // Bump messageKey whenever index changes manually too
  const goTo = useCallback((idx: number) => {
    setPlaying(false);
    setActiveIndex(idx);
    setMessageKey((k) => k + 1);
  }, []);

  // Auto-scroll transcript row into view
  useEffect(() => {
    if (!transcriptRef.current) return;
    const active = transcriptRef.current.querySelector("[data-current='true']");
    active?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [safeIndex]);

  // ── Derived data ──────────────────────────────────────────────────────────

  const findingsById = useMemo(() => new Map(findings.map((f) => [f.id, f])), [findings]);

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
    for (const m of messages) {
      const k = m.authorAgent.toUpperCase();
      map[k] = (map[k] ?? 0) + 1;
    }
    return map;
  }, [messages]);

  const maxRound    = useMemo(() => Math.max(1, ...messages.map((m) => m.round), 4), [messages]);
  const currentRound = currentMessage?.round ?? 1;

  const unresolvedChallenges = useMemo(
    () => messages.filter(
      (m) => m.messageType.toUpperCase() === "CHALLENGE" && m.resolutionStatus.toUpperCase() === "UNRESOLVED",
    ),
    [messages],
  );
  const resolvedCount = useMemo(
    () => messages.filter((m) => m.resolutionStatus.toUpperCase() === "RESOLVED").length,
    [messages],
  );
  const keyDiscoveries = useMemo(
    () => [...findings].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0)).slice(0, 4),
    [findings],
  );
  const riskFindings = useMemo(
    () => findings.filter((f) => /risk|threat|failure|weakness|skeptic|warning/i.test(f.category)),
    [findings],
  );
  const avgConfidence = useMemo(() => {
    const scored = findings.filter((f) => typeof f.confidence === "number" && f.confidence > 0);
    if (!scored.length) return null;
    return Math.round(scored.reduce((acc, f) => acc + f.confidence, 0) / scored.length * 100);
  }, [findings]);

  const currentEvidence = useMemo(
    () => (currentMessage?.referencedFindings ?? [])
      .map((id) => findingsById.get(id))
      .filter((f): f is Finding => !!f),
    [currentMessage, findingsById],
  );
  const relatedResponses = useMemo(() => {
    if (!currentMessage) return [];
    const author = currentMessage.authorAgent.toUpperCase();
    return messages.filter(
      (m) => m.id !== currentMessage.id && m.round >= currentMessage.round && m.targetAgent?.toUpperCase() === author,
    );
  }, [messages, currentMessage]);

  // ── Progress spring for scrubber ─────────────────────────────────────────
  const rawProgress = visibleMessages.length > 1 ? safeIndex / (visibleMessages.length - 1) : 0;
  const springProgress = useSpring(rawProgress, { stiffness: 120, damping: 20 });
  const scrubberWidth = useTransform(springProgress, [0, 1], ["0%", "100%"]);

  // Author color for active message
  const activeColor = currentMessage ? agentColor(currentMessage.authorAgent.toUpperCase()) : "#FFFFFF";

  // Current agent type for panel accents
  const currentAgent = currentMessage?.authorAgent.toUpperCase() ?? null;

  // ── Ask mutation ─────────────────────────────────────────────────────────
  const askMutation = useMutation({
    mutationFn: async (payload: { prompt: string; mode: ParticipationMode }) => {
      const targetAgent =
        payload.mode === "challenge" && currentMessage
          ? currentMessage.authorAgent.toUpperCase()
          : undefined;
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
        {
          id: `${Date.now()}`,
          mode: vars.mode,
          prompt: vars.prompt,
          targetAgent,
          answer: res.answer,
          suggestions: res.suggestions ?? [],
        },
      ]);
    },
  });

  const submitIntervention = (text?: string) => {
    const q = (text ?? input).trim();
    if (!q || askMutation.isPending) return;
    setInput("");
    askMutation.mutate({ prompt: q, mode });
  };

  const atFinal          = messages.length > 0 && safeIndex >= visibleMessages.length - 1 && !debateActive;
  const councilConcluded = !debateActive && (verdictReady || atFinal);

  // ─── Intro ────────────────────────────────────────────────────────────────
  if (!introDone || messages.length === 0) {
    return (
      <div className="relative flex h-full flex-col items-center justify-center overflow-hidden bg-black px-6">
        {/* Center content */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: ORACLE_EASE }}
          className="relative z-10 flex flex-col items-center text-center"
        >
          {/* ORACLE logo — plain square, no border circle, no glow */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, ease: ORACLE_EASE }}
            className="mb-10"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="ORACLE" className="h-12 w-12 object-contain" draggable={false} />
          </motion.div>

          {/* Serif headline */}
          <motion.h2
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2, ease: ORACLE_EASE }}
            className="font-serif text-[26px] font-normal leading-[1.2] tracking-[-0.01em] text-white"
          >
            The specialists have debated.
          </motion.h2>

          {/* Agent glyphs — staggered fade-in, single row, no pills/borders/labels */}
          {messages.length > 0 && (
            <div className="mt-10 flex items-center justify-center gap-6">
              {participatingAgents.map((a, i) => (
                <motion.div
                  key={a}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.4 + i * 0.1, duration: 0.4, ease: ORACLE_EASE }}
                  style={{ color: agentColor(a) }}
                >
                  <AgentGlyph agentType={a} size={22} completed />
                </motion.div>
              ))}
            </div>
          )}

          {/* "Begin →" text button — fades in last, no border */}
          {messages.length > 0 && (
            <motion.button
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 + participatingAgents.length * 0.1 + 0.3, duration: 0.4 }}
              onClick={() => setIntroDone(true)}
              className="mt-12 text-[14px] text-white/60 transition-colors hover:text-white"
            >
              Begin →
            </motion.button>
          )}

          {/* Loading / empty states */}
          {messages.length === 0 && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4, duration: 0.4 }}
              className="mt-6 font-mono text-[11px] uppercase tracking-[0.2em] text-white/30"
            >
              {analysisActive ? "Assembling positions…" : "No debate recorded"}
            </motion.p>
          )}
        </motion.div>
      </div>
    );
  }

  // ─── Main layout ──────────────────────────────────────────────────────────
  return (
    <div className="flex h-full min-h-0 flex-col bg-black text-white">

      {/* ── Top bar ─────────────────────────────────────────────────────── */}
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-white/[0.06] px-5 py-3 sm:px-7">
        {/* Status — left-aligned, larger/cleaner */}
        <div className="flex min-w-0 items-center gap-3">
          <motion.span
            className="h-2 w-2 shrink-0 rounded-full"
            animate={
              debateActive || playing
                ? { scale: [1, 1.5, 1], opacity: [1, 0.3, 1] }
                : { scale: 1, opacity: 0.4 }
            }
            transition={{ duration: 1.4, repeat: debateActive || playing ? Infinity : 0, ease: "easeInOut" }}
            style={{ background: debateActive || playing ? activeColor : "white" }}
          />
          <span className="text-[13px] font-medium text-white/80">
            {debateActive ? "Live" : playing ? "Playing" : "Archive"}
          </span>
          <span className="hidden h-3.5 w-px bg-white/[0.1] sm:block" />
          <span className="hidden truncate font-mono text-[11px] text-white/35 sm:block">
            {participatingAgents.length} agents · Round {String(currentRound).padStart(2, "0")} / {String(maxRound).padStart(2, "0")}
          </span>
        </div>

        {/* Controls — pill-shaped group */}
        <div className="flex shrink-0 items-center rounded-full border border-white/10 bg-white/5">
          <ControlBtn
            onClick={() => { setActiveIndex(0); setMessageKey((k) => k + 1); setPlaying(true); }}
            title="Replay from start"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </ControlBtn>

          <span className="h-4 w-px bg-white/10" />

          <ControlBtn
            onClick={() => {
              if (!playing && safeIndex >= visibleMessages.length - 1) {
                setActiveIndex(0);
                setMessageKey((k) => k + 1);
              }
              setPlaying((p) => !p);
            }}
          >
            <AnimatePresence mode="wait" initial={false}>
              {playing ? (
                <motion.span
                  key="pause"
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.7, opacity: 0 }}
                  transition={{ duration: 0.14 }}
                >
                  <Pause className="h-3.5 w-3.5" />
                </motion.span>
              ) : (
                <motion.span
                  key="play"
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.7, opacity: 0 }}
                  transition={{ duration: 0.14 }}
                >
                  <Play className="h-3.5 w-3.5" />
                </motion.span>
              )}
            </AnimatePresence>
            <span className="hidden text-[11px] sm:inline">{playing ? "Pause" : "Play"}</span>
          </ControlBtn>

          <span className="h-4 w-px bg-white/10" />

          <ControlBtn
            onClick={() => goTo(Math.max(0, safeIndex - 1))}
            disabled={safeIndex <= 0}
            aria-label="Previous"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </ControlBtn>
          <span className="w-10 text-center font-mono text-[11px] tabular-nums text-white/40">
            {safeIndex + 1}/{visibleMessages.length}
          </span>
          <ControlBtn
            onClick={() => goTo(Math.min(visibleMessages.length - 1, safeIndex + 1))}
            disabled={safeIndex >= visibleMessages.length - 1}
            aria-label="Next"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </ControlBtn>
        </div>
      </div>

      {/* ── Scrubber ─────────────────────────────────────────────────────── */}
      <div
        className="relative w-full shrink-0 cursor-pointer py-3"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const pct  = (e.clientX - rect.left) / rect.width;
          const idx  = Math.round(pct * (visibleMessages.length - 1));
          goTo(Math.max(0, Math.min(visibleMessages.length - 1, idx)));
        }}
        title="Click to scrub"
      >
        {/* Round tick marks above track */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-3">
          {ROUND_META.map((r) => {
            const firstIdx = visibleMessages.findIndex((m) => m.round === r.round);
            if (firstIdx === -1) return null;
            const pct = visibleMessages.length > 1 ? (firstIdx / (visibleMessages.length - 1)) * 100 : 0;
            return (
              <div
                key={r.round}
                className="absolute top-1 h-[6px] w-px bg-white/20"
                style={{ left: `${pct}%` }}
              />
            );
          })}
        </div>
        {/* Track */}
        <div className="relative h-[4px] w-full bg-white/[0.05]">
          <motion.div
            className="h-full origin-left"
            style={{ width: scrubberWidth, background: activeColor }}
          />
          {/* Thumb */}
          <motion.div
            className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border border-black"
            style={{
              left: scrubberWidth,
              background: activeColor,
              x: "-50%",
            }}
          />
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

        {/* LEFT — Council ────────────────────────────────────────────────── */}
        <aside
          className={`flex min-h-0 flex-col border-r border-white/[0.06] bg-[#040404] lg:flex ${
            mobilePanel === "council" ? "flex" : "hidden"
          }`}
        >
          {/* Colored hairline at top in current speaking agent's color */}
          <div
            className="h-[2px] w-full shrink-0"
            style={{ background: currentAgent ? agentColor(currentAgent) : "transparent" }}
          />

          {/* Arena ring — keyed so signal resets on each new message */}
          <div key={`ring-${messageKey}`}>
            <DebateArenaRing
              speakingAgent={currentMessage?.authorAgent ?? null}
              targetAgent={currentMessage?.targetAgent ?? null}
              messageType={currentMessage?.messageType ?? null}
              converged={councilConcluded && !playing}
              onSelectAgent={(a) => {
                setFilterAgent((p) => (p === a ? null : a));
                setActiveIndex(0);
                setMessageKey((k) => k + 1);
              }}
            />
          </div>

          {/* Roster header */}
          <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-2.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/25">Roster</span>
            {filterAgent && (
              <button
                onClick={() => { setFilterAgent(null); setActiveIndex(0); setMessageKey((k) => k + 1); }}
                className="font-mono text-[10px] text-white/35 transition-colors hover:text-white/70"
              >
                Clear
              </button>
            )}
          </div>

          {/* Agent list — single-line items */}
          <div className="flex-1 overflow-y-auto px-3 pb-4">
            {participatingAgents.map((agentType) => {
              const isSpeaking = currentMessage?.authorAgent.toUpperCase() === agentType;
              const isFiltered = filterAgent === agentType;
              const count      = contributionsByAgent[agentType] ?? 0;
              const color      = agentColor(agentType);

              return (
                <motion.button
                  key={agentType}
                  type="button"
                  onClick={() => {
                    setFilterAgent((p) => (p === agentType ? null : agentType));
                    setActiveIndex(0);
                    setMessageKey((k) => k + 1);
                  }}
                  className="group relative flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors"
                  animate={{
                    backgroundColor: isSpeaking
                      ? agentColorAlpha(agentType, 0.08)
                      : isFiltered
                        ? "rgba(255,255,255,0.04)"
                        : "transparent",
                  }}
                  transition={{ duration: 0.25 }}
                >
                  {/* Left color bar */}
                  <motion.span
                    aria-hidden
                    className="absolute inset-y-[6px] left-0 w-[2px] rounded-r-full"
                    animate={{ opacity: isSpeaking ? 1 : isFiltered ? 0.4 : 0, scaleY: isSpeaking ? 1 : 0.5 }}
                    transition={{ duration: 0.2 }}
                    style={{ background: color, transformOrigin: "center" }}
                  />

                  {/* Icon */}
                  <AgentGlyph
                    agentType={agentType}
                    size={18}
                    active={isSpeaking && playing}
                    completed={!isSpeaking && count > 0}
                  />

                  {/* Agent name — single line */}
                  <span
                    className="flex-1 truncate text-[12px] font-medium leading-none"
                    style={{ color: isSpeaking ? color : isFiltered ? agentColorAlpha(agentType, 0.9) : "rgba(255,255,255,0.65)" }}
                  >
                    {AGENT_META[agentType]?.label ?? agentType}
                  </span>

                  {/* Status dot + exchange count */}
                  <div className="flex shrink-0 items-center gap-2">
                    {count > 0 && (
                      <span
                        className="font-mono text-[9.5px] tabular-nums"
                        style={{ color: isSpeaking ? color : "rgba(255,255,255,0.3)" }}
                      >
                        {count}
                      </span>
                    )}
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        background: isSpeaking ? color : "rgba(255,255,255,0.1)",
                      }}
                    />
                  </div>
                </motion.button>
              );
            })}
          </div>
        </aside>

        {/* CENTER — Debate Stage ──────────────────────────────────────────── */}
        <main
          className={`flex min-h-0 flex-col bg-black lg:flex ${
            mobilePanel === "stage" ? "flex" : "hidden"
          }`}
        >
          {/* Round tabs */}
          <div className="flex shrink-0 items-center gap-1 border-b border-white/[0.06] px-6 sm:gap-0 sm:px-8">
            {ROUND_META.map((r) => {
              const active   = currentRound === r.round;
              const hasRound = messages.some((m) => m.round === r.round);
              const roundCount = messages.filter((m) => m.round === r.round).length;
              return (
                <button
                  key={r.round}
                  type="button"
                  disabled={!hasRound}
                  onClick={() => {
                    const idx = visibleMessages.findIndex((m) => m.round === r.round);
                    if (idx !== -1) goTo(idx);
                  }}
                  title={r.desc}
                  className={`relative flex shrink-0 items-center gap-1.5 px-3 py-3 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors sm:px-4 ${
                    active ? "text-white" : hasRound ? "text-white/35 hover:text-white/70" : "cursor-default text-white/15"
                  }`}
                >
                  {r.title}
                  {hasRound && roundCount > 0 && (
                    <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] tabular-nums">
                      {roundCount}
                    </span>
                  )}
                  {active && (
                    <motion.span
                      layoutId="debate-round-line"
                      transition={{ duration: 0.2, ease: ORACLE_EASE }}
                      className="absolute inset-x-0 bottom-0 h-px"
                      style={{ background: activeColor }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Stage */}
          <div className="flex-1 overflow-y-auto">
            <div className="px-6 py-8 lg:px-8 lg:py-10">

              {/* Active argument */}
              <AnimatePresence mode="wait">
                {currentMessage && (
                  <motion.article
                    key={currentMessage.id}
                    initial={{ opacity: 0, y: 14, filter: "blur(2px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -10, filter: "blur(2px)" }}
                    transition={{ duration: 0.3, ease: ORACLE_EASE }}
                    style={{ borderLeft: `3px solid ${agentColor(currentMessage.authorAgent.toUpperCase())}`, paddingLeft: "1.25rem" }}
                  >
                    {/* Speaker header */}
                    <div className="mb-5 flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3">
                        {/* Animated glyph */}
                        <motion.div
                          key={`glyph-${messageKey}`}
                          initial={{ scale: 0.7, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ duration: 0.35, ease: ORACLE_EASE }}
                        >
                          <AgentGlyph
                            agentType={currentMessage.authorAgent.toUpperCase()}
                            size={36}
                            active={playing}
                          />
                        </motion.div>

                        <div>
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <motion.span
                              key={`name-${messageKey}`}
                              initial={{ opacity: 0, x: -4 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ duration: 0.25, delay: 0.08, ease: ORACLE_EASE }}
                              className="text-[15px] font-semibold"
                              style={{ color: activeColor }}
                            >
                              {agentLabel(currentMessage.authorAgent)}
                            </motion.span>

                            {currentMessage.targetAgent && (
                              <motion.span
                                key={`target-${messageKey}`}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ duration: 0.2, delay: 0.18 }}
                                className="flex items-center gap-1.5"
                              >
                                <span className="font-mono text-[11px] text-white/25">→</span>
                                <AgentGlyph
                                  agentType={currentMessage.targetAgent.toUpperCase()}
                                  size={16}
                                  completed
                                />
                                <span
                                  className="text-[13px]"
                                  style={{ color: agentColorAlpha(currentMessage.targetAgent.toUpperCase(), 0.75) }}
                                >
                                  {agentLabel(currentMessage.targetAgent)}
                                </span>
                              </motion.span>
                            )}
                          </div>

                          <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 0.2 }}
                            className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-white/30"
                          >
                            {currentMessage.messageType.toLowerCase()} · Round {currentMessage.round}
                          </motion.div>
                        </div>
                      </div>

                      {/* Resolution */}
                      <span
                        className={`mt-1 flex shrink-0 items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                          currentMessage.resolutionStatus.toUpperCase() === "RESOLVED"
                            ? "text-white/50"
                            : "text-white/18"
                        }`}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            background:
                              currentMessage.resolutionStatus.toUpperCase() === "RESOLVED"
                                ? "rgba(255,255,255,0.5)"
                                : "rgba(255,255,255,0.12)",
                          }}
                        />
                        {currentMessage.resolutionStatus.toLowerCase()}
                      </span>
                    </div>

                    {/* Body — typewriter during playback */}
                    <motion.div
                      key={`body-${messageKey}`}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: 0.25, duration: 0.2 }}
                    >
                      <TypewriterText
                        text={currentMessage.content}
                        playing={playing}
                        color={activeColor}
                      />
                    </motion.div>

                    {/* Evidence */}
                    {currentEvidence.length > 0 && (
                      <motion.div
                        className="mt-7"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.4, duration: 0.3 }}
                      >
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
                                    <ChevronDown
                                      className={`h-3.5 w-3.5 text-white/30 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                                    />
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
                      </motion.div>
                    )}

                    {/* Linked replies */}
                    {relatedResponses.length > 0 && (
                      <motion.div
                        className="mt-7"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.5, duration: 0.3 }}
                      >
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
                                if (idx !== -1) goTo(idx);
                              }}
                              className="group flex w-full items-start gap-3 border-l border-white/10 py-1 pl-4 text-left transition-all hover:border-white/40"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="text-[12px] font-medium text-white/60 group-hover:text-white">
                                  {agentLabel(resp.authorAgent)}
                                </span>
                                <span className="ml-2 font-mono text-[10px] capitalize text-white/25">
                                  {resp.messageType.toLowerCase()}
                                </span>
                                <p className="mt-0.5 line-clamp-1 text-[12px] text-white/40">
                                  {resp.content}
                                </p>
                              </div>
                              <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-white/20 transition group-hover:text-white/60" />
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </motion.article>
                )}
              </AnimatePresence>

              {/* Interventions */}
              {interventions.length > 0 && (
                <section className="mt-10 space-y-6 border-t border-white/[0.06] pt-8">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/25">Your interventions</p>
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
                      <p className="mt-1.5 text-[13.5px] font-semibold text-white">{item.prompt}</p>
                      <p className="mt-2.5 text-[13.5px] leading-relaxed text-white/65">{item.answer}</p>
                      {item.suggestions.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-3">
                          {item.suggestions.map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => submitIntervention(s)}
                              className="text-[12px] text-white/40 underline decoration-white/15 underline-offset-4 transition hover:text-white/80"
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
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/25">Transcript</p>
                  <span className="font-mono text-[10px] text-white/20">{visibleMessages.length} exchanges</span>
                </div>
                <div ref={transcriptRef}>
                  {visibleMessages.map((m, idx) => (
                    <div key={m.id} data-current={currentMessage?.id === m.id ? "true" : undefined}>
                      <TranscriptRow
                        m={m}
                        isCurrent={currentMessage?.id === m.id}
                        isPlaying={playing}
                        onClick={() => goTo(idx)}
                      />
                    </div>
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

          {/* Participation bar */}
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

        {/* RIGHT — Brief ──────────────────────────────────────────────────── */}
        <aside
          className={`flex min-h-0 flex-col border-l border-white/[0.06] bg-[#040404] lg:flex ${
            mobilePanel === "brief" ? "flex" : "hidden"
          }`}
        >
          <div className="flex-1 overflow-y-auto">
            {/* Section: Session brief / metrics */}
            <div className="px-5 pb-5 pt-5">
              <p className="mb-4 text-[10px] uppercase tracking-widest text-white/30">Session</p>
              <div className="grid grid-cols-3 gap-3">
                <Metric value={avgConfidence !== null ? `${avgConfidence}%` : "—"} label="Evidence" />
                <Metric value={resolvedCount}                label="Resolved" />
                <Metric value={unresolvedChallenges.length} label="Open" />
              </div>
              <div className="mt-4 h-px w-full overflow-hidden bg-white/[0.07]">
                <motion.div
                  className="h-full"
                  animate={{ width: `${avgConfidence ?? 0}%` }}
                  transition={{ duration: 1, ease: ORACLE_EASE }}
                  style={{ background: currentAgent ? agentColor(currentAgent) : activeColor }}
                />
              </div>
            </div>

            {/* Section: Open challenges */}
            <div className="px-5 pb-5">
              <div className="border-t border-white/10 pb-3 pt-5">
                <p className="text-[10px] uppercase tracking-widest text-white/30">
                  Open challenges · {unresolvedChallenges.length}
                </p>
              </div>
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
                        if (idx !== -1) { goTo(idx); setMobilePanel("stage"); }
                      }}
                      className="group w-full text-left"
                    >
                      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/30 group-hover:text-white/55"
                        style={{ color: agentColorAlpha(c.authorAgent.toUpperCase(), 0.5) }}
                      >
                        {agentLabel(c.authorAgent)}
                        {c.targetAgent ? ` → ${agentLabel(c.targetAgent)}` : ""}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-white/55 group-hover:text-white/80">
                        {c.content}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Section: Key discoveries */}
            {keyDiscoveries.length > 0 && (
              <div className="px-5 pb-5">
                <div className="border-t border-white/10 pb-3 pt-5">
                  <p className="text-[10px] uppercase tracking-widest text-white/30">Key discoveries</p>
                </div>
                <div className="space-y-3">
                  {keyDiscoveries.map((f) => (
                    <div key={f.id}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[12.5px] font-medium leading-snug text-white/75">{f.title}</span>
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

            {/* Risks */}
            {riskFindings.length > 0 && (
              <div className="px-5 pb-5">
                <div className="border-t border-white/10 pb-3 pt-5">
                  <p className="text-[10px] uppercase tracking-widest text-white/30">Risks · {riskFindings.length}</p>
                </div>
                <div className="space-y-3">
                  {riskFindings.slice(0, 3).map((r) => (
                    <div key={r.id}>
                      <p className="text-[12.5px] font-medium text-white/75">{r.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-white/40">{r.description}</p>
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

// ─── Helpers ──────────────────────────────────────────────────────────────────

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
      <span className="block font-mono text-[20px] font-light tabular-nums leading-none text-white">{value}</span>
      <span className="mt-1 block font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/30">{label}</span>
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
