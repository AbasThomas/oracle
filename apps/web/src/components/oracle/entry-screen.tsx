"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { agentColor } from "@/lib/agent-colors";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ANALYSIS_LIST_KEY, statusLabel, type AnalysisListResponse } from "@/lib/analysis-list";
import { displayDecisionTitle, timeAgo } from "@/lib/oracle";
import { PENDING_DECISION_KEY } from "@/lib/pending-decision";
import { ASKING } from "@/lib/oracle-lines";
import { useSound } from "@/lib/sound";
import { prefersListening, warmVoicesFromClick } from "@/lib/voice-session";
import { SPECIALISTS } from "./landing-data";
import { Typed } from "./landing-host";
import { ORACLE_EASE } from "./motion-primitives";
import { OracleRoom, type RoomPhase } from "./oracle-room";
import { TopBar } from "./top-bar";
import styles from "./entry-screen.module.css";

const EXAMPLES = [
  "Should I launch now or wait six months?",
  "Should we expand into another market?",
  "Should I take the job or stay where I am?",
];

const VALID_CATEGORIES = ["business", "career", "finance", "health", "education", "technology", "personal", "other"];

interface Interpretation {
  title: string;
  objective: string;
  category?: string;
  assumptions: string[];
  clarifyingQuestions: string[];
}

interface Draft extends Interpretation {
  raw: string;
}

type Phase = "ask" | "reading" | "questions" | "review" | "starting";

/** How long the curtain takes to close over the page. */
const CURTAIN_MS = 1250;

const swap = {
  initial: { opacity: 0, y: 36 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -24 },
  transition: { duration: 0.42, ease: ORACLE_EASE },
};

/** What ORACLE says while someone is still typing. */
function listeningLine(text: string, name: string | null, returning: boolean): string {
  const n = text.trim().length;
  if (n === 0) return (returning ? ASKING.helloAgain : ASKING.hello).replace("Hii!", `Hii${name ? ` ${name}` : ""}!`);
  if (n < 18) return ASKING.few;
  if (n < 55) return ASKING.some;
  if (n < 120) return ASKING.more;
  return ASKING.plenty;
}

