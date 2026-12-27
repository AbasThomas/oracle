"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMicrophoneStream, useAudioAnalyser } from "react-ai-voice-visualizer";
import { AgentOrb } from "@/components/orb-lab/agent-orb";
import {
  LAB_AGENTS,
  ORB_STATES,
  statesFromEvent,
  type AgentOrbState,
  type LabAgent,
  type SseEventLike,
} from "@/lib/orb-lab";
import kokoroEngine, { type TtsEngineStatus, type SpeechHandle } from "@/lib/tts/kokoro-client";
import { primeAudio, createSpeechStreamer } from "@/lib/tts/speech-player";

type States = Record<string, AgentOrbState>;

const INITIAL: States = Object.fromEntries(LAB_AGENTS.map((a) => [a.id, "idle"]));

interface OrbExtras {
  volume?: number;
  audioData?: Uint8Array;
}

function LabPanel({
  states,
  extrasFor,
  speakingId,
  onAgentClick,
  onSpeak,
}: {
  states: States;
  extrasFor: (agentId: string) => OrbExtras;
  speakingId: string | null;
  onAgentClick: (id: string) => void;
  onSpeak: (agent: LabAgent) => void;
}) {
  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-6">
      <header className="mb-6 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-400">
          React AI Voice Visualizer
        </h2>
        <span className="text-[11px] text-zinc-600">
          canvas · simplex-noise
        </span>
      </header>
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5">
        {LAB_AGENTS.map((agent) => {
          const extras = extrasFor(agent.id);
          const speaking = speakingId === agent.id;
          return (
            <div key={agent.id} className="flex flex-col items-center gap-1">
              <button
                onClick={() => onAgentClick(agent.id)}
                className="group rounded-xl p-2 transition-colors hover:bg-zinc-900/60"
                title="Click to cycle state"
              >
                <AgentOrb
                  agent={agent}
                  state={states[agent.id] ?? "idle"}
                  volume={extras.volume}
                  audioData={extras.audioData}
                  size={92}
                />
              </button>
              <button
                onClick={() => onSpeak(agent)}
                disabled={speaking}
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium tracking-wide transition-colors ${
                  speaking ? "animate-pulse" : "border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200"
                }`}
                style={
                  speaking
                    ? { borderColor: agent.color, color: agent.color }
                    : undefined
                }
                title={`Speak as ${agent.name} (${agent.voice})`}
              >
                {speaking ? "● speaking" : `speak · ${agent.voice}`}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function OrbLabPage() {
  const [states, setStates] = useState<States>(INITIAL);
  const [analysisId, setAnalysisId] = useState("");
  const [connected, setConnected] = useState(false);
  const [sseError, setSseError] = useState<string | null>(null);
  const [eventCount, setEventCount] = useState(0);
  const esRef = useRef<EventSource | null>(null);

  // Phase 4 — real microphone drive (no fake voice).
  const mic = useMicrophoneStream();
  const analyser = useAudioAnalyser(mic.stream);
  const audioActive = mic.isActive;

  // Kokoro TTS state.
  const [tts, setTts] = useState<TtsEngineStatus>({ phase: "idle" });
  const [speechUi, setSpeechUi] = useState<{
    agentId: string;
    level: number;
    freq: Uint8Array;
  } | null>(null);
  // Agent currently synthesizing or playing — used to disable other speak
  // buttons so a click can't silently cancel an in-flight generation.
  const [busyAgent, setBusyAgent] = useState<string | null>(null);
  const [ttsLog, setTtsLog] = useState<string[]>([]);
  const statesRef = useRef(states);
  statesRef.current = states;
  const speechHandleRef = useRef<import("@/lib/tts/speech-player").SpeechStreamer | null>(null);
  const activeCallRef = useRef<{ agentId: string; prev: AgentOrbState } | null>(null);
  const lastLevelTs = useRef(0);

  useEffect(() => kokoroEngine.subscribe(setTts), []);

  // Once the model is ready, pre-generate every agent's phrase into the PCM
  // cache so speak buttons play back instantly (zero synthesis delay).
  // warm() skips itself whenever a real speak is in flight.
  useEffect(() => {
    if (tts.phase !== "ready") return;
    let cancelled = false;
    void (async () => {
      for (const agent of LAB_AGENTS) {
        if (cancelled) return;
        await kokoroEngine.warm(agent.voice, agent.phrase, agent.speed);
        // Throttle: let the GPU breathe and yield to any real speak request.
        await new Promise((r) => setTimeout(r, 250));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tts.phase]);

  const addLog = useCallback((line: string) => {
    setTtsLog((prev) => [line, ...prev].slice(0, 6));
  }, []);

  const stopSpeech = useCallback(() => {
    kokoroEngine.cancel();
    speechHandleRef.current?.cancel();
  }, []);

  const speakAgent = useCallback(
    async (agent: LabAgent) => {
      // Prime AudioContext while the click's user activation is still valid —
      // speak() awaits model inference, which would expire it.
      primeAudio();
      // Interrupt anything currently speaking/generating.
      stopSpeech();
      const call = {
        agentId: agent.id,
        prev: statesRef.current[agent.id] ?? ("idle" as AgentOrbState),
      };
      activeCallRef.current = call;
      setBusyAgent(agent.id);
      setStates((p) => ({ ...p, [agent.id]: "speaking" }));
      try {
        // Streamer queues each synthesized sentence so playback starts on the
        // first chunk instead of waiting for the whole utterance.
        const streamer = createSpeechStreamer((level, freq) => {
          const now = performance.now();
          if (now - lastLevelTs.current < 33) return; // ~30fps UI updates
          lastLevelTs.current = now;
          setSpeechUi({ agentId: agent.id, level, freq });
        });
        speechHandleRef.current = streamer;
        const res = await kokoroEngine.speak(agent.voice, agent.phrase, {
          speed: agent.speed,
          onChunk: (pcm: Float32Array) => streamer.push(pcm),
        });
        streamer.flush();
        addLog(
          `${agent.name} · ${agent.voice}: ${res.genMs}ms gen${res.cached ? " · cache hit" : ""} · ${res.durationSec.toFixed(1)}s`
        );
        await new Promise<void>((resolve) => setTimeout(resolve, res.durationSec * 1000 + 200));
      } catch (err) {
        const e = err as Error;
        if (e.name !== "AbortError") addLog(`TTS error (${agent.voice}): ${e.message}`);
      } finally {
        if (activeCallRef.current === call) {
          activeCallRef.current = null;
          speechHandleRef.current = null;
          setBusyAgent(null);
          setSpeechUi(null);
          setStates((p) => ({ ...p, [agent.id]: call.prev }));
        }
      }
    },
    [addLog, stopSpeech]
  );

  // Cleanup on unmount.
  useEffect(
    () => () => {
      esRef.current?.close();
      kokoroEngine.cancel();
      speechHandleRef.current?.cancel();
    },
    []
  );

  const setAll = useCallback((s: AgentOrbState) => {
    setStates(Object.fromEntries(LAB_AGENTS.map((a) => [a.id, s])));
  }, []);

  const cycleAgent = useCallback((id: string) => {
    setStates((prev) => {
      const order: AgentOrbState[] = ["idle", "thinking", "speaking", "listening", "completed"];
      const cur = prev[id] ?? "idle";
      return { ...prev, [id]: order[(order.indexOf(cur) + 1) % order.length] };
    });
  }, []);

  const connectSse = useCallback(() => {
    const id = analysisId.trim();
    if (!id) return;
    esRef.current?.close();
    setSseError(null);
    const es = new EventSource(`/api/v1/analyses/${id}/events`, { withCredentials: true });
    esRef.current = es;
    es.onopen = () => setConnected(true);
    es.onerror = () => {
      setConnected(false);
      setSseError("Stream error — is the analysis ID valid and are you signed in?");
    };
    es.onmessage = (e: MessageEvent) => {
      try {
        const event = JSON.parse(e.data) as SseEventLike & { timestamp?: string };
        setEventCount((n) => n + 1);
        const patch = statesFromEvent(event);
        if (Object.keys(patch).length > 0) {
          setStates((prev) => ({ ...prev, ...patch }));
        }
      } catch {
        // ignore malformed events
      }
    };
  }, [analysisId]);

  const volume = useMemo(() => analyser.volume, [analyser.volume]);

  // Per-agent orb drive: TTS amplitude wins for the speaking agent,
  // otherwise the mic level (when active) applies to all agents.
  const extrasFor = useCallback(
    (agentId: string): OrbExtras => ({
      volume:
        speechUi?.agentId === agentId
          ? speechUi.level
          : audioActive
            ? volume
            : undefined,
      audioData:
        speechUi?.agentId === agentId
          ? speechUi.freq
          : audioActive
            ? analyser.frequencyData
            : undefined,
    }),
    [speechUi, audioActive, volume, analyser.frequencyData]
  );

  const ttsReady = tts.phase === "ready";
  const ttsBusy = tts.phase === "loading" || speechUi !== null;

  return (
    <main className="min-h-screen bg-[#07070d] text-zinc-100">
      <div className="mx-auto max-w-6xl px-6 py-10">
        <header className="mb-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-cyan-400">
            ORACLE · Orb Lab
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">
            Animated Agent Interface — Prototype
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400">
            Five agents, each with an independent orb. Click an orb to cycle its
            state manually, or connect a real analysis to drive states from live
            SSE events — no simulated activity.
          </p>
        </header>

        {/* Controls */}
        <div className="mb-8 flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            All agents:
          </span>
          {ORB_STATES.map((s) => (
            <button
              key={s.id}
              onClick={() => setAll(s.id)}
              title={s.hint}
              className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-300 transition-colors hover:border-cyan-500 hover:text-cyan-300"
            >
              {s.label}
            </button>
          ))}
          <button
            onClick={() => setStates(INITIAL)}
            className="rounded-full border border-zinc-800 px-3 py-1 text-xs text-zinc-500 hover:text-zinc-300"
          >
            Reset
          </button>
        </div>

        {/* SSE + mic controls */}
        <div className="mb-8 flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
          <div className="flex items-center gap-2">
            <input
              value={analysisId}
              onChange={(e) => setAnalysisId(e.target.value)}
              placeholder="Analysis ID for live SSE…"
              className="w-72 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-cyan-500 focus:outline-none"
            />
            <button
              onClick={connectSse}
              className="rounded-lg bg-cyan-500/90 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-cyan-400"
            >
              Connect
            </button>
            {connected && (
              <button
                onClick={() => {
                  esRef.current?.close();
                  setConnected(false);
                }}
                className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200"
              >
                Disconnect
              </button>
            )}
          </div>
          <div className="mx-2 h-5 w-px bg-zinc-800" />
          <button
            onClick={() => (mic.isActive ? mic.stop() : void mic.start().catch(() => {}))}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              audioActive
                ? "bg-rose-500/90 text-white hover:bg-rose-400"
                : "border border-zinc-700 text-zinc-300 hover:border-rose-400 hover:text-rose-300"
            }`}
          >
            {audioActive ? "■ Stop mic" : "● Start mic"}
          </button>
          <span className="text-[11px] text-zinc-500">
            {connected
              ? `Live — ${eventCount} events received`
              : sseError ?? "SSE off — demo states only"}
            {audioActive ? " · mic driving orb amplitude" : ""}
          </span>
        </div>

        {/* Kokoro TTS — browser-side, WebGPU→WASM, no API key */}
        <div className="mb-8 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Voice · Kokoro-82M
            </span>
            {tts.phase === "idle" && (
              <button
                onClick={() =>
                  void kokoroEngine
                    .load({
                      device:
                        new URLSearchParams(window.location.search).get("tts") === "wasm"
                          ? "wasm"
                          : undefined,
                    })
                    .catch(() => {})
                }
                className="rounded-lg bg-violet-500/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-400"
              >
                Load model
              </button>
            )}
            {tts.phase === "loading" && (
              <span className="text-xs text-zinc-400">
                Loading… {tts.downloadedBytes ? `${(tts.downloadedBytes / 1e6).toFixed(0)} MB` : ""}
              </span>
            )}
            {ttsReady && (
              <span className="text-xs text-emerald-400">
                Ready · {tts.device} · {tts.dtype} · {(tts.loadMs! / 1000).toFixed(1)}s load
                {tts.downloadedBytes ? ` · ${(tts.downloadedBytes / 1e6).toFixed(0)} MB` : ""}
              </span>
            )}
            {tts.phase === "error" && (
              <span className="text-xs text-rose-400">Error: {tts.error}</span>
            )}
            <button
              onClick={stopSpeech}
              disabled={!ttsBusy}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                ttsBusy
                  ? "bg-rose-500/90 text-white hover:bg-rose-400"
                  : "border border-zinc-700 text-zinc-500"
              }`}
            >
              ■ Stop speech
            </button>
          </div>
          {ttsLog.length > 0 && (
            <div className="mt-3 space-y-0.5 font-mono text-[11px] text-zinc-500">
              {ttsLog.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          )}
        </div>

        {/* Voice visualizer panel */}
        <LabPanel
          states={states}
          extrasFor={extrasFor}
          speakingId={speechUi?.agentId ?? null}
          onAgentClick={cycleAgent}
          onSpeak={(a) => void speakAgent(a)}
        />

        <footer className="mt-8 text-[11px] leading-relaxed text-zinc-600">
          Voice: Kokoro-82M runs 100% in-browser via kokoro-js
          (onnx-community/Kokoro-82M-v1.0-ONNX, Q8/WASM or FP32/WebGPU in a Web
          Worker — no API key, no hosted inference). Speak buttons synthesize
          each agent&apos;s line in its own voice; orb amplitude is driven by the
          real PCM through an AnalyserNode. Click another agent&apos;s speak
          button to interrupt. The mic toggle still drives all orbs via real
          microphone FFT data.
        </footer>
      </div>
    </main>
  );
}
