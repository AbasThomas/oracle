"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowUp, Loader2, Play, X } from "lucide-react";
import { agentColor } from "@/lib/agent-colors";
import { api } from "@/lib/api";
import {
  agentLabel,
  debateUtterances,
  displayText,
  type DebateLine,
  type DebateScript,
} from "@/lib/narration";
import type { ChatResponse, Finding } from "@/lib/oracle";
import type { AgentOrbState } from "@/lib/orb-agents";
import type { VoiceSession } from "@/lib/voice-session";
import { FindingRow } from "./investigate-rail";
import { RoundTable } from "./roundtable";

interface Props {
  analysisId: string;
  script: DebateScript;
  findings: Finding[];
  /** The specialists are still exchanging messages. */
  live: boolean;
  complete: boolean;
  voice: VoiceSession;
  onProceed: () => void;
}

export function DebateView({ analysisId, script, findings, live, complete, voice, onProceed }: Props) {
  const { state, play, playFrom } = voice;
  const [picked, setPicked] = useState<string | null>(null);
  const [challenging, setChallenging] = useState<DebateLine | null>(null);

  const spokenId = state.stage === "DEBATE" ? (state.currentUtterance?.id ?? null) : null;
  useEffect(() => {
    if (spokenId) setPicked(spokenId);
  }, [spokenId]);

  const focus = script.lines.find((l) => l.id === (spokenId ?? picked)) ?? null;
  const audible = state.isPlaying && !!spokenId;
  const waiting = !spokenId && live ? script.awaiting : null;

  const stateOf = (agent: string): AgentOrbState => {
    if (focus?.speaker === agent) {
      if (audible) return focus.kind === "challenge" ? "challenging" : "speaking";
      return "completed";
    }
    if (waiting === agent) return "thinking";
    return audible ? "listening" : "completed";
  };

  const listenFrom = (id: string) => playFrom(id, debateUtterances(script.lines));
  const notStarted = !spokenId && !state.hasSpoken && !picked;

  return (
    <div className="grid h-full min-h-0 grid-rows-[minmax(200px,31%)_minmax(0,1fr)] md:grid-rows-[minmax(260px,42%)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_440px] lg:grid-rows-1">
      <section aria-label="Round table" className="min-h-0 p-3 lg:p-6">
        <RoundTable
          speaker={focus?.speaker ?? null}
          target={focus?.target ?? null}
          audible={audible}
          stateOf={stateOf}
        >
          {script.lines.length === 0 ? (
            <Caption title={live ? "The specialists are taking their seats" : "No debate was recorded"}>
              {live
                ? "The first challenge arrives in a moment."
                : "This analysis had no findings to argue about, or it was stopped early."}
            </Caption>
          ) : waiting && !audible && !notStarted ? (
            <Caption title={`${agentLabel(waiting)} is preparing an answer`} color={agentColor(waiting)} />
          ) : focus ? (
            <Caption
              title={`${agentLabel(focus.speaker)} ${describe(focus)}`}
              color={agentColor(focus.speaker)}
            >
              {focus.text}
            </Caption>
          ) : (
            <>
              <Caption title="The table is ready">Hear them argue it out, or read along.</Caption>
              <button
                type="button"
                onClick={play}
                className="btn btn-primary mt-4 hidden sm:inline-flex"
              >
                <Play className="h-4 w-4 fill-current" /> Listen to the debate
              </button>
            </>
          )}
        </RoundTable>
      </section>

      <section
        aria-label="Transcript"
        className="flex min-h-0 flex-col border-t border-border bg-background-2 lg:border-l lg:border-t-0"
      >
        <Transcript
          script={script}
          findings={findings}
          focusId={focus?.id ?? null}
          follow={spokenId}
          waiting={live ? script.awaiting : null}
          onListen={listenFrom}
          onChallenge={setChallenging}
        />
        {complete && script.lines.length > 0 && (
          <div className="shrink-0 border-t border-border px-5 py-4 lg:px-6">
            <button
              type="button"
              onClick={onProceed}
              className="btn btn-primary w-full"
            >
              Proceed to verdict
            </button>
          </div>
        )}
        {script.lines.length > 0 && (
          <AskTheTable
            analysisId={analysisId}
            challenging={challenging}
            onClear={() => setChallenging(null)}
          />
        )}
      </section>
    </div>
  );
}

