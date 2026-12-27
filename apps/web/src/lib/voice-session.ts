"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import kokoroEngine from "@/lib/tts/kokoro-client";
import { isAudioUnlocked, pauseAudio, playPcm, primeAudio, setMasterVolume } from "@/lib/tts/speech-player";
import {
  agentSpeechSpeed,
  agentVoiceIdRuntime,
  applyRuntimeVoices,
  chunkForTTS,
} from "@/lib/tts/speech-composer";
import { setVoiceLevel } from "@/lib/voice-level";

// ─── Types ────────────────────────────────────────────────────────────────────

export type VoiceStage = "WELCOME" | "INVESTIGATION" | "DEBATE" | "VERDICT" | "PREDICTIONS";

export type PlaybackState = "idle" | "preparing" | "ready" | "playing" | "paused" | "completed" | "failed";

export interface VoiceSettings {
  /** Multiplies each agent's own pace. 1 is normal. */
  speed: number;
  muted: boolean;
}

export interface Utterance {
  id: string;
  agentType: string;
  /** What is spoken. */
  text: string;
  /** What is shown. */
  rawText: string;
  stage: VoiceStage;
  /** Silence before this line, in ms, after whoever spoke last. */
  gap?: number;
  /** Nudges the agent's own pace for this line. 1 is unchanged. */
  pace?: number;
}

export interface VoiceSessionState {
  stage: VoiceStage;
  playbackState: PlaybackState;
  settings: VoiceSettings;
  queue: Utterance[];
  currentUtterance: Utterance | null;
  /** Set only while sound is coming out. */
  currentAgentType: string | null;
  isPlaying: boolean;
  isPaused: boolean;
  /** The person has asked to listen, so new lines play by themselves. */
  listening: boolean;
  /** At least one line has been spoken in this stage. */
  hasSpoken: boolean;
  error: string | null;
}

const LISTEN_KEY = "oracle_listen";
const SPEED_KEY = "oracle_voice_speed";

