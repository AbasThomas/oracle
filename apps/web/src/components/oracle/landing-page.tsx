"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useId, useRef, useState, type CSSProperties, type FocusEvent, type ReactNode } from "react";
import { Loader2, Play, Square } from "lucide-react";
import { agentColor } from "@/lib/agent-colors";
import type { AgentOrbState } from "@/lib/orb-agents";
import { PENDING_DECISION_KEY } from "@/lib/pending-decision";
import { AgentOrb } from "./agent-orb";
import { DECISIONS, SPECIALISTS, type ExampleDecision } from "./landing-data";
import { Hello, Typed, useAsides, type Lean } from "./landing-host";
import {
  CAST,
  ORBS,
  SCENES,
  STAGE_LENGTH,
  revealOf,
  useStage,
  useStillLayout,
  type CastId,
  type Greeting,
  type SceneId,
} from "./landing-stage";
import { GREETING } from "@/lib/oracle-lines";
import { setSound, useSound } from "@/lib/sound";
import { murmur, prepareLines, useLandingVoice, useMurmur, useVoiceLevel, voiceLevel, type SpokenLine, type VoiceState } from "./landing-voice";
import { SoundToggle } from "./sound-toggle";
import styles from "./landing-page.module.css";

/** Largest size each orb is shown at. The stage only ever scales down from here. */
const ORB_SIZE: Record<string, number> = { ORACLE: 420, JUDGE: 340 };
const CAST_SIZE = 380;

/** Width of each name in ems, so a long one still fits the screen. */
const NAME_EMS: Record<CastId, number> = {
  STRATEGIST: 3.85,
  SKEPTIC: 3.1,
  RED_TEAM: 4.25,
  RESEARCHER: 4.75,
  ADVOCATE: 4,
  SIMULATOR: 3.95,
};

const nameOf = (id: CastId) => SPECIALISTS.find((s) => s.id === id)!;

