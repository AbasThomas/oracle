"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import kokoroEngine from "@/lib/tts/kokoro-client";
import { isRecorded, recordedClip } from "@/lib/tts/recorded";
import { agentSpeechSpeed, agentVoiceId, cleanForSpeech } from "@/lib/tts/speech-composer";
import { playPcm, primeAudio } from "@/lib/tts/speech-player";

export interface SpokenLine {
  agent: string;
  text: string;
  /** Position in a script, for a page that follows along. */
  cue?: number;
}

export interface VoiceState {
  status: "idle" | "loading" | "playing" | "error";
  /** Which control started playback, so only that control shows "Stop". */
  source: string | null;
  agent: string | null;
  cue: number | null;
}

const IDLE: VoiceState = { status: "idle", source: null, agent: null, cue: null };
/** Silence between two people talking. */
const HANDOVER_MS = 260;

// The audio level changes every frame. It lives outside React state so that
// only the orb that is speaking re-renders.
let level = 0;
const listeners = new Set<() => void>();
function setLevel(next: number) {
  level = next;
  listeners.forEach((fn) => fn());
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const voiceLevel = () => level;

export function useVoiceLevel(enabled: boolean): number {
  return useSyncExternalStore(subscribe, () => (enabled ? level : 0), () => 0);
}

/** Moves the way talking does, for when the sound is off: syllables, phrases and breaths. */
export function murmur(now: number): number {
  const t = now / 1000;
  const syllables = 0.5 + 0.5 * Math.sin(t * 17 + 2.4 * Math.sin(t * 3.1));
  const phrase = 0.55 + 0.45 * Math.sin(t * 2.7 + Math.sin(t * 1.3));
  const breath = Math.sin(t * 1.15) > -0.82 ? 1 : 0.1;
  return Math.min(1, (0.14 + 0.72 * syllables * phrase) * breath);
}

export function useMurmur(active: boolean): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const step = (now: number) => {
      setValue(murmur(now));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [active]);
  return active ? value : 0;
}

/** Fetches recordings a moment before they are needed. */
export function prepareLines(lines: SpokenLine[]) {
  for (const { agent, text } of lines) recordedClip(agentVoiceId(agent), cleanForSpeech(text))?.catch(() => undefined);
}

interface SpeakOptions {
  /** Nobody pressed play for this, so it never waits for a download or reports a problem. */
  casual?: boolean;
}

export function useLandingVoice() {
  const [voice, setVoice] = useState<VoiceState>(IDLE);
  const runRef = useRef(0);
  const cancelRef = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    runRef.current += 1;
    cancelRef.current?.();
    cancelRef.current = null;
    setLevel(0);
    setVoice(IDLE);
  }, []);

  /** Resolves when the last line has been said, or something else took over. */
  const speak = useCallback(
    async (source: string, lines: SpokenLine[], { casual = false }: SpeakOptions = {}) => {
      stop();
      const run = runRef.current;
      const current = () => runRef.current === run;
      const sayable = lines
        .map((line) => ({ ...line, voice: agentVoiceId(line.agent), spoken: cleanForSpeech(line.text) }))
        .filter(({ voice: id, spoken }) => !casual || isRecorded(id, spoken) || kokoroEngine.getStatus().phase === "ready");
      if (sayable.length === 0) return;
      setVoice({ status: "loading", source, agent: null, cue: null });
      try {
        void primeAudio();
        for (const [index, { agent, voice: id, spoken, cue }] of sayable.entries()) {
          const result = await kokoroEngine.speak(id, spoken, { speed: agentSpeechSpeed(agent) });
          if (index > 0) await new Promise((resolve) => setTimeout(resolve, HANDOVER_MS));
          if (!current()) return;
          setVoice({ status: "playing", source, agent, cue: cue ?? null });
          const handle = playPcm(result.pcm, result.sampleRate, (next) => {
            // Speech fills only part of the spectrum, so lift it to use the orb's full range.
            if (current()) setLevel(Math.min(1, next * 2.1));
          });
          cancelRef.current = handle.cancel;
          await handle.done;
          if (!current()) return;
        }
        stop();
      } catch {
        if (!current()) return;
        setLevel(0);
        setVoice(casual ? IDLE : { status: "error", source, agent: null, cue: null });
      }
    },
    [stop]
  );

  useEffect(() => stop, [stop]);

  return { voice, speak, stop };
}