/** Whether this person chose to listen last time. */
export function prefersListening(): boolean {
  try {
    return localStorage.getItem(LISTEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function setPrefersListening(on: boolean) {
  remember(LISTEN_KEY, on ? "1" : "0");
}

/** Call from a click. Unlocks audio and starts loading voices ahead of time. */
export function warmVoicesFromClick() {
  if (!prefersListening()) return;
  void primeAudio();
  void kokoroEngine.load().catch(() => undefined);
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private windows can refuse storage. The choice just isn't remembered.
  }
}

const INITIAL: VoiceSessionState = {
  stage: "WELCOME",
  playbackState: "idle",
  settings: { speed: 1, muted: false },
  queue: [],
  currentUtterance: null,
  currentAgentType: null,
  isPlaying: false,
  isPaused: false,
  listening: false,
  hasSpoken: false,
  error: null,
};

/** How many upcoming chunks to keep synthesized ahead of the speaker. */
const PREPARE_AHEAD = 3;

const DEFAULT_GAP_MS = 320;
/** A breath between two pieces of the same line. Uneven, as breaths are. */
const breath = (index: number) => 150 + ((index * 67) % 90);

const SILENT = { currentAgentType: null, isPlaying: false } as const;

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * One voice for one analysis. Lines come in as an ordered list per stage
 * (`sync`), play one at a time, and the next ones are synthesized while the
 * current one plays.
 */
export function useVoiceSession() {
  const [state, setState] = useState<VoiceSessionState>(INITIAL);
  const stateRef = useRef(state);

  /** Updates the ref first so back-to-back calls always see the latest state. */
  const commit = useCallback((patch: Partial<VoiceSessionState>) => {
    stateRef.current = { ...stateRef.current, ...patch };
    setState(stateRef.current);
  }, []);

  /** Bumped whenever playback is interrupted. Older runs notice and stop. */
  const run = useRef(0);
  const cancelAudio = useRef<(() => void) | null>(null);
  const spoken = useRef(new Set<string>());
  const wake = useRef<(() => void) | null>(null);

  const interrupt = useCallback(() => {
    run.current += 1;
    kokoroEngine.cancel();
    cancelAudio.current?.();
    cancelAudio.current = null;
    wake.current?.();
    wake.current = null;
    setVoiceLevel(0);
  }, []);

  useEffect(() => {
    const settings = { ...INITIAL.settings };
    try {
      const speed = Number(localStorage.getItem(SPEED_KEY));
      if (speed >= 0.5 && speed <= 2) settings.speed = speed;
    } catch {
      // Defaults are fine.
    }
    setMasterVolume(1);
    commit({ settings, listening: prefersListening() && isAudioUnlocked() });
    const unsubscribe = kokoroEngine.subscribe((status) => {
      if (status.phase === "ready" && status.voices?.length) applyRuntimeVoices(status.voices);
    });
    return () => {
      unsubscribe();
      interrupt();
      void primeAudio(); // never leave the shared audio context suspended
    };
  }, [commit, interrupt]);

  // ── Synthesis ahead of time ───────────────────────────────────────────────

  const voiceFor = useCallback(
    (agentType: string, pace = 1) => ({
      voice: agentVoiceIdRuntime(agentType),
      speed: Number((agentSpeechSpeed(agentType) * pace * stateRef.current.settings.speed).toFixed(3)),
    }),
    [],
  );

  const prepareAhead = useCallback(
    (restOfCurrent: string[] = [], current?: Utterance) => {
      const upcoming = [
        ...(current ? restOfCurrent.map((text) => ({ line: current, text })) : []),
        ...stateRef.current.queue
          .slice(0, PREPARE_AHEAD)
          .flatMap((line) => chunkForTTS(line.text).map((text) => ({ line, text }))),
      ].slice(0, PREPARE_AHEAD);
      for (const { line, text } of upcoming) {
        const { voice, speed } = voiceFor(line.agentType, line.pace);
        void kokoroEngine.warm(voice, text, speed);
      }
    },
    [voiceFor],
  );

  // ── Playback loop ─────────────────────────────────────────────────────────

  const playFromQueue = useCallback(
    async (first?: Utterance) => {
      // Opening lines are recorded, so they play while the voices are still loading.
      void kokoroEngine.load().catch(() => undefined);
      const id = ++run.current;
      const live = () => run.current === id;
      const whilePaused = async () => {
        while (live() && stateRef.current.isPaused) {
          await new Promise<void>((resolve) => (wake.current = resolve));
        }
      };

      /** When the last sound ended. The first line of a run starts at once. */
      let quietSince: number | null = null;
      const pauseFor = async (ms: number) => {
        if (quietSince === null) return;
        // Time already spent synthesizing counts towards the pause.
        const left = quietSince + ms / stateRef.current.settings.speed - performance.now();
        if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
      };

      let next: Utterance | undefined = first;
      for (;;) {
        if (!next) {
          const [head, ...rest] = stateRef.current.queue;
          if (!head) break;
          next = head;
          commit({ queue: rest });
        }
        const utterance = next;
        next = undefined;
        const agentType = utterance.agentType.toUpperCase();
        commit({ ...SILENT, playbackState: "preparing", currentUtterance: utterance, error: null });

        try {
          const chunks = chunkForTTS(utterance.text);
          for (let i = 0; i < chunks.length; i += 1) {
            const { voice, speed } = voiceFor(agentType, utterance.pace);
            const audio = await kokoroEngine.speak(voice, chunks[i], { speed });
            if (!live()) return;
            prepareAhead(chunks.slice(i + 1), utterance);
            await pauseFor(i > 0 ? breath(i) : (utterance.gap ?? DEFAULT_GAP_MS));
            await whilePaused();
            if (!live()) return;
            const handle = playPcm(
              audio.pcm,
              audio.sampleRate,
              (level, freq) => {
                if (live() && !stateRef.current.isPaused) setVoiceLevel(level, freq);
              },
              () => {
                if (live())
                  commit({
                    playbackState: "playing",
                    isPlaying: true,
                    currentAgentType: agentType,
                    hasSpoken: true,
                  });
              },
            );
            cancelAudio.current = handle.cancel;
            await handle.done;
            if (!live()) return;
            cancelAudio.current = null;
            quietSince = performance.now();
          }
        } catch (error) {
          if (!live() || (error instanceof DOMException && error.name === "AbortError")) return;
          console.error("[voice]", error);
          setVoiceLevel(0);
          // Keep the line so it can be retried or skipped.
          commit({
            ...SILENT,
            playbackState: "failed",
            error: error instanceof Error ? error.message : "Speech failed",
          });
          return;
        }

        spoken.current.add(utterance.id);
        setVoiceLevel(0);
        commit({ ...SILENT, currentUtterance: null });
      }
      commit({ ...SILENT, playbackState: "completed", currentUtterance: null });
    },
    [commit, prepareAhead, voiceFor],
  );

  const idle = () => {
    const { playbackState } = stateRef.current;
    return playbackState === "idle" || playbackState === "ready" || playbackState === "completed";
  };

  // ── Public API ────────────────────────────────────────────────────────────

  /**
   * The full ordered script for a stage, as known right now. Lines already
   * spoken are skipped; everything else is queued in the order given. Call it
   * again whenever the script grows. Ignored for any stage but the current one.
   */
  const sync = useCallback(
    (lines: Utterance[], stage: VoiceStage) => {
      const s = stateRef.current;
      if (s.stage !== stage) return;
      const queue = lines.filter((u) => !spoken.current.has(u.id) && u.id !== s.currentUtterance?.id);
      const same =
        queue.length === s.queue.length &&
        queue.every((u, i) => u.id === s.queue[i].id && u.text === s.queue[i].text);
      if (same) return;
      commit({ queue, playbackState: idle() && queue.length > 0 ? "ready" : s.playbackState });
      if (queue.length === 0) return;
      if (idle()) {
        if (s.listening) void playFromQueue();
      } else {
        prepareAhead();
      }
    },
    [commit, playFromQueue, prepareAhead],
  );

  const listen = useCallback(() => {
    remember(LISTEN_KEY, "1");
    commit({ listening: true });
  }, [commit]);

  const play = useCallback(() => {
    listen();
    void primeAudio().then(() => {
      const s = stateRef.current;
      if (s.isPaused) {
        commit({
          isPaused: false,
          playbackState: cancelAudio.current ? "playing" : "preparing",
          ...(cancelAudio.current && s.currentUtterance
            ? { isPlaying: true, currentAgentType: s.currentUtterance.agentType.toUpperCase() }
            : {}),
        });
        wake.current?.();
        wake.current = null;
      } else if (s.playbackState === "failed" && s.currentUtterance) {
        void playFromQueue(s.currentUtterance);
      } else if (idle() && s.queue.length > 0) {
        void playFromQueue();
      }
    });
  }, [commit, listen, playFromQueue]);

  /** Holds the current word. `play` carries on from the same place. */
  const pause = useCallback(() => {
    if (!stateRef.current.currentUtterance || stateRef.current.isPaused) return;
    commit({ ...SILENT, isPaused: true, playbackState: "paused" });
    setVoiceLevel(0);
    void pauseAudio();
  }, [commit]);

  const start = useCallback(
    (first?: Utterance) => {
      interrupt();
      listen();
      commit({ ...SILENT, isPaused: false, currentUtterance: null, error: null, playbackState: "ready" });
      void primeAudio().then(() => playFromQueue(first));
    },
    [commit, interrupt, listen, playFromQueue],
  );

  const skip = useCallback(() => {
    const { currentUtterance } = stateRef.current;
    if (currentUtterance) spoken.current.add(currentUtterance.id);
    start();
  }, [start]);

  /** Starts at one line of a script and carries on to the end of it. */
  const playFrom = useCallback(
    (id: string, script: Utterance[]) => {
      const at = script.findIndex((u) => u.id === id);
      if (at < 0) return;
      script.forEach((u, i) => (i < at ? spoken.current.add(u.id) : spoken.current.delete(u.id)));
      interrupt();
      commit({ queue: script.slice(at) });
      start();
    },
    [commit, interrupt, start],
  );

  const setStage = useCallback(
    (stage: VoiceStage) => {
      if (stateRef.current.stage === stage) return;
      interrupt();
      void primeAudio();
      commit({
        ...SILENT,
        stage,
        queue: [],
        currentUtterance: null,
        isPaused: false,
        hasSpoken: false,
        error: null,
        playbackState: "idle",
      });
    },
    [commit, interrupt],
  );

  const setSpeed = useCallback(
    (speed: number) => {
      remember(SPEED_KEY, String(speed));
      commit({ settings: { ...stateRef.current.settings, speed } });
      prepareAhead();
    },
    [commit, prepareAhead],
  );

  const setMuted = useCallback(
    (muted: boolean) => {
      setMasterVolume(muted ? 0 : 1);
      commit({ settings: { ...stateRef.current.settings, muted } });
    },
    [commit],
  );

  return useMemo(
    () => ({ state, sync, play, pause, skip, playFrom, setStage, setSpeed, setMuted }),
    [state, sync, play, pause, skip, playFrom, setStage, setSpeed, setMuted],
  );
}

export type VoiceSession = ReturnType<typeof useVoiceSession>;
