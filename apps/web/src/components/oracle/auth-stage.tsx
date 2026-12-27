"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { agentColor } from "@/lib/agent-colors";
import type { AgentOrbState } from "@/lib/orb-agents";
import { AgentOrb } from "./agent-orb";
import { useMurmur } from "./landing-voice";
import { reportUnscaledSize } from "./orb-measure";
import styles from "./auth.module.css";

export interface AuthMood {
  field: "name" | "email" | "password" | null;
  /** First name, once typed, so ORACLE can use it. */
  name: string;
  /** Length of what is in the current field. */
  typed: number;
  /** The password is visible, so there is nothing to look away from. */
  showing: boolean;
  /** How many fields are filled in properly. On sign up, two specialists arrive for each. */
  done: number;
  status: "idle" | "busy" | "wrong" | "in";
}

/** Centre and diameter, as a share of the square the agents share (wide) or of its width (narrow). */
type Seat = { id: string; wide: [x: number, y: number, d: number]; narrow: [x: number, y: number, d: number] };
const SEATS: Seat[] = [
  { id: "ORACLE", wide: [50, 47, 46], narrow: [50, 17, 31] },
  { id: "STRATEGIST", wide: [15, 17, 20], narrow: [22, 21, 15] },
  { id: "SKEPTIC", wide: [83, 13, 23], narrow: [78, 20, 16] },
  { id: "ADVOCATE", wide: [8, 57, 18], narrow: [7, 24, 12.5] },
  { id: "RED_TEAM", wide: [94, 47, 15], narrow: [93, 24, 12.5] },
  { id: "RESEARCHER", wide: [82, 84, 21], narrow: [33, 9, 10] },
  { id: "SIMULATOR", wide: [26, 90, 14], narrow: [68, 7, 10] },
];

function lineFor(m: AuthMood, joining: boolean, caught: boolean): string {
  if (m.status === "in") return m.name ? `Come in, ${m.name}.` : "Come in.";
  if (m.status === "busy") return joining ? "Pulling up a chair." : "One second.";
  if (m.status === "wrong") return "Hm. That's not it.";
  if (m.field === "password") return m.showing ? "Okay! Now we can all see it." : caught ? "Red Team. Eyes closed." : "Eyes closed, everyone.";
  if (!joining) return m.field === "email" && m.typed > 0 ? "Go on." : "Hii again. Who's this?";
  if (m.name && m.field !== "email") return `Nice to meet you, ${m.name}.`;
  if (m.field === "email") return "That's how you'll get back in.";
  return "Hii. We haven't met.";
}

/**
 * The seven agents, watching you arrive. They look towards whatever has your
 * attention, blink, and close their eyes while a password is being typed.
 */
export function AuthStage({ mood, joining }: { mood: AuthMood; joining: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<{ width: number; wide: boolean } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setFrame({ width: Math.round(el.offsetWidth), wide: getComputedStyle(el).getPropertyValue("--wide").trim() === "1" })
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // Before orb-ui's own measurement, which runs a render later.
  useLayoutEffect(() => reportUnscaledSize(ref.current), [frame]);

  // ── Where everyone is looking ──
  useEffect(() => {
    const stage = ref.current;
    if (!stage) return;
    const look = (x: number, y: number) => {
      stage.style.setProperty("--gx", x.toFixed(3));
      stage.style.setProperty("--gy", y.toFixed(3));
    };
    if (mood.field) {
      // Along the line as it is typed: across on a wide screen, down on a narrow one.
      const along = Math.min(1, mood.typed / 24);
      if (frame?.wide) look(0.75 + along * 0.25, mood.field === "password" ? 0.35 : 0.05);
      else look(along * 1.4 - 0.7, 0.6);
      return;
    }
    if (!window.matchMedia("(pointer: fine)").matches) {
      look(0, 0.3);
      return;
    }
    const follow = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) / (r.width / 2);
      const y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
      const far = Math.max(1, Math.hypot(x, y));
      look(x / far, y / far);
    };
    window.addEventListener("pointermove", follow, { passive: true });
    return () => window.removeEventListener("pointermove", follow);
  }, [mood.field, mood.typed, frame?.wide]);

  // ── Eyelids ──
  const hiding = mood.field === "password" && !mood.showing && mood.status === "idle";
  const [peeking, setPeeking] = useState(false);
  const [caught, setCaught] = useState(false);
  useEffect(() => {
    setPeeking(false);
    setCaught(false);
    if (!hiding) return;
    const timers = [setTimeout(() => setPeeking(true), 1500), setTimeout(() => setCaught(true), 2500), setTimeout(() => setPeeking(false), 3300), setTimeout(() => setCaught(false), 5600)];
    return () => timers.forEach(clearTimeout);
  }, [hiding]);
  const [blinking, setBlinking] = useState<string | null>(null);
  useEffect(() => {
    if (hiding || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      timer = setTimeout(() => {
        setBlinking(SEATS[Math.floor(Math.random() * SEATS.length)].id);
        timer = setTimeout(() => {
          setBlinking(null);
          wait();
        }, 150);
      }, 900 + Math.random() * 1900);
    };
    wait();
    return () => clearTimeout(timer);
  }, [hiding]);

  // ORACLE's mouth moves for as long as the line takes to say.
  const line = lineFor(mood, joining, caught);
  const [talking, setTalking] = useState(false);
  useEffect(() => {
    setTalking(true);
    const timer = setTimeout(() => setTalking(false), 500 + line.length * 45);
    return () => clearTimeout(timer);
  }, [line]);

  const here = joining && mood.status !== "in" && mood.status !== "busy" ? 1 + mood.done * 2 : SEATS.length;
  return (
    <div ref={ref} aria-hidden className={styles.stage} data-status={mood.status}>
      <div ref={box} className={styles.seats}>
        {frame &&
          SEATS.map(({ id, wide, narrow }, i) => {
            const [x, y, d] = frame.wide ? wide : narrow;
            const size = Math.round((frame.width * d) / 100);
            const lid = blinking === id ? 1 : !hiding ? 0 : id === "RED_TEAM" && peeking ? 0.45 : 1;
            return (
              <div
                key={id}
                className={styles.seat}
                data-here={i < here || undefined}
                style={
                  {
                    left: `${x}%`,
                    top: frame.wide ? `${y}%` : (frame.width * y) / 100,
                    width: size,
                    height: size,
                    // Smaller ones lean further, as if closer to the front.
                    "--lean": `${Math.round(4 + size * 0.06)}px`,
                    "--late": `${(i * 37) % 90}ms`,
                    "--lid": id === "ORACLE" ? "#8b9097" : agentColor(id),
                  } as CSSProperties
                }
              >
                <div className={styles.eye}>
                  <Orb id={id} size={size} state={id === "ORACLE" && mood.status === "busy" ? "thinking" : "listening"} talking={id === "ORACLE" && talking} />
                  <span className={styles.lid} style={{ transform: `translate3d(0, ${(1 - lid) * -104}%, 0)` }} />
                  <span className={styles.under} style={{ transform: `translate3d(0, ${(1 - lid) * 104}%, 0)` }} />
                </div>
              </div>
            );
          })}
      </div>
      <p className={styles.line}>
        <span key={line}>{line}</span>
      </p>
    </div>
  );
}

const Orb = memo(function Orb({ id, size, state, talking }: { id: string; size: number; state: AgentOrbState; talking: boolean }) {
  const level = useMurmur(talking);
  return <AgentOrb agentType={id} state={talking ? "speaking" : state} volume={talking ? level : undefined} size={size} />;
});
