"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AgentOrbState } from "@/lib/orb-agents";
import { AgentOrb } from "./agent-orb";
import { SPECIALISTS } from "./landing-data";
import { useMurmur, useVoiceLevel } from "./landing-voice";
import { reportUnscaledSize } from "./orb-measure";
import styles from "./entry-screen.module.css";

export type RoomPhase = "listening" | "reading" | "asking" | "assembled" | "convening";

const ORACLE_STATE: Record<RoomPhase, AgentOrbState> = {
  listening: "listening",
  reading: "thinking",
  asking: "listening",
  assembled: "listening",
  convening: "thinking",
};

/** Characters typed before each specialist leans in to look. */
const CURIOUS_AT = [12, 28, 48, 72, 100, 135];

/**
 * ORACLE and the six specialists. ORACLE stirs with every keystroke while the
 * others lean in one by one; they gather round for the review and rush in when
 * the investigation begins.
 */
export function OracleRoom({ phase, text, speaking = false }: { phase: RoomPhase; text: string; speaking?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(Math.round(el.offsetWidth)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // Before orb-ui's own measurement, which runs a render later.
  useLayoutEffect(() => reportUnscaledSize(ref.current), [width]);

  const size = Math.round(width * 0.66);
  const small = Math.round(width * 0.17);
  return (
    <div ref={ref} aria-hidden className={styles.room} data-phase={phase}>
      {width > 0 && (
        <>
          {SPECIALISTS.map(({ id }, i) => {
            const near = phase === "assembled" || (phase !== "convening" && text.length >= CURIOUS_AT[i]);
            // Spread round the lower right, clear of the words.
            const angle = ((-62 + i * 60) * Math.PI) / 180;
            const reach = near ? 43.5 : 20;
            return (
              <div
                key={id}
                className={styles.seat}
                style={{
                  left: `${50 + Math.cos(angle) * reach}%`,
                  top: `${50 + Math.sin(angle) * reach}%`,
                  transform: `scale(${near ? 1 : 0.1})`,
                  opacity: near ? 1 : 0,
                }}
              >
                <span className={styles.disc} />
                <AgentOrb agentType={id} state="listening" size={small} />
              </div>
            );
          })}
          <div className={`${styles.seat} ${styles.host}`} style={{ left: "50%", top: "50%" }}>
            <span className={styles.disc} />
            <ListeningOrb size={size} state={speaking ? "speaking" : ORACLE_STATE[phase]} text={text} speaking={speaking} />
          </div>
        </>
      )}
    </div>
  );
}

/** Turns typing into the same 0–1 drive the orb normally gets from a voice. */
function ListeningOrb({ size, state, text, speaking }: { size: number; state: AgentOrbState; text: string; speaking: boolean }) {
  const level = useVoiceLevel(speaking);
  const quiet = useMurmur(state === "speaking" && !speaking);
  const [energy, setEnergy] = useState(0);
  const current = useRef(0);
  const frame = useRef(0);
  const previous = useRef(text);

  useEffect(() => {
    if (previous.current === text) return;
    previous.current = text;
    current.current = Math.min(1, current.current + 0.4);
    cancelAnimationFrame(frame.current);
    let last = performance.now();
    const decay = (now: number) => {
      current.current *= Math.exp(-(now - last) / 380);
      last = now;
      if (current.current < 0.01) current.current = 0;
      setEnergy(current.current);
      if (current.current > 0) frame.current = requestAnimationFrame(decay);
    };
    frame.current = requestAnimationFrame(decay);
  }, [text]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return (
    <span className="block" style={{ transform: `scale(${1 + energy * 0.05 + (speaking ? level : quiet) * 0.05})` }}>
      <AgentOrb agentType="ORACLE" state={state} volume={speaking ? level : state === "speaking" ? quiet : energy} size={size} />
    </span>
  );
}
