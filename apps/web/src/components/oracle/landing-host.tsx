"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { ASIDES, GREETING, POKED, REMARKS } from "@/lib/oracle-lines";
import { DECISIONS, type ExampleDecision } from "./landing-data";
import type { Greeting, Habit, SceneId } from "./landing-stage";
import styles from "./landing-page.module.css";

export type Lean = "ADVOCATE" | "SKEPTIC" | null;

/** Picks the remark that fits what is on screen and what the reader has just done. */
export function useAsides({ scene, lean, moved }: { scene: SceneId; lean: Lean; moved: boolean }) {
  const [remark, setRemark] = useState<string | null>(null);
  const pokes = useRef(0);
  useEffect(() => setRemark(null), [scene]);
  useEffect(() => {
    if (!remark) return;
    const timer = setTimeout(() => setRemark(null), 4200);
    return () => clearTimeout(timer);
  }, [remark]);

  let line: string = ASIDES[scene];
  if (scene === "challenge" && lean) line = lean === "ADVOCATE" ? REMARKS.leaningAdvocate : REMARKS.leaningSkeptic;
  if (scene === "decide" && lean) line = lean === "ADVOCATE" ? REMARKS.leanedAdvocate : REMARKS.leanedSkeptic;
  if (scene === "explore" && moved) line = REMARKS.moved;

  return {
    line: remark ?? line,
    notice: (habit: Habit) => setRemark(REMARKS[habit]),
    /** Answers a tap, and says what the answer was. */
    poked: () => {
      const answer = POKED[pokes.current++ % POKED.length];
      setRemark(answer);
      return answer;
    },
  };
}

/** Types itself out. Screen readers get the whole sentence at once. */
export function Typed({ text, className = "", onDone, speed = 34 }: { text: string; className?: string; onDone?: () => void; speed?: number }) {
  const [shown, setShown] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    setShown(0);
    let n = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      n += 1;
      setShown(n);
      if (n >= text.length) {
        done.current?.();
        return;
      }
      // People pause where they punctuate.
      const c = text[n - 1];
      timer = setTimeout(next, /[.!?…]/.test(c) ? speed * 9 : c === "," ? speed * 5 : speed);
    };
    timer = setTimeout(next, speed);
    return () => clearTimeout(timer);
  }, [text, speed]);
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {text.slice(0, shown)}
        <span className="opacity-0">{text.slice(shown)}</span>
      </span>
    </span>
  );
}

const SEEN = "oracle_met";

/** ORACLE shows up before anything else does, and asks for a decision. */
export function Hello({
  greeting,
  onTalk,
  onStart,
  onChoose,
  sound,
  onSound,
  say,
}: {
  greeting: Greeting;
  /** Called with each new line, so the orb can move as it speaks. */
  onTalk: () => void;
  onStart: () => void;
  onChoose: (d: ExampleDecision | null) => void;
  /** Whether the lines can be heard. Browsers keep quiet until the first click. */
  sound: boolean;
  onSound: () => void;
  /** Resolves once the line has been said. */
  say: (text: string) => Promise<void>;
}) {
  const [lines, setLines] = useState<string[] | null>(null);
  const [at, setAt] = useState(0);
  const first = useRef<HTMLButtonElement>(null);
  const talk = useRef({ onTalk, onStart });
  talk.current = { onTalk, onStart };

  useEffect(() => {
    let again = false;
    try {
      again = sessionStorage.getItem(SEEN) === "1";
      sessionStorage.setItem(SEEN, "1");
    } catch {
      // Private windows can refuse storage. ORACLE just introduces itself again.
    }
    const timer = setTimeout(() => {
      setLines([...(again ? GREETING.again : GREETING.first), GREETING.ask]);
      talk.current.onStart();
    }, 800);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (lines) talk.current.onTalk();
  }, [lines, at]);

  const last = !!lines && at === lines.length - 1;
  const speakRef = useRef(say);
  speakRef.current = say;
  const [typed, setTyped] = useState(-1);
  const [said, setSaid] = useState(-1);
  const talking = greeting === "talking" || greeting === "waiting";
  useEffect(() => {
    if (!lines || !sound || !talking) return;
    let here = true;
    void speakRef.current(lines[at]).then(() => here && setSaid(at));
    return () => {
      here = false;
    };
  }, [lines, at, sound, talking]);
  // Sound came on part-way: start again, so nobody misses the hello.
  const heard = useRef(sound);
  useEffect(() => {
    const cameOn = sound && !heard.current;
    heard.current = sound;
    if (!cameOn || last || at === 0) return;
    setTyped(-1);
    setSaid(-1);
    setAt(0);
  }, [sound, last, at]);
  // The next line waits for the words on screen and, with sound, for the voice.
  useEffect(() => {
    if (last || !talking || typed !== at || (sound && said !== at)) return;
    const timer = setTimeout(() => setAt(at + 1), sound ? 180 : at === 0 ? 300 : 420);
    return () => clearTimeout(timer);
  }, [typed, said, at, sound, last, talking]);
  // The choices arrive while ORACLE is still asking. Nobody should have to wait for a sentence.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => setReady(true), 350);
    return () => clearTimeout(timer);
  }, [last]);
  useEffect(() => {
    if (ready && window.matchMedia("(pointer: fine)").matches) first.current?.focus({ preventScroll: true });
  }, [ready]);

  // Anyone who would rather get on with it can just scroll or press Escape.
  const leave = useRef(onChoose);
  leave.current = onChoose;
  useEffect(() => {
    if (greeting === "leaving" || greeting === "done") return;
    const skip = () => leave.current(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && skip();
    let touch = 0;
    const start = (e: TouchEvent) => (touch = e.touches[0].clientY);
    const move = (e: TouchEvent) => touch - e.touches[0].clientY > 60 && skip();
    const wheel = (e: WheelEvent) => e.deltaY > 8 && skip();
    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("keydown", key);
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    return () => {
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
    };
  }, [greeting]);

  if (greeting === "done") return null;
  return (
    <div className={styles.hello} data-leaving={greeting === "leaving" || undefined} role="dialog" aria-label="ORACLE says hello">
      <span aria-hidden className={styles.wave} />
      <span aria-hidden className={styles.wave} />
      <div className={styles.helloWords}>
        <span data-hello-slot aria-hidden className="block aspect-square w-[min(46vw,27svh)]" />
        <p className={styles.greet} data-big={at === 0 || undefined} aria-live="polite">
          {lines && (
            <Typed
              key={at}
              text={lines[at]}
              speed={at === 0 ? 70 : sound ? 40 : 22}
              onDone={() => setTyped(at)}
            />
          )}
        </p>
        <div className={styles.choices} data-ready={ready || undefined}>
          {DECISIONS.map((d, i) => (
            <button key={d.id} ref={i === 0 ? first : undefined} type="button" tabIndex={ready ? 0 : -1} onClick={() => onChoose(d)} style={{ transitionDelay: `${i * 90}ms` }}>
              {d.question}
            </button>
          ))}
        </div>
      </div>
      {!sound && (
        <button
          type="button"
          onClick={onSound}
          className={styles.soundOn}
        >
          <Volume2 aria-hidden className="h-5 w-5" strokeWidth={1.5} />
          Turn sound on
        </button>
      )}
      <button type="button" onClick={() => onChoose(null)} className={styles.skip}>
        Skip
      </button>
    </div>
  );
}