function describe(line: DebateLine): string {
  const to = line.target ? `the ${agentLabel(line.target)}` : "";
  switch (line.kind) {
    case "challenge":
      return `challenges ${to}`;
    case "answer":
      return line.action === "Concedes"
        ? `concedes to ${to}`
        : line.action === "Pushes back"
          ? `pushes back on ${to}`
          : line.action === "Revises"
            ? "revises its position"
            : `answers ${to}`;
    case "followup":
      return line.action === "Accepts" ? `accepts ${to}'s answer` : `isn't convinced by ${to}`;
    case "present":
      return "presents a finding";
    case "open":
      return "opens the discussion";
    case "close":
      return "closes the discussion";
  }
}

function Caption({ title, color, children }: { title: string; color?: string; children?: React.ReactNode }) {
  return (
    <div className="max-w-[46ch]">
      <p className="text-[15px] font-semibold" style={{ color }}>
        {title}
      </p>
      {children && (
        <p className="mt-2 hidden text-base leading-snug text-foreground sm:line-clamp-4 lg:line-clamp-6 lg:text-xl lg:leading-snug">
          {children}
        </p>
      )}
    </div>
  );
}

// ─── Transcript ───────────────────────────────────────────────────────────────

function Transcript({
  script,
  findings,
  focusId,
  follow,
  waiting,
  onListen,
  onChallenge,
}: {
  script: DebateScript;
  findings: Finding[];
  focusId: string | null;
  follow: string | null;
  waiting: string | null;
  onListen: (id: string) => void;
  onChallenge: (line: DebateLine) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const byId = useMemo(() => new Map(findings.map((f) => [f.id, f])), [findings]);

  useEffect(() => {
    if (!follow || !ref.current) return;
    const el = ref.current.querySelector<HTMLElement>(`[data-line="${CSS.escape(follow)}"]`);
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    ref.current.scrollTo({ top: el.offsetTop - 72, behavior: calm ? "auto" : "smooth" });
  }, [follow]);

  const row = (line: DebateLine) => (
    <Line
      key={line.id}
      line={line}
      current={line.id === focusId}
      onListen={onListen}
      onChallenge={onChallenge}
    />
  );

  return (
    <div ref={ref} className="relative min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-5 lg:px-6">
      <h2 className="text-base font-semibold">Transcript</h2>
      {script.lines.length === 0 && (
        <p className="mt-3 text-[15px] text-secondary">What each specialist says will appear here.</p>
      )}
      {script.opening && <ol className="mt-2">{row(script.opening)}</ol>}
      {script.exchanges.map((x) => (
        <section key={x.id} className="mt-6">
          <div className="border-t border-border pt-4">
            <p className="text-sm text-secondary">
              {x.id === "further" ? "Also said" : `On the table from the ${agentLabel(x.owner)}`}
            </p>
            <h3 className="mt-0.5 text-lg font-semibold leading-snug">{x.topic}</h3>
          </div>
          <ol className="mt-1">{x.lines.map(row)}</ol>
          {[...new Set(x.lines.flatMap((l) => l.findingIds))].length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-secondary underline decoration-white/30 underline-offset-4 hover:text-foreground">
                Findings under discussion
              </summary>
              <div className="mt-2">
                {[...new Set(x.lines.flatMap((l) => l.findingIds))].map((id) => {
                  const f = byId.get(id);
                  return f ? <FindingRow key={id} finding={f} /> : null;
                })}
              </div>
            </details>
          )}
        </section>
      ))}
      {waiting && (
        <p className="mt-4 flex items-center gap-2 text-[15px] text-secondary">
          <Loader2 className="h-4 w-4 animate-spin" /> {agentLabel(waiting)} is preparing an answer
        </p>
      )}
      {script.closing && <ol className="mt-6 border-t border-border pt-2">{row(script.closing)}</ol>}
    </div>
  );
}

