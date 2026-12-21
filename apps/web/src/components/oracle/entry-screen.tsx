"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type KeyboardEvent } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useAuth } from "@/lib/auth";
import { api, ApiError } from "@/lib/api";
import { AgentGlyph } from "./agent-glyph";
import { ORACLE_EASE } from "./motion-primitives";
import { ArrowRight, Loader2 } from "lucide-react";

const EXAMPLES = [
  "Should I launch my startup now or wait?",
  "Should we expand into another market?",
  "Is this business model sustainable?",
  "Should I change my product strategy?",
];

const AGENTS: [string, string][] = [
  ["STRATEGIST", "Strategist"],
  ["SKEPTIC", "Skeptic"],
  ["RED_TEAM", "Red Team"],
  ["RESEARCHER", "Researcher"],
  ["ADVOCATE", "Advocate"],
  ["SIMULATOR", "Simulator"],
  ["JUDGE", "Judge"],
];

interface Draft {
  raw: string;
  title: string;
  objective: string;
  category?: string;
  assumptions: string[];
  clarifyingQuestions: string[];
}

export function EntryScreen() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [activating, setActivating] = useState(false);
  const [interpreting, setInterpreting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 68), 240)}px`;
  };

  const applyExample = (text: string) => {
    setValue(text);
    setError(null);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(text.length, text.length);
      }
      resize();
    });
  };

  const interpret = async (rawInput?: string) => {
    const trimmed = (rawInput ?? value).trim();
    if (trimmed.length < 10) {
      setError("Describe the decision in at least a sentence.");
      return;
    }
    setError(null);
    setInterpreting(true);

    // LLM interpretation — falls back to local parsing when unavailable
    // (offline, mock without fixture, or signed-out 401).
    try {
      const result = await api.post<{
        title: string;
        objective: string;
        category?: string;
        assumptions: string[];
        clarifyingQuestions: string[];
      }>("/decisions/interpret", { text: trimmed });
      setDraft({
        raw: trimmed,
        title: result.title || fallbackTitle(trimmed),
        objective: result.objective || trimmed,
        category: result.category,
        assumptions: result.assumptions ?? [],
        clarifyingQuestions: result.clarifyingQuestions ?? [],
      });
    } catch {
      setDraft({
        raw: trimmed,
        title: fallbackTitle(trimmed),
        objective: trimmed,
        assumptions: [],
        clarifyingQuestions: [],
      });
    } finally {
      setInterpreting(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      interpret();
    }
  };

  const confirm = async () => {
    if (!draft) return;
    if (!user) {
      router.push("/login");
      return;
    }
    setActivating(true);
    setError(null);
    try {
      const VALID_CATEGORIES = [
        "business", "career", "finance", "health",
        "education", "technology", "personal", "other",
      ];
      const decision = await api.post<{ id: string }>("/decisions", {
        title: draft.title,
        description: draft.raw,
        objective: draft.objective,
        ...(draft.category && VALID_CATEGORIES.includes(draft.category)
          ? { category: draft.category }
          : {}),
        ...(draft.assumptions.length > 0 ? { constraints: draft.assumptions } : {}),
      });
      const analysis = await api.post<{ id: string }>("/analyses", {
        decisionId: decision.id,
      });
      await api.post(`/analyses/${analysis.id}/start`);
      await new Promise((r) => setTimeout(r, 480));
      router.push(`/app/analysis/${analysis.id}`);
    } catch (e) {
      setError(describeError(e));
      setActivating(false);
    }
  };

  const canSubmit = value.trim().length > 0 && !loading && !interpreting;

  return (
    <main className="relative flex flex-1 flex-col items-center justify-center bg-black px-6 pb-24 pt-8 sm:px-10">
      {/* Scan line on activation */}
      <AnimatePresence>
        {(draft || activating) && (
          <motion.div
            key={activating ? "sweep-activate" : "sweep-lock"}
            aria-hidden
            className="pointer-events-none fixed inset-x-0 top-0 z-30 h-px bg-white/50"
            initial={{ y: "-10vh", opacity: 0 }}
            animate={{ y: "105vh", opacity: [0, 0.6, 0.6, 0] }}
            transition={{ duration: activating ? 0.65 : 0.8, ease: ORACLE_EASE }}
          />
        )}
      </AnimatePresence>

      <div className="w-full max-w-[720px]">
        <AnimatePresence mode="wait">

          {/* ── COMPOSE STATE ── */}
          {!draft && (
            <motion.div
              key="compose"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35, ease: ORACLE_EASE }}
            >
              {/* Hero heading */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: focused ? 0.3 : 1, y: 0 }}
                transition={{ duration: 0.5, ease: ORACLE_EASE }}
                className="mb-10"
              >
                <p className="mb-4 font-mono text-[10px] uppercase tracking-[0.24em] text-white/35">
                  Decision Intelligence
                </p>
                <h1 className="font-serif text-[clamp(2.6rem,6.5vw,4.6rem)] font-normal leading-[1.0] tracking-[-0.025em] text-white">
                  Every decision<br />creates a future.
                </h1>
                <p className="mt-5 max-w-md text-[15px] leading-relaxed text-white/40">
                  Describe what you&apos;re weighing. A network of specialized agents will
                  investigate, debate, and explore possibilities before you commit.
                </p>
              </motion.div>

              {/* Brand mark */}
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.15, duration: 0.55, ease: ORACLE_EASE }}
                className="mb-10 flex justify-center"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo.png"
                  alt="ORACLE"
                  className="h-56 w-56 rounded-[2rem] object-contain sm:h-64 sm:w-64"
                  draggable={false}
                />
              </motion.div>

              {/* Input surface */}
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1, duration: 0.4, ease: ORACLE_EASE }}
                className={`rounded-xl border transition-colors duration-200 ${
                  focused
                    ? "border-white/15 bg-white/[0.04]"
                    : "border-white/[0.07] bg-white/[0.02] hover:border-white/10"
                }`}
              >
                <textarea
                  ref={textareaRef}
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    resize();
                  }}
                  onKeyDown={onKeyDown}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  placeholder="What decision are you trying to make?"
                  autoFocus
                  rows={2}
                  style={{ minHeight: 68 }}
                  className="w-full resize-none bg-transparent px-5 pb-2 pt-5 text-[16px] leading-relaxed tracking-[-0.01em] text-white placeholder:text-white/25 focus:outline-none"
                />

                <div className="flex items-center justify-between px-4 pb-3.5 pt-1">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/20">
                    {focused ? "Enter to investigate · Shift+Enter new line" : "Enter to investigate"}
                  </span>
                  <button
                    type="button"
                    onClick={() => void interpret()}
                    disabled={!canSubmit}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 font-mono text-[11px] tracking-[0.08em] transition-all duration-150 ${
                      canSubmit
                        ? "bg-white text-black hover:bg-white/90"
                        : "cursor-not-allowed bg-white/8 text-white/25"
                    }`}
                  >
                    {loading || interpreting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <>Investigate</>
                    )}
                  </button>
                </div>
              </motion.div>

              {error && (
                <p className="mt-3 font-mono text-[11px] text-white/50">{error}</p>
              )}

              {/* Example prompts */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: focused ? 0 : 1 }}
                transition={{ duration: 0.3, ease: ORACLE_EASE }}
                className="mt-8 flex flex-col gap-0"
              >
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => applyExample(example)}
                    className="group flex items-center justify-between border-t border-white/[0.05] py-3 text-left text-[13px] text-white/35 transition-colors duration-150 hover:text-white/70"
                  >
                    <span>{example}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-60" />
                  </button>
                ))}
                <div className="border-t border-white/[0.05]" />
              </motion.div>

              {!user && !loading && (
                <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.14em] text-white/20">
                  You&apos;ll be asked to sign in before the investigation starts.
                </p>
              )}
            </motion.div>
          )}

          {/* ── CONFIRM STATE ── */}
          {draft && !activating && (
            <motion.div
              key="confirm"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.38, ease: ORACLE_EASE }}
              className="space-y-10"
            >
              {/* Decision title */}
              <div>
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.24em] text-white/35">
                  Decision locked
                </p>
                <h2 className="font-serif text-[clamp(2rem,4.5vw,3rem)] font-normal leading-[1.08] tracking-[-0.02em] text-white">
                  {draft.title}
                </h2>
                {draft.raw !== draft.title && (
                  <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-white/45">
                    {draft.raw}
                  </p>
                )}
                {draft.objective !== draft.raw && (
                  <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-white/60">
                    {draft.objective}
                  </p>
                )}
              </div>

              {/* Assumptions surfaced by interpretation */}
              {draft.assumptions.length > 0 && (
                <div>
                  <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-white/25">
                    Assumptions ORACLE is making
                  </p>
                  <ul className="space-y-1.5">
                    {draft.assumptions.map((a, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-[13px] text-white/55">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rotate-45 bg-white/40" />
                        {a}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Optional clarifying questions */}
              {draft.clarifyingQuestions.length > 0 && (
                <div>
                  <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-white/25">
                    Worth knowing (optional)
                  </p>
                  <ul className="space-y-1.5">
                    {draft.clarifyingQuestions.map((q, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-[13px] text-white/55">
                        <span className="mt-0.5 font-mono text-[10px] text-white/30">?</span>
                        {q}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] text-white/30">
                    Agents will proceed with stated assumptions — you can refine details with
                    ORACLE after the verdict.
                  </p>
                </div>
              )}

              {/* Agent roster */}
              <div>
                <p className="mb-4 font-mono text-[10px] uppercase tracking-[0.18em] text-white/25">
                  Seven agents ready
                </p>
                <div className="flex flex-wrap gap-x-6 gap-y-3">
                  {AGENTS.map(([key, label], i) => (
                    <motion.div
                      key={key}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: 0.04 + i * 0.04, duration: 0.25, ease: ORACLE_EASE }}
                      className="flex items-center gap-2"
                    >
                      <AgentGlyph agentType={key} size={22} completed />
                      <span className="font-mono text-[11px] tracking-[0.06em] text-white/50">
                        {label}
                      </span>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* CTA */}
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void confirm()}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 font-mono text-[12px] tracking-[0.08em] text-black transition-opacity hover:opacity-90"
                >
                  Start investigation
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => { setDraft(null); setError(null); }}
                  className="rounded-lg border border-white/10 px-5 py-2.5 font-mono text-[12px] tracking-[0.08em] text-white/50 transition-colors hover:border-white/20 hover:text-white/80"
                >
                  Edit
                </button>
              </div>

              {error && (
                <p className="font-mono text-[11px] text-white/50">{error}</p>
              )}
            </motion.div>
          )}

          {/* ── ACTIVATING STATE ── */}
          {draft && activating && (
            <motion.div
              key="activating"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3, ease: ORACLE_EASE }}
              className="flex flex-col items-center py-20 text-center"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="ORACLE"
                className="h-28 w-28 rounded-3xl object-contain"
                draggable={false}
              />
              <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.24em] text-white/40">
                Activating network
              </p>
              <p className="mt-4 max-w-md font-serif text-[1.6rem] leading-snug tracking-[-0.015em] text-white">
                {draft.title}
              </p>
            </motion.div>
          )}

        </AnimatePresence>
      </div>
    </main>
  );
}

function fallbackTitle(text: string): string {
  const firstLine = text.split("\n")[0].trim();
  return firstLine.length > 3 && firstLine.length <= 96
    ? firstLine
    : `${firstLine.slice(0, 88)}${firstLine.length > 88 ? "…" : ""}`;
}

function describeError(e: unknown): string {
  if (e instanceof ApiError) {
    const issues = (e.body as { issues?: { path: string; message: string }[] } | undefined)?.issues;
    if (issues && issues.length > 0) {
      return issues.map((i) => `${i.path || "input"}: ${i.message}`).join("; ");
    }
    return e.message;
  }
  return e instanceof Error ? e.message : "Something went wrong";
}
