"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ArrowDown, Pause, Play, RotateCcw } from "lucide-react";
import { INVESTIGATORS } from "@/lib/narration";
import type { AgentExecution } from "@/lib/oracle";
import { CLASSIFICATION, verdictUtterances, type VerdictReport } from "@/lib/verdict";
import type { VoiceSession } from "@/lib/voice-session";
import { LiveOrb } from "./live-orb";
import styles from "./verdict.module.css";

/** Milliseconds after the page opens. The whole scene is over in about four seconds. */
const CUE = { label: 500, intro: 900, verdict: 1500, line: 160, recommendation: 2300, explanation: 2850, reason: 3250, controls: 3500 };
const SCENE_MS = 4200;

const at = (ms: number) => ({ "--at": `${ms}ms` }) as CSSProperties;

function seenKey(id: string) {
  return `oracle_verdict_seen_${id}`;
}

/** The scene plays once per analysis, and any click, key or scroll ends it early. */
function useScene(analysisId: string): "playing" | "settled" {
  const [scene, setScene] = useState<"playing" | "settled">(() => {
    try {
      return sessionStorage.getItem(seenKey(analysisId)) ? "settled" : "playing";
    } catch {
      return "playing";
    }
  });
  useEffect(() => {
    if (scene === "settled") return;
    const settle = () => {
      setScene("settled");
      try {
        sessionStorage.setItem(seenKey(analysisId), "1");
      } catch {
        // Private windows can refuse storage. The scene just plays again.
      }
    };
    const timer = setTimeout(settle, SCENE_MS);
    const events = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
    events.forEach((e) => window.addEventListener(e, settle, { passive: true }));
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, settle));
    };
  }, [analysisId, scene]);
  return scene;
}