function Line({
  line,
  current,
  onListen,
  onChallenge,
}: {
  line: DebateLine;
  current: boolean;
  onListen: (id: string) => void;
  onChallenge: (line: DebateLine) => void;
}) {
  return (
    <li
      data-line={line.id}
      aria-current={current || undefined}
      className={`-mx-3 rounded-xl px-3 py-3 transition-colors duration-300 ${current ? "bg-white/[0.09]" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm">
          <span className="font-semibold" style={{ color: agentColor(line.speaker) }}>
            {agentLabel(line.speaker)}
          </span>{" "}
          <span className="text-secondary">{describe(line)}</span>
        </p>
        <button
          type="button"
          onClick={() => onListen(line.id)}
          aria-label={`Listen from ${agentLabel(line.speaker)}: ${line.text.slice(0, 60)}`}
          className="-my-3 -mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary transition-colors hover:text-foreground"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
        </button>
      </div>
      <p className={`mt-1 text-base leading-relaxed ${current ? "text-white" : "text-foreground"}`}>
        {line.text}
      </p>
      {line.messageId && (
        <button
          type="button"
          onClick={() => onChallenge(line)}
          className="link min-h-[44px] text-sm text-secondary hover:text-foreground"
        >
          Challenge this
        </button>
      )}
    </li>
  );
}

// ─── Taking part ──────────────────────────────────────────────────────────────

interface Reply {
  id: number;
  about: string | null;
  question: string;
  answer: string;
}

function AskTheTable({
  analysisId,
  challenging,
  onClear,
}: {
  analysisId: string;
  challenging: DebateLine | null;
  onClear: () => void;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [replies, setReplies] = useState<Reply[]>([]);

  useEffect(() => {
    if (challenging) inputRef.current?.focus();
  }, [challenging]);

  const ask = useMutation({
    mutationFn: async ({ question, line }: { question: string; line: DebateLine | null }) => {
      const prefix = line
        ? `[Challenge to ${agentLabel(line.speaker)}: "${displayText(line.text).slice(0, 200)}"] `
        : "[Question to the round table] ";
      const res = await api.post<ChatResponse>(`/analyses/${analysisId}/chat`, {
        message: `${prefix}${question}`,
        context: { view: "debate", agentType: line?.speaker },
      });
      return { id: Date.now(), about: line ? agentLabel(line.speaker) : null, question, answer: res.answer };
    },
    onSuccess: (reply) => {
      setReplies((r) => [...r, reply]);
      setText("");
      onClear();
    },
  });

  return (
    <div className="shrink-0 border-t border-border px-5 py-4 lg:px-6">
      {replies.length > 0 && (
        <div role="log" aria-label="Your questions" className="mb-4 max-h-[26vh] space-y-4 overflow-y-auto">
          {replies.map((r) => (
            <div key={r.id}>
              <p className="text-[15px] font-semibold">
                {r.about ? `To the ${r.about}: ` : ""}
                {r.question}
              </p>
              <p className="mt-1 text-[15px] leading-relaxed text-foreground">{r.answer}</p>
            </div>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const question = text.trim();
          if (question && !ask.isPending) ask.mutate({ question, line: challenging });
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <label htmlFor={id} className="text-sm text-secondary">
            {challenging
              ? `Your challenge to the ${agentLabel(challenging.speaker)}`
              : "Ask the table, or try a what-if"}
          </label>
          {challenging && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Ask the whole table instead"
              className="-my-2 -mr-3 flex h-11 w-11 items-center justify-center text-secondary hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="mt-1 flex items-center gap-2">
          <input
            ref={inputRef}
            id={id}
            value={text}
            maxLength={1500}
            onChange={(e) => setText(e.target.value)}
            className="h-11 min-w-0 flex-1 border-b border-white/40 bg-transparent text-base text-white transition-colors focus:border-white"
          />
          <button
            type="submit"
            disabled={!text.trim() || ask.isPending}
            aria-label="Send"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-black transition-colors hover:bg-white/85 disabled:bg-white/20 disabled:text-secondary"
          >
            {ask.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
          </button>
        </div>
        <p role="alert" className="text-sm text-foreground">
          {ask.isError ? "That didn't send. Try again." : ""}
        </p>
      </form>
    </div>
  );
}