export function LandingPage() {
  const trackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const still = useStillLayout();
  // Orbs need the browser (WebGL, motion preference), so they mount after hydration.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [greeting, setGreeting] = useState<Greeting>("waiting");
  const [decision, setDecision] = useState<ExampleDecision>(DECISIONS[0]);
  // The line moves on every frame of a drag, so it lives outside React. Only the leaning is state.
  const split = useRef(50);
  const [lean, setLean] = useState<Lean>(null);
  const onSplit = useCallback((v: number) => {
    split.current = v;
    setLean(v >= 60 ? "ADVOCATE" : v <= 40 ? "SKEPTIC" : null);
  }, []);
  const [moved, setMoved] = useState(false);
  const { voice, speak, stop } = useLandingVoice();
  const sound = useSound();
  const audible = useRef(false);
  audible.current = voice.agent !== null;
  const loudness = useCallback((now: number) => (audible.current ? voiceLevel() : murmur(now)), []);

  // Phones get smaller canvases: same picture, far fewer pixels to shade.
  const [orbScale, setOrbScale] = useState(1);
  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 1023px)");
    const update = () => setOrbScale(narrow.matches ? 0.6 : 1);
    update();
    narrow.addEventListener("change", update);
    return () => narrow.removeEventListener("change", update);
  }, []);

  const noticeRef = useRef<(h: "rushing" | "returning") => void>(() => undefined);
  const [speaker, setSpeaker] = useState<string | null>(null);
  const { scene: sceneAt, debateStep, handle } = useStage({
    enabled: mounted && !still,
    trackRef,
    stageRef,
    emphasis: voice.agent ?? speaker,
    greeting,
    onHabit: (h) => noticeRef.current(h),
    split,
    loudness,
  });
  const scene = SCENES[sceneAt];
  const { line, notice, poked } = useAsides({ scene, lean, moved });
  noticeRef.current = notice;

  // The page holds still while ORACLE is talking, then starts from the top.
  useEffect(() => {
    if (still || greeting === "done" || greeting === "leaving") return;
    const root = document.documentElement;
    history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = "";
    };
  }, [still, greeting]);
  const begin = useCallback(
    (d: ExampleDecision | null) => {
      stop();
      if (d) setDecision(d);
      handle.poke("ORACLE", 7);
      setGreeting((g) => (g === "done" ? g : "leaving"));
      setTimeout(() => setGreeting("done"), 1350);
    },
    [handle, stop]
  );

  const currentLine = still ? 2 : debateStep;

  // ── Voice: the greeting and the Judge's ruling, nothing else ──
  const ruling: SpokenLine[] = [{ agent: "JUDGE", text: decision.verdict.ruling }];
  useEffect(() => prepareLines([...GREETING.first, ...GREETING.again, GREETING.ask].map((text) => ({ agent: "ORACLE", text }))), []);
  useEffect(() => prepareLines([{ agent: "JUDGE", text: decision.verdict.ruling }]), [decision]);
  const ruled = useRef(new Set<string>());
  useEffect(() => {
    if (!sound || greeting !== "done" || still || scene !== "decide") return;
    // Long enough to tell stopping here from passing through.
    const timer = setTimeout(() => {
      if (ruled.current.has(decision.id)) return;
      ruled.current.add(decision.id);
      void speak("JUDGE", [{ agent: "JUDGE", text: decision.verdict.ruling }], { casual: true });
    }, 420);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [sound, greeting, still, scene, decision, speak, stop]);
  useEffect(() => {
    if (!sound) stop();
  }, [sound, stop]);

  // Everyone else talks in text, and still moves as if talking.
  const [typing, setTyping] = useState(false);
  useEffect(() => setTyping(true), [line]);
  useEffect(() => {
    if (scene === "challenge") setSpeaker(decision.debate[currentLine].agent);
    else setSpeaker(typing && greeting === "done" ? "ORACLE" : null);
  }, [scene, decision, currentLine, typing, greeting]);

  const goTo = (id: SceneId, smooth = true) => {
    if (still) stageRef.current?.querySelector(`[data-scene="${id}"]`)?.scrollIntoView();
    else handle.goTo(id, smooth);
  };

  // Every scene stays in the tab order. Focusing a control in a scene that
  // isn't on screen brings that scene into view.
  const revealFocused = (e: FocusEvent<HTMLElement>) => {
    if (still) return;
    const id = e.currentTarget.dataset.scene as SceneId;
    if (id !== scene) goTo(id, false);
  };

  const orbState = (id: string): AgentOrbState => {
    if (voice.agent === id) return "speaking";
    if (voice.status === "loading" && voice.source === id) return "thinking";
    // Where there is a real voice, only the voice moves a mouth.
    if (sound && ((id === "ORACLE" && greeting !== "done") || (id === "JUDGE" && scene === "decide"))) return "listening";
    if (id === "ORACLE" && (greeting === "talking" || (greeting === "done" && typing))) return "speaking";
    if (id === scene) return "speaking";
    if (scene === "challenge") return id === decision.debate[currentLine].agent ? (id === "SKEPTIC" ? "challenging" : "speaking") : "listening";
    return "idle";
  };

  const slot = (id: string, className: string) => (
    <OrbSlot key={id} id={id} className={className} still={still} state={orbState(id)} speaking={voice.agent === id} />
  );

  // Light words on the dark scenes, dark words on colour and white.
  const ink = scene === "intro" || scene === "explore" || scene === "begin" ? "light" : "dark";
  const settled = still || greeting === "done" || greeting === "leaving";

  return (
    <main className={`${styles.page} ${still ? styles.still : ""}`}>
      <div ref={trackRef} className="relative" style={still ? undefined : { height: `${STAGE_LENGTH * 100}svh` }}>
        <div ref={stageRef} className={styles.stage} data-ink={ink}>
          <header className={styles.bar} inert={!settled || undefined}>
            <button type="button" onClick={() => goTo("intro")} className={styles.wordmark}>
              ORACLE
            </button>
            <label className={styles.following} data-on={(scene !== "intro" && scene !== "begin") || still || undefined}>
              <span className="sr-only">Example decision</span>
              <select
                value={decision.id}
                onChange={(e) => {
                  stop();
                  setMoved(false);
                  setDecision(DECISIONS.find((d) => d.id === e.target.value)!);
                }}
              >
                {DECISIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.question}
                  </option>
                ))}
              </select>
            </label>
            <SoundToggle className={styles.sound} />
            <Link href="/app" className={styles.open}>
              Open<span className="hidden sm:inline">&nbsp;ORACLE</span>
            </Link>
          </header>

          <Scene id="intro" onFocus={revealFocused}>
            <div className={styles.intro} data-arrived={settled || undefined}>
              <h1 key={decision.id} data-fx="drift" data-at={-0.14}>
                <Lines text={decision.question} />
              </h1>
              <div className={styles.introFoot}>
                <p>
                  Six AI specialists are about to investigate this, argue about it, and hand it to a judge. Then you get to
                  try what happens next.
                </p>
                <button type="button" onClick={() => goTo("STRATEGIST")} className={styles.pill}>
                  Let them in
                </button>
              </div>
              {slot("ORACLE", styles.introOrb)}
            </div>
          </Scene>

          {CAST.map((id) => {
            const s = nameOf(id);
            return (
              <Scene key={id} id={id} onFocus={revealFocused} field={agentColor(id)}>
                <div className={styles.cast} style={{ "--ems": NAME_EMS[id] } as CSSProperties}>
                  <h2 data-fx="drift" data-at={-0.22}>
                    <span data-fx="name">{s.name}</span>
                  </h2>
                  <div className={styles.castBody}>
                    <blockquote data-fx="lift">
                      <p>{decision.takes[id]}</p>
                    </blockquote>
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-hidden
                      className={styles.castOrb}
                      onClick={() => handle.poke(id, 9)}
                    >
                      {slot(id, "w-full")}
                    </button>
                  </div>
                </div>
              </Scene>
            );
          })}

          <Scene id="challenge" onFocus={revealFocused}>
            <Debate
              decision={decision}
              line={currentLine}
              still={still}
              onSplit={onSplit}
              advocate={slot("ADVOCATE", styles.sideOrb)}
              skeptic={slot("SKEPTIC", styles.sideOrb)}
            />
          </Scene>

          <Scene id="decide" onFocus={revealFocused} field="#F5F5F5">
            <div className={styles.decide}>
              {slot("JUDGE", styles.judgeOrb)}
              <h2 key={decision.id}>
                <Lines text={decision.verdict.ruling} fx />
              </h2>
              <div className={styles.decideFoot} data-fx="lift" data-at={1}>
                <p>{decision.verdict.reason}</p>
                <div>
                  <p>On two conditions:</p>
                  <ul>
                    {decision.verdict.conditions.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </div>
                <HearButton
                  source="JUDGE"
                  label="Hear the ruling"
                  voice={voice}
                  onPlay={() => void speak("JUDGE", ruling)}
                  onStop={stop}
                />
              </div>
            </div>
          </Scene>

          <Scene id="explore" onFocus={revealFocused} field="#080808">
            <Futures key={decision.id} decision={decision} onMove={() => setMoved(true)} orb={slot("SIMULATOR", styles.futureOrb)} />
          </Scene>

          <Scene id="begin" onFocus={revealFocused} field="#080808">
            <div className={styles.begin}>
              <div aria-hidden className={styles.company}>
                {CAST.slice(0, 3).map((id) => slot(id, styles.companion))}
                {slot("ORACLE", styles.companyOrb)}
                {CAST.slice(3).map((id) => slot(id, styles.companion))}
              </div>
              <YourDecision />
            </div>
          </Scene>

          <div aria-hidden className={styles.curtain}>
            {CAST.map((id) => (
              <span key={id} data-strip style={{ background: agentColor(id) }} />
            ))}
          </div>

          {/* The rest of the cast, waiting their turn */}
          <div data-lineup className={styles.lineup} role="group" aria-label="Specialists">
            {CAST.map((id) => (
              <button key={id} type="button" aria-current={scene === id ? "true" : undefined} onClick={() => goTo(id)} aria-label={nameOf(id).name}>
                {still ? <span className="h-3 w-3 rounded-full" style={{ background: agentColor(id) }} /> : <span data-slot={id} />}
                <span aria-hidden>{nameOf(id).name}</span>
              </button>
            ))}
          </div>

          {!still && (
            <div className={styles.guide} data-on={settled || undefined} data-scene-now={scene}>
              <button
                type="button"
                aria-label="Tap ORACLE"
                onClick={() => {
                  handle.poke("ORACLE", 10);
                  poked();
                }}
              >
                <span data-guide-slot className="block h-full w-full" />
              </button>
              <p aria-live="polite">{settled && greeting === "done" && <Typed key={line} text={line} onDone={() => setTyping(false)} />}</p>
            </div>
          )}

          {/* The orbs that travel between scenes */}
          {mounted && !still && (
            <div aria-hidden className={styles.orbs} data-front={greeting !== "done" || undefined}>
              {ORBS.map((id) => {
                const size = (ORB_SIZE[id] ?? CAST_SIZE) * orbScale;
                return (
                  <div key={id} data-orb={id} data-size={size} style={ORB_BOX(size)}>
                    <span className={styles.disc} />
                    <SpeakingOrb id={id} size={size} state={orbState(id)} speaking={voice.agent === id} />
                  </div>
                );
              })}
            </div>
          )}

          {!still && (
            <Hello
              greeting={greeting}
              onStart={() => setGreeting((g) => (g === "waiting" ? "talking" : g))} onTalk={() => handle.poke("ORACLE", 4)}
              onChoose={begin}
              sound={sound}
              onSound={() => setSound(true)}
              say={(text) => speak("hello", [{ agent: "ORACLE", text }], { casual: true })}
            />
          )}
        </div>
      </div>
      <footer className={styles.footer}>
        <span className={styles.wordmark}>ORACLE</span>
        <p>The decisions on this page are examples. The specialists are AI, and none of this is a prediction.</p>
        <nav aria-label="Account">
          <Link href="/login">Sign in</Link>
          <Link href="/register">Create an account</Link>
        </nav>
      </footer>
    </main>
  );
}

