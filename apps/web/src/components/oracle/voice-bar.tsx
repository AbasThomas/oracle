"use client";

import { useEffect, useState } from "react";
import { Pause, Play, SkipForward, Volume2, VolumeX } from "lucide-react";
import kokoroEngine, { type TtsEngineStatus } from "@/lib/tts/kokoro-client";
import { agentColor } from "@/lib/agent-colors";
import { agentLabel } from "@/lib/narration";
import type { VoiceSession } from "@/lib/voice-session";
import { LiveOrb } from "./live-orb";

const SPEEDS = [0.75, 1, 1.25, 1.5];

const iconButton =
  "flex h-11 w-11 [&[hidden]]:hidden shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-white/[0.1] hover:text-foreground disabled:cursor-not-allowed disabled:text-white/30 disabled:hover:bg-transparent";

/** Always on screen: who is speaking, what they're saying, and the controls. */
export function VoiceBar({ voice }: { voice: VoiceSession }) {
  const { state, play, pause, skip, setSpeed, setMuted } = voice;
  const [engine, setEngine] = useState<TtsEngineStatus>({ phase: "idle" });
  useEffect(() => kokoroEngine.subscribe(setEngine), []);

  const { playbackState, currentUtterance: line, queue, settings } = state;
  const busy = playbackState === "playing" || playbackState === "preparing";
  const loading = busy && engine.phase === "loading";
  const agent = line?.agentType.toUpperCase() ?? "ORACLE";
  const canPlay = busy || state.isPaused || playbackState === "failed" || queue.length > 0;

  const note = loading
    ? `Loading the voices${engine.downloadedBytes ? `, ${Math.round(engine.downloadedBytes / 1e6)} MB so far` : ""}`
    : playbackState === "failed"
      ? "The voice stopped working. Press play to try again, or skip this line."
      : line
        ? line.rawText
        : queue.length > 0
          ? engine.phase === "ready"
            ? `${queue.length} ${queue.length === 1 ? "update" : "updates"} to hear`
            : "Press play to listen."
          : state.hasSpoken
            ? "You're up to date."
            : "Nothing to hear yet.";

  return (
    <section
      aria-label="Voice controls"
      className="relative z-20 flex h-[68px] shrink-0 items-center gap-3 border-t border-border bg-background px-5 lg:gap-6 lg:px-11"
    >
      <button
        type="button"
        onClick={busy ? pause : play}
        disabled={!canPlay}
        aria-label={busy ? "Pause" : "Play"}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-black transition-colors hover:bg-white/85 disabled:cursor-not-allowed disabled:bg-white/20 disabled:text-white/50"
      >
        {busy ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
      </button>

      <div className="hidden sm:block">
        <LiveOrb
          agent={agent}
          state={state.isPlaying ? "speaking" : busy ? "thinking" : "completed"}
          speaking={state.isPlaying}
          size={36}
        />
      </div>
      <div className="min-w-0 flex-1">
        {line && (
          <p className="truncate text-sm font-semibold" style={{ color: agentColor(agent) }}>
            {agentLabel(agent)}
            {state.isPaused && <span className="font-normal text-secondary"> paused</span>}
          </p>
        )}
        <p className="truncate text-sm text-foreground">{note}</p>
      </div>

      {/* Nothing to skip or speed up until someone has spoken. */}
      <button
        type="button"
        onClick={skip}
        hidden={!line && !state.hasSpoken}
        disabled={!line}
        aria-label="Skip this line"
        className={iconButton}
      >
        <SkipForward className="h-5 w-5" />
      </button>
      <label className={`relative hidden shrink-0 items-center ${line || state.hasSpoken ? "sm:flex" : ""}`}>
        <span className="sr-only">Playback speed</span>
        <select
          value={settings.speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
          className="h-11 cursor-pointer rounded-full bg-background px-3 text-[15px] text-foreground hover:text-foreground"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() => setMuted(!settings.muted)}
        aria-pressed={settings.muted}
        aria-label={settings.muted ? "Unmute" : "Mute"}
        className={iconButton}
      >
        {settings.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
      </button>
    </section>
  );
}