export function EntryScreen() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [value, setValue] = useState("");
  const [phase, setPhase] = useState<Phase>("ask");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [at, setAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const resumeRef = useRef(false);

  const { data: list, isError: listFailed } = useQuery({
    queryKey: [...ANALYSIS_LIST_KEY, "recent"],
    queryFn: () => api.get<AnalysisListResponse>("/analyses?pageSize=4"),
    enabled: !!user,
  });
  const recent = list?.items ?? [];

  const interpret = async (input: string) => {
    const raw = input.trim();
    if (raw.length < 10) {
      setError(ASKING.short);
      return;
    }
    setError(null);
    setPhase("reading");
    // Falls back to the person's own words when interpretation is unavailable
    // (offline or signed out).
    let next: Draft = { raw, title: fallbackTitle(raw), objective: raw.slice(0, 2000), assumptions: [], clarifyingQuestions: [] };
    try {
      const result = await api.post<Interpretation>("/decisions/interpret", { text: raw });
      next = {
        raw,
        title: result.title || next.title,
        objective: result.objective || next.objective,
        category: result.category,
        assumptions: result.assumptions ?? [],
        clarifyingQuestions: result.clarifyingQuestions ?? [],
      };
    } catch {
      // Their own words are enough to go on.
    }
    setDraft(next);
    setAnswers({});
    setAt(0);
    setPhase(next.clarifyingQuestions.length > 0 ? "questions" : "review");
  };

  // Arriving with a question already typed, from the front page or from signing in.
  useEffect(() => {
    const pending = sessionStorage.getItem(PENDING_DECISION_KEY);
    if (!pending) return;
    setValue(pending);
    resumeRef.current = true;
  }, []);
  useEffect(() => {
    if (!user || !resumeRef.current) return;
    resumeRef.current = false;
    const pending = sessionStorage.getItem(PENDING_DECISION_KEY);
    sessionStorage.removeItem(PENDING_DECISION_KEY);
    if (pending) void interpret(pending);
  }, [user]);

  const start = async () => {
    if (!draft) return;
    if (!user) {
      sessionStorage.setItem(PENDING_DECISION_KEY, draft.raw);
      router.push("/login");
      return;
    }
    warmVoicesFromClick();
    setPhase("starting");
    setError(null);
    try {
      const answered = draft.clarifyingQuestions.filter((q) => answers[q]?.trim()).map((q) => `${q}\n${answers[q].trim()}`);
      const closed = new Promise((resolve) => setTimeout(resolve, CURTAIN_MS + 500));
      const decision = await api.post<{ id: string }>("/decisions", {
        title: draft.title,
        description: [draft.raw, ...answered].join("\n\n").slice(0, 10_000),
        objective: draft.objective,
        ...(draft.category && VALID_CATEGORIES.includes(draft.category) ? { category: draft.category } : {}),
        ...(draft.assumptions.length > 0 ? { constraints: draft.assumptions } : {}),
      });
      const analysis = await api.post<{ id: string }>("/analyses", { decisionId: decision.id });
      await api.post(`/analyses/${analysis.id}/start`);
      await closed; // let the curtain close first
      router.push(`/app/analysis/${analysis.id}`);
    } catch (e) {
      setError(describeError(e));
      setPhase("review");
    }
  };

  const restart = () => {
    setPhase("ask");
    setDraft(null);
    setError(null);
  };

  const room: Record<Phase, RoomPhase> = { ask: "listening", reading: "reading", questions: "asking", review: "assembled", starting: "convening" };
  const answer = draft ? (answers[draft.clarifyingQuestions[at]] ?? "") : "";
  const bright = phase === "questions" || phase === "review" || phase === "starting";
  const name = user?.name?.split(" ")[0] ?? null;
  // Not knowing the past only changes the greeting, so it never holds anyone up.
  const ready = !loading && (!user || !!list || listFailed);

  // ORACLE only writes here; it does not speak.
  const sound = useSound();
  useEffect(() => {
    if (!sound) return;
    // Someone who listens to investigations will need the voices next, so start now.
    if (prefersListening()) warmVoicesFromClick();
  }, [sound]);

  return (
    <div className={styles.screen} data-tone={bright ? "bright" : "dark"} data-phase={phase}>
      <span aria-hidden className={styles.flood} />
      <TopBar tone={bright ? "dark" : "light"} />
      <main className={styles.table}>
        <div className={styles.seatRoom}>
          <OracleRoom phase={room[phase]} text={phase === "questions" ? answer : value} />
        </div>

        <div className={styles.talk}>
          <AnimatePresence mode="wait" initial={false}>
            {phase === "ask" || phase === "reading" ? (
              <motion.div key="ask" {...swap}>
                <Ask
                  value={value}
                  busy={phase === "reading"}
                  says={ready ? (phase === "reading" ? ASKING.reading : listeningLine(value, name, recent.length > 0)) : ""}
                  error={error}
                  onChange={(next) => {
                    setValue(next);
                    setError(null);
                  }}
                  onSubmit={() => void interpret(value)}
                />
              </motion.div>
            ) : phase === "questions" && draft ? (
              <motion.div key={`question-${at}`} {...swap}>
                <Question
                  text={draft.clarifyingQuestions[at]}
                  value={answer}
                  position={at + 1}
                  total={draft.clarifyingQuestions.length}
                  onChange={(a) => setAnswers((prev) => ({ ...prev, [draft.clarifyingQuestions[at]]: a }))}
                  onNext={() => (at + 1 < draft.clarifyingQuestions.length ? setAt(at + 1) : setPhase("review"))}
                  onBack={() => (at > 0 ? setAt(at - 1) : restart())}
                  onSkipAll={() => setPhase("review")}
                />
              </motion.div>
            ) : draft ? (
              <motion.div key="review" {...swap}>
                <Review
                  draft={draft}
                  answered={draft.clarifyingQuestions.filter((q) => answers[q]?.trim()).length}
                  signedIn={!!user}
                  error={error}
                  onRemoveAssumption={(text) => setDraft({ ...draft, assumptions: draft.assumptions.filter((a) => a !== text) })}
                  onStart={() => void start()}
                  onQuestions={() => {
                    setAt(0);
                    setPhase("questions");
                  }}
                  onEdit={restart}
                />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </main>

      {phase === "ask" && ready && value === "" && (
        <Shelf title={recent.length > 0 ? "Where we left off" : "Or borrow one of these"}>
          {recent.length > 0
            ? recent.map((a) => (
                <Link key={a.id} href={`/app/analysis/${a.id}`}>
                  <span>{a.decision ? displayDecisionTitle(a.decision.title) : "Untitled decision"}</span>
                  <span>
                    {statusLabel(a.status)}, {timeAgo(a.createdAt)}
                    <ArrowUpRight aria-hidden className="h-5 w-5" />
                  </span>
                </Link>
              ))
            : EXAMPLES.map((text) => (
                <button key={text} type="button" onClick={() => setValue(text)}>
                  <span>{text}</span>
                </button>
              ))}
          {(list?.total ?? 0) > recent.length && (
            <Link href="/app/history">
              <span>See all {list?.total}</span>
            </Link>
          )}
        </Shelf>
      )}

      <div aria-hidden className={styles.curtain}>
        {SPECIALISTS.map(({ id }, i) => (
          <span key={id} style={{ background: agentColor(id), "--i": i } as CSSProperties} />
        ))}
      </div>
      {phase === "starting" && draft && (
        <p role="status" className={styles.letIn}>
          <Typed text={ASKING.starting} speed={40} />
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function useGrowing(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Grow with the text, including when the type size or the window changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "0px";
      el.style.height = `${el.scrollHeight + 1}px`;
    };
    fit();
    void document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  // Ready to type on a computer. On a phone this would throw up the keyboard.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) ref.current?.focus({ preventScroll: true });
  }, []);
  return ref;
}

const onEnter = (act: () => void) => (e: KeyboardEvent<HTMLTextAreaElement>) => {
  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
    e.preventDefault();
    act();
  }
};

function Ask({
  value,
  busy,
  says,
  error,
  onChange,
  onSubmit,
}: {
  value: string;
  busy: boolean;
  says: string;
  error: string | null;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const id = useId();
  const ref = useGrowing(value);

  // Picking an example fills the field; put the cursor at its end.
  const typed = useRef(value);
  useEffect(() => {
    if (value !== typed.current) {
      typed.current = value;
      ref.current?.focus();
      ref.current?.setSelectionRange(value.length, value.length);
    }
  }, [value, ref]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <h1 className="sr-only">
        <label htmlFor={id}>What are you deciding?</label>
      </h1>
      <p className={styles.says} role={error ? "alert" : "status"}>
        <Typed key={error ?? says} text={error ?? says} speed={24} />
      </p>
      <textarea
        ref={ref}
        id={id}
        rows={1}
        maxLength={8000}
        value={value}
        readOnly={busy}
        placeholder="Should I…"
        aria-invalid={!!error}
        onChange={(e) => {
          typed.current = e.target.value;
          onChange(e.target.value);
        }}
        onKeyDown={onEnter(() => !busy && onSubmit())}
        className={`${styles.question} ${styles.field} ${scaleFor(value)}`}
      />
      <div className={styles.actions} data-on={value.trim() !== "" || undefined}>
        <button type="submit" disabled={busy || value.trim() === ""} className={styles.pill}>
          {busy ? "Reading" : "Tell ORACLE"}
        </button>
      </div>
    </form>
  );
}

/** One thing at a time, the way a person would ask. */
function Question({
  text,
  value,
  position,
  total,
  onChange,
  onNext,
  onBack,
  onSkipAll,
}: {
  text: string;
  value: string;
  position: number;
  total: number;
  onChange: (value: string) => void;
  onNext: () => void;
  onBack: () => void;
  onSkipAll: () => void;
}) {
  const id = useId();
  const ref = useGrowing(value);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onNext();
      }}
    >
      <p className={styles.count}>
        {total === 1 ? "One thing I need to know" : position === 1 ? `${["", "One", "Two", "Three", "Four", "Five"][total] ?? total} quick things` : position === total ? "Last one" : `${total - position + 1} to go`}
      </p>
      <h1 className={`${styles.question} ${text.length <= 60 ? styles.medium : styles.long2}`}>
        <label htmlFor={id}>
          <Typed text={text} speed={16} />
        </label>
      </h1>
      <textarea
        ref={ref}
        id={id}
        rows={1}
        maxLength={400}
        value={value}
        placeholder="Your answer"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onEnter(onNext)}
        className={`${styles.field} ${styles.reply}`}
      />
      <div className={styles.actions} data-on>
        <button type="submit" className={styles.pill}>
          {value.trim() ? (position === total ? "Done" : "Next") : "Not sure"}
        </button>
        <button type="button" onClick={onBack} className={styles.plain}>
          Back
        </button>
        {position < total && (
          <button type="button" onClick={onSkipAll} className={styles.plain}>
            Skip the rest
          </button>
        )}
      </div>
    </form>
  );
}