/* ------------------------------------------------------------------ */

function Scene({ id, field, onFocus, children }: { id: SceneId; field?: string; onFocus: (e: FocusEvent<HTMLElement>) => void; children: ReactNode }) {
  return (
    <section data-scene={id} className={styles.scene} style={{ "--field": field } as CSSProperties} onFocusCapture={onFocus}>
      {field && <Field kind={revealOf(id)} />}
      {children}
    </section>
  );
}

/** The colour a scene arrives in. The stage only ever moves and scales these. */
const Field = memo(function Field({ kind }: { kind: ReturnType<typeof revealOf> }) {
  if (kind === "iris") return <span aria-hidden className={styles.flood} data-fx="disc" />;
  if (kind === "doors") return <span aria-hidden className={styles.sheet} data-fx="doors" />;
  if (kind === "bands") return [0, 1, 2].map((n) => <span key={n} aria-hidden className={styles.band} data-fx="band" data-at={n} />);
  return <span aria-hidden className={styles.sheet} />;
});

/** Stable per size, so React never rewrites what the stage has set. */
const boxes = new Map<number, CSSProperties>();
const ORB_BOX = (size: number) => {
  let box = boxes.get(size);
  if (!box) boxes.set(size, (box = { width: size, height: size }));
  return box;
};