/** The Judge takes the bench and gives the verdict. */
export function VerdictReveal({
  analysisId,
  report,
  executions,
  voice,
  onRead,
}: {
  analysisId: string;
  report: VerdictReport;
  executions: AgentExecution[];
  voice: VoiceSession;
  onRead: () => void;
}) {
  const scene = useScene(analysisId);
  const { state } = voice;
  const now = state.stage === "VERDICT" ? (state.currentUtterance?.id ?? null) : null;
  const speaking = state.stage === "VERDICT" && state.isPlaying;
  const lit = (id: string) => (now === `verdict-${id}` ? { "data-now": "" } : {});
  const name = report.classification ? CLASSIFICATION[report.classification] : null;

  const present = INVESTIGATORS.filter((a) => executions.some((e) => e.agentType === a && e.status === "COMPLETED"));
  // This only ever renders in the browser, after the analysis has loaded.
  const [small] = useState(() => matchMedia("(max-width: 560px)").matches);
  const seat = small ? 26 : 44;
  const half = Math.ceil(present.length / 2);
  const witness = (agent: string, i: number) => {
    // Where they sat at the round table, relative to the bench.
    const angle = Math.PI * (0.92 - (0.84 * i) / Math.max(1, present.length - 1));
    return (
      <span
        key={agent}
        className={`${styles.witness} shrink-0`}
        style={{ width: seat, height: seat, "--from-x": `${Math.round(Math.cos(angle) * 90)}px`, "--from-y": `${Math.round(Math.sin(angle) * 190)}px` } as CSSProperties}
      >
        <LiveOrb agent={agent} state="completed" speaking={false} size={seat} />
      </span>
    );
  };

  return (
    <section
      aria-label="The verdict"
      className={styles.stage}
      data-scene={scene}
      {...(now && !state.isPaused ? { "data-speaking": "" } : {})}
    >
      <div className={styles.bench} aria-hidden>
        <span className={styles.side}>{present.slice(0, half).map((a, i) => witness(a, i))}</span>
        <span className={`${styles.judge} shrink-0`}>
          <LiveOrb agent="JUDGE" state={speaking ? "speaking" : "completed"} speaking={speaking} size={small ? 104 : 124} />
        </span>
        <span className={styles.side}>{present.slice(half).map((a, i) => witness(a, i + half))}</span>
      </div>

      <p className={`${styles.cue} mt-2 text-[15px] font-semibold`} style={at(CUE.label)}>
        Judge <span className="font-normal text-secondary">Final assessment</span>
      </p>
      <p className={`${styles.cue} text-[15px] text-secondary`} style={at(CUE.intro)}>
        {report.intro}
      </p>

      {name ? (
        <h2
          className={styles.verdict}
          style={
            {
              "--longest": Math.max(...name.lines.map((l) => l.length), 8),
              "--tall": name.lines.length > 1 ? "10.5svh" : "17svh",
            } as CSSProperties
          }
          aria-label={name.name}
          {...lit("class")}
        >
          {name.lines.map((line, i) => (
            <span key={line} aria-hidden>
              <span
                className={
                  report.classification === "INSUFFICIENT_EVIDENCE" ||
                  (report.classification === "PROCEED_WITH_CONDITIONS" && i === 1)
                    ? styles.hollow
                    : undefined
                }
                style={at(CUE.verdict + i * CUE.line)}
              >
                {line}
              </span>
            </span>
          ))}
        </h2>
      ) : null}

      <div className={`${styles.cue}`} style={at(name ? CUE.recommendation : CUE.verdict)}>
        <p
          className={`${styles.recommendation} ${styles.words} mx-auto`}
          {...(name ? {} : { "data-lead": "" })}
          {...lit("recommendation")}
        >
          {report.recommendation}
        </p>
      </div>
      {report.explanation && (
        <div className={styles.cue} style={at(CUE.explanation)}>
          <p
            className={`${styles.words} mx-auto mt-3 max-w-[70ch] text-base leading-relaxed text-secondary sm:text-lg`}
            {...lit("explanation")}
          >
            {report.explanation}
          </p>
        </div>
      )}
      {report.reason && (
        <div className={styles.cue} style={at(CUE.reason)}>
          <p className={`${styles.words} mx-auto mt-2 max-w-[70ch] text-base leading-relaxed sm:text-lg`} {...lit("reason")}>
            <span className="text-secondary">{report.reason.label}: </span>
            {report.reason.text}
          </p>
        </div>
      )}

      <div className={`${styles.cue} mt-5 flex flex-wrap items-center justify-center gap-3`} style={at(CUE.controls)}>
        <HearTheJudge voice={voice} report={report} />
        <button
          type="button"
          onClick={onRead}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-white/25 px-6 text-base transition-colors hover:bg-white hover:text-black"
        >
          Read the reasoning <ArrowDown aria-hidden className="h-4 w-4" />
        </button>
      </div>
      {state.stage === "VERDICT" && state.playbackState === "failed" && (
        <p role="status" className="mt-4 text-[15px] text-secondary">
          The voice isn&apos;t working right now. Everything the Judge would say is written above.
        </p>
      )}
    </section>
  );
}

function HearTheJudge({ voice, report }: { voice: VoiceSession; report: VerdictReport }) {
  const { state, play, pause, playFrom } = voice;
  const busy = state.playbackState === "playing" || state.playbackState === "preparing";
  const over = state.stage === "VERDICT" && state.playbackState === "completed" && state.queue.length === 0;
  const replay = () => {
    const script = verdictUtterances(report);
    playFrom(script[0].id, script);
  };
  const [Icon, label, act] = over
    ? ([RotateCcw, "Hear it again", replay] as const)
    : state.isPaused
      ? ([Play, "Resume", play] as const)
      : busy
        ? ([Pause, "Pause the Judge", pause] as const)
        : ([Play, state.playbackState === "failed" ? "Try the voice again" : "Hear the Judge", play] as const);
  return (
    <>
      <button
        type="button"
        onClick={act}
        className="btn btn-primary"
      >
        <Icon aria-hidden className={`h-4 w-4 ${Icon === RotateCcw ? "" : "fill-current"}`} />
        {label}
      </button>
      {(busy || state.isPaused) && state.hasSpoken && (
        <button
          type="button"
          onClick={replay}
          aria-label="Start again from the beginning"
          title="Start again"
          className="flex h-12 w-12 items-center justify-center rounded-full border border-white/25 transition-colors hover:bg-white hover:text-black"
        >
          <RotateCcw aria-hidden className="h-4 w-4" />
        </button>
      )}
    </>
  );
}