function Review({
  draft,
  answered,
  signedIn,
  error,
  onRemoveAssumption,
  onStart,
  onQuestions,
  onEdit,
}: {
  draft: Draft;
  answered: number;
  signedIn: boolean;
  error: string | null;
  onRemoveAssumption: (text: string) => void;
  onStart: () => void;
  onQuestions: () => void;
  onEdit: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus({ preventScroll: true }), []);
  const line = useMemo(() => (answered > 0 ? ASKING.reviewAnswered : ASKING.review), [answered]);

  return (
    <div>
      <p className={styles.says}>
        <Typed text={line} speed={22} />
      </p>
      <h1 ref={headingRef} tabIndex={-1} className={`${styles.question} ${scaleFor(draft.title)} outline-none`}>
        {draft.title}
      </h1>
      {draft.objective !== draft.raw && <p className={styles.objective}>{draft.objective}</p>}

      {draft.assumptions.length > 0 && (
        <section className={styles.assuming}>
          <h2>I&apos;m assuming</h2>
          <ul>
            <AnimatePresence initial={false}>
              {draft.assumptions.map((text) => (
                <motion.li key={text} exit={{ height: 0, opacity: 0, x: 60 }} transition={{ duration: 0.3, ease: ORACLE_EASE }}>
                  <span>{text}</span>
                  <button type="button" onClick={() => onRemoveAssumption(text)} aria-label={`Not true: ${text}`}>
                    Not true
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}

      {error && (
        <p role="alert" className={styles.problem}>
          {error}
        </p>
      )}
      <div className={styles.actions} data-on>
        <button type="button" onClick={onStart} className={styles.pill}>
          {signedIn ? "Let them in" : "Sign in to continue"}
        </button>
        <button type="button" onClick={onEdit} className={styles.plain}>
          Change the question
        </button>
        {draft.clarifyingQuestions.length > answered && (
          <button type="button" onClick={onQuestions} className={styles.plain}>
            Answer {answered > 0 ? "the rest" : "your questions"}
          </button>
        )}
      </div>
    </div>
  );
}

function Shelf({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.shelf}>
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

function scaleFor(text: string): string {
  if (text.length <= 44) return styles.short;
  if (text.length <= 130) return styles.medium;
  return styles.long;
}

function fallbackTitle(text: string): string {
  const firstLine = text.split("\n")[0].trim();
  // The API needs at least three characters, so a tiny first line isn't a title.
  const source = firstLine.length >= 3 ? firstLine : text.replace(/\s+/g, " ");
  return source.length <= 96 ? source : `${source.slice(0, 88).trimEnd()}…`;
}

function describeError(e: unknown): string {
  if (e instanceof ApiError) {
    const issues = (e.body as { issues?: { path: string; message: string }[] } | undefined)?.issues;
    if (issues && issues.length > 0) {
      return issues.map((i) => `${i.path || "input"}: ${i.message}`).join("; ");
    }
    return e.message;
  }
  return "The investigation couldn't start. Check your connection and try again.";
}