/** Words that rise into place one after another. `fx` hands the timing to the scroll. */
function Lines({ text, fx }: { text: string; fx?: boolean }) {
  const words = text.split(" ");
  return (
    <>
      <span className="sr-only">{text}</span>
      {words.map((w, i) => (
        <span key={i} aria-hidden className={styles.word}>
          <span data-fx={fx ? "rise" : undefined} data-at={fx ? i / words.length : undefined} style={{ "--n": i } as CSSProperties}>
            {w}
          </span>{" "}
        </span>
      ))}
    </>
  );
}

function Debate({
  decision,
  line,
  still,
  onSplit,
  advocate,
  skeptic,
}: {
  decision: ExampleDecision;
  line: number;
  still: boolean;
  onSplit: (v: number) => void;
  advocate: ReactNode;
  skeptic: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [split, setSplit] = useState(50);
  const set = (v: number) => {
    setSplit(v);
    onSplit(v);
    // Normally the stage eases the line across. Without it, move straight there.
    if (still) box.current!.style.setProperty("--split", String(v));
  };
  const move = (x: number, y: number) => {
    const r = box.current!.getBoundingClientRect();
    const stacked = getComputedStyle(box.current!).getPropertyValue("--stacked").trim() === "1";
    const at = stacked ? (y - r.top) / r.height : (x - r.left) / r.width;
    set(Math.round(Math.min(74, Math.max(26, at * 100)) * 10) / 10);
  };
  const side = (agent: "ADVOCATE" | "SKEPTIC") =>
    decision.debate.map((l, i) => (l.agent === agent ? { ...l, i } : null)).filter((l) => !!l);
  return (
    <div ref={box} data-debate className={styles.debate} data-dragging={dragging || undefined}>
      {(["ADVOCATE", "SKEPTIC"] as const).map((agent) => (
        <div key={agent} className={styles.side} data-side={agent} data-fx="side" data-at={agent === "ADVOCATE" ? -1 : 1} style={{ background: agentColor(agent) }}>
          <div>
            {agent === "ADVOCATE" ? advocate : skeptic}
            <h2>{agent === "ADVOCATE" ? "Do it." : "Hold on."}</h2>
            {side(agent).map((l) => (
              <p key={l.i} data-said={l.i <= line || undefined} data-now={l.i === line || undefined}>
                {l.text}
              </p>
            ))}
          </div>
        </div>
      ))}
      <div className={styles.handle} data-fx="handle">
        <span data-anchor aria-hidden />
        <input
          type="range"
          min={26}
          max={74}
          value={Math.round(split)}
          aria-label="Whose side are you on? Skeptic to Advocate"
          aria-valuetext={split >= 60 ? "Leaning Advocate" : split <= 40 ? "Leaning Skeptic" : "Undecided"}
          onChange={(e) => set(Number(e.target.value))}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            e.currentTarget.focus({ preventScroll: true });
            setDragging(true);
          }}
          onPointerMove={(e) => dragging && move(e.clientX, e.clientY)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
        />
        <span aria-hidden className={styles.grip}>
          <span>Drag</span>
        </span>
      </div>
    </div>
  );
}

function YourDecision() {
  const router = useRouter();
  const [text, setText] = useState("");
  const id = useId();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) {
          try {
            sessionStorage.setItem(PENDING_DECISION_KEY, text.trim());
          } catch {
            // Without storage they simply type it again on the next page.
          }
        }
        router.push("/app");
      }}
    >
      <h2>
        <label htmlFor={id}>What are you deciding?</label>
      </h2>
      <div>
        <input id={id} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Should I…" autoComplete="off" />
        <button type="submit" className={styles.pill}>
          Ask ORACLE
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */

function SpeakingOrb({ id, size, state, speaking }: { id: string; size: number; state: AgentOrbState; speaking: boolean }) {
  const level = useVoiceLevel(speaking);
  // Without sound the orb still moves the way talking does.
  const silent = useMurmur(!speaking && (state === "speaking" || state === "challenging"));
  return <AgentOrb agentType={id} state={state} volume={speaking ? level : silent} size={size} />;
}

/** Marks where an orb belongs in a scene. In the still layout it holds the orb itself. */
function OrbSlot({ id, className, still, state, speaking }: { id: string; className: string; still: boolean; state: AgentOrbState; speaking: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!still || !el) return;
    const observer = new ResizeObserver(() => setSize(Math.round(el.offsetWidth)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [still]);
  return (
    <span ref={ref} data-slot={id} className={`${styles.slot} ${className}`}>
      {still && size > 0 && (
        <>
          <span className={styles.disc} />
          <SpeakingOrb id={id} size={size} state={state} speaking={speaking} />
        </>
      )}
    </span>
  );
}

function HearButton({ source, label, voice, onPlay, onStop }: { source: string; label: string; voice: VoiceState; onPlay: () => void; onStop: () => void }) {
  const mine = voice.source === source;
  const loading = mine && voice.status === "loading";
  const active = loading || (mine && voice.status === "playing");
  return (
    <span className={styles.hear}>
      <button type="button" onClick={active ? onStop : onPlay}>
        <span>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : active ? <Square className="h-3 w-3 fill-current" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
        </span>
        {loading ? "Loading voice. Stop" : active ? "Stop" : label}
      </button>
      <span role="status">{mine && voice.status === "error" ? "The voice couldn't load. Check your connection and try again." : ""}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */

/** Follows a value with a little weight, so the futures bend instead of jumping from step to step. */
function useEased(target: number) {
  const [shown, setShown] = useState(target);
  const now = useRef(target);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      now.current = target;
      setShown(target);
      return;
    }
    let frame = 0;
    let last = performance.now();
    const close = Math.max(1e-6, Math.abs(target - now.current) * 0.004);
    const step = (time: number) => {
      const dt = Math.min(0.1, Math.max(0, time - last) / 1000);
      last = time;
      now.current += (target - now.current) * (1 - Math.exp(-dt * 13));
      if (Math.abs(target - now.current) <= close) now.current = target;
      else frame = requestAnimationFrame(step);
      setShown(now.current);
    };
    if (now.current !== target) frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}

const BRANCHES = [
  { key: "better", label: "If it goes well", color: "#35BFA0", width: 3 },
  { key: "expected", label: "Most likely", color: "#FFFFFF", width: 5 },
  { key: "worse", label: "If it goes badly", color: "#F06464", width: 3 },
] as const;

function Futures({ decision, orb, onMove }: { decision: ExampleDecision; orb: ReactNode; onMove: () => void }) {
  const { slider, factors, path, range, formatInput, formatOutcome, outcome } = decision.futures;
  const [chosen, setChosen] = useState(slider.initial);
  const value = useEased(chosen);
  const id = useId();
  const top = (v: number) => {
    const [lo, hi] = range;
    return 100 - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 100;
  };
  const lines = BRANCHES.map((branch) => {
    const points = path(value * factors[branch.key]);
    return { ...branch, points, end: points[points.length - 1] };
  });
  // Keep the three end labels readable when the futures nearly agree.
  const order = lines.map((_, i) => i).sort((a, b) => top(lines[a].end) - top(lines[b].end));
  const tops = lines.map((l) => top(l.end));
  const GAP = 25;
  for (let n = 1; n < order.length; n += 1) tops[order[n]] = Math.max(tops[order[n]], tops[order[n - 1]] + GAP);
  // Pushing only downwards would leave them all low, so share the shift.
  const drift = lines.reduce((sum, l, i) => sum + tops[i] - top(l.end), 0) / lines.length;
  const lift = Math.min(tops[order[0]] - 4, Math.max(drift, tops[order[2]] - 96));
  tops.forEach((_, i) => (tops[i] -= lift));
  const at = ((value - slider.min) / (slider.max - slider.min)) * 100;

  return (
    <div className={styles.futures}>
      <h2 data-fx="lift">Now change your mind.</h2>
      <div className={styles.chart} data-fx="lift" data-at={0.5}>
        <div className={styles.origin} style={{ top: `${top(lines[1].points[0])}%` }}>
          {orb}
        </div>
        <div className={styles.plot}>
          <svg
            role="img"
            aria-label={`${outcome}: ${lines.map((l) => `${l.label.toLowerCase()} ${formatOutcome(l.end)}`).join(", ")}`}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <line x1="0" x2="100" y1={top(0)} y2={top(0)} stroke="rgba(255,255,255,0.28)" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
            {lines.map((l) => (
              <polyline
                key={l.key}
                points={l.points.map((p, m) => `${(m / 12) * 100},${top(p)}`).join(" ")}
                fill="none"
                stroke={l.color}
                strokeWidth={l.width}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {lines.map((l, i) => (
            <div key={l.key} aria-hidden className={styles.end} style={{ top: `${tops[i]}%` }}>
              <span style={{ color: l.color }}>{formatOutcome(l.end)}</span>
              <span>{l.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className={styles.control} data-fx="lift" data-at={1}>
        <label htmlFor={id}>
          {slider.label}
          <output htmlFor={id}>{formatInput(chosen)}</output>
        </label>
        <input
          id={id}
          type="range"
          min={slider.min}
          max={slider.max}
          step={slider.step}
          value={chosen}
          aria-valuetext={formatInput(chosen)}
          onChange={(e) => {
            setChosen(Number(e.target.value));
            onMove();
          }}
          className={styles.slider}
          style={{ "--at": `${at}%` } as CSSProperties}
        />
        <p>{outcome}. The dashed line is zero.</p>
      </div>
    </div>
  );
}
