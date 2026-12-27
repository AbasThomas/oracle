/**
 * Kokoro TTS client — main-thread facade over kokoro.worker.ts.
 *
 * - Lazy-loads the model once (single ONNX session shared by all voices).
 * - Caches generated PCM per (voice, speed, text) so speech is never
 *   regenerated unnecessarily.
 * - One job in the worker at a time. Lines someone is waiting for go ahead of
 *   lines being prepared, and audio already being prepared is reused.
 */

import { isRecorded, recordedClip } from "./recorded";
import { shapeSpeech } from "./speech-shape";
import { addTone } from "./speech-tone";

export type TtsPhase = "idle" | "loading" | "ready" | "error";

export interface TtsEngineStatus {
  phase: TtsPhase;
  device?: "webgpu" | "wasm";
  dtype?: string;
  loadMs?: number;
  /** Approximate bytes downloaded for model files (per-file totals). */
  downloadedBytes?: number;
  voices?: string[];
  error?: string;
}

export interface SpeakResult {
  pcm: Float32Array<ArrayBuffer>;
  sampleRate: number;
  genMs: number;
  cached: boolean;
  durationSec: number;
}

/** Alias used by voice-session.ts and speech-player.ts. */
export type SpeechResult = SpeakResult;

/** Kept for backward compat with orb-lab. */
export interface SpeechHandle {
  done: Promise<void>;
  cancel(): void;
}

type StatusCallback = (s: TtsEngineStatus) => void;
type LevelCallback  = (level: number, freqData: Uint8Array) => void;

const MODEL_CACHE_LIMIT = 30;

type Pending = {
  text: string;
  onChunk?: (pcm: Float32Array<ArrayBuffer>, sampleRate: number) => void;
  chunks: Float32Array<ArrayBuffer>[];
  sampleRate: number;
  genMs: number;
  resolve: (r: SpeakResult) => void;
  reject: (e: Error) => void;
};

interface Job {
  key: string;
  voice: string;
  text: string;
  speed: number;
  /** Someone is waiting to hear this now. */
  urgent: boolean;
  started: boolean;
  onChunk?: (pcm: Float32Array<ArrayBuffer>, sampleRate: number) => void;
  promise: Promise<SpeakResult>;
  resolve: (r: SpeakResult) => void;
  reject: (e: Error) => void;
}

class KokoroEngine {
  private worker: Worker | null = null;
  private status: TtsEngineStatus = { phase: "idle" };
  private statusListeners = new Set<StatusCallback>();
  private levelListeners  = new Set<LevelCallback>();
  private pending  = new Map<number, Pending>();
  private seq      = 0;
  private jobs     = new Map<string, Job>();
  private abortSpeaker: (() => void) | null = null;
  private loadPromise: Promise<TtsEngineStatus> | null = null;
  private fileBytes  = new Map<string, number>();
  private audioCache = new Map<string, { pcm: Float32Array<ArrayBuffer>; sampleRate: number }>();

  getStatus(): TtsEngineStatus {
    return this.status;
  }

  /**
   * Subscribe to engine status changes (phase, voices, downloadedBytes…).
   * Used by orb-lab and any UI that shows model load progress.
   */
  subscribe(fn: StatusCallback): () => void {
    this.statusListeners.add(fn);
    fn(this.status);
    return () => this.statusListeners.delete(fn);
  }

  /**
   * Subscribe to per-frame audio level data while speech is playing.
   * Used by voice-session.ts to drive orb animations.
   */
  onLevel(fn: LevelCallback): () => void {
    this.levelListeners.add(fn);
    return () => this.levelListeners.delete(fn);
  }

  /** @internal — called by speech-player after each animation frame tick. */
  _notifyLevel(level: number, freqData: Uint8Array): void {
    for (const fn of this.levelListeners) fn(level, freqData);
  }

  private setStatus(patch: Partial<TtsEngineStatus>) {
    this.status = { ...this.status, ...patch };
    for (const fn of this.statusListeners) fn(this.status);
  }

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL("./kokoro.worker.ts", import.meta.url), {
        type: "module",
      });
      this.worker.onmessage = (e: MessageEvent) => this.onWorkerMessage(e.data as Record<string, unknown>);
      this.worker.onerror = (e) => {
        const message = e.message || "Worker error";
        this.loadPromise = null;
        this.worker?.terminate();
        this.worker = null;
        this.setStatus({ phase: "error", error: message });
        this.failAll(message);
      };
    }
    return this.worker;
  }

  private onWorkerMessage(msg: Record<string, unknown>) {
    switch (msg.type) {
      case "progress": {
        const file   = typeof msg.file   === "string" ? msg.file   : "__unknown__";
        const loaded = typeof msg.loaded === "number" ? msg.loaded : 0;
        if (file !== "__device__") {
          const prev = this.fileBytes.get(file) ?? 0;
          if (loaded > prev) this.fileBytes.set(file, loaded);
          this.setStatus({
            downloadedBytes: [...this.fileBytes.values()].reduce((a, b) => a + b, 0),
          });
        }
        break;
      }
      case "ready":
        this.setStatus({
          phase:   "ready",
          device:  msg.device  as "webgpu" | "wasm",
          dtype:   msg.dtype   as string,
          loadMs:  msg.loadMs  as number,
          voices:  msg.voices  as string[],
        });
        break;
      case "load-error":
        this.setStatus({ phase: "error", error: String(msg.error) });
        this.loadPromise = null;
        break;
      case "audio-chunk": {
        const id = msg.id as number;
        const p  = this.pending.get(id);
        if (!p) return; // stale — superseded by cancel/new speak
        const pcm = new Float32Array(msg.pcm as ArrayBuffer) as Float32Array<ArrayBuffer>;
        p.chunks.push(pcm);
        p.sampleRate = msg.sampleRate as number;
        p.onChunk?.(pcm, p.sampleRate);
        break;
      }
      case "audio-done": {
        const id = msg.id as number;
        const p  = this.pending.get(id);
        if (!p) return;
        this.pending.delete(id);
        p.genMs = msg.genMs as number;
        const total = p.chunks.reduce((n, c) => n + c.length, 0);
        const pcm = new Float32Array(total) as Float32Array<ArrayBuffer>;
        let offset = 0;
        for (const c of p.chunks) { pcm.set(c, offset); offset += c.length; }
        if (total === 0) { p.reject(new Error("Empty audio returned")); break; }
        const sampleRate = p.sampleRate || 24000;
        const shaped = addTone(shapeSpeech(pcm, sampleRate), sampleRate, p.text);
        p.resolve({
          pcm:         shaped,
          sampleRate,
          genMs:       p.genMs,
          cached:      false,
          durationSec: shaped.length / sampleRate,
        });
        break;
      }
      case "speak-error": {
        const id = msg.id as number;
        const p  = this.pending.get(id);
        if (!p) return;
        this.pending.delete(id);
        p.reject(new Error(String(msg.error)));
        break;
      }
    }
  }

  /**
   * Load the model once. Safe to call repeatedly — returns the same promise.
   * Accepts an optional `device` hint for the orb-lab load button.
   */
  load(opts: { device?: "webgpu" | "wasm" } = {}): Promise<TtsEngineStatus> {
    if (this.status.phase === "ready") return Promise.resolve(this.status);
    if (this.loadPromise) return this.loadPromise;
    this.setStatus({ phase: "loading", error: undefined, downloadedBytes: 0 });
    this.fileBytes.clear();
    const worker = this.ensureWorker();
    this.loadPromise = new Promise<TtsEngineStatus>((resolve, reject) => {
      let settled = false;
      const finish = (s: TtsEngineStatus) => {
        if (settled) return;
        settled = true;
        unsub();
        s.phase === "ready" ? resolve(s) : reject(new Error(s.error ?? "Model load failed"));
      };
      const unsub = this.subscribe((s) => {
        if (s.phase === "ready" || s.phase === "error") finish(s);
      });
      worker.postMessage({ type: "load", device: opts.device });
    });
    return this.loadPromise;
  }

  /**
   * Synthesize speech. A new call supersedes the previous speak(), whose
   * promise rejects with AbortError. Results are cached by (voice, speed, text),
   * and audio that warm() is already producing is reused, not started again.
   */
  async speak(
    voice: string,
    text: string,
    opts: {
      speed?: number;
      /** Called for each synthesized sentence chunk as it arrives. */
      onChunk?: (pcm: Float32Array<ArrayBuffer>, sampleRate: number) => void;
    } = {}
  ): Promise<SpeakResult> {
    const speed = opts.speed ?? 1;
    const key = `${voice}|${speed}|${text}`;
    this.abortSpeaker?.();
    this.abortSpeaker = null;

    const cached = this.audioCache.get(key);
    if (cached) {
      // Refresh its place so audio about to be played is evicted last.
      this.audioCache.delete(key);
      this.audioCache.set(key, cached);
      opts.onChunk?.(cached.pcm, cached.sampleRate);
      return {
        pcm: cached.pcm,
        sampleRate: cached.sampleRate,
        genMs: 0,
        cached: true,
        durationSec: cached.pcm.length / cached.sampleRate,
      };
    }

    const aborted = new Promise<never>((_, reject) => {
      this.abortSpeaker = () => reject(new DOMException("Superseded", "AbortError"));
    });
    aborted.catch(() => undefined);

    // Recorded ahead of time: no model needed. Not used at a pace someone has changed.
    const clip = speed > 0.85 && speed < 1.2 ? recordedClip(voice, text) : null;
    if (clip) {
      const ready = clip.then(({ pcm, sampleRate }) => {
        opts.onChunk?.(pcm, sampleRate);
        return { pcm, sampleRate, genMs: 0, cached: true, durationSec: pcm.length / sampleRate };
      });
      ready.catch(() => undefined);
      const played = await Promise.race([ready.catch(() => null), aborted]);
      if (played) return played;
    }

    const work = this.load().then(() => this.request(key, voice, text, speed, true, opts.onChunk));
    work.catch(() => undefined);
    return Promise.race([work, aborted]);
  }

  // ── One job in the worker at a time ─────────────────────────────────────

  /**
   * ONNX cannot abort a running inference, so jobs wait here instead of in the
   * worker, where a line someone is waiting for can go ahead of prepared ones.
   */
  private request(
    key: string,
    voice: string,
    text: string,
    speed: number,
    urgent: boolean,
    onChunk?: (pcm: Float32Array<ArrayBuffer>, sampleRate: number) => void
  ): Promise<SpeakResult> {
    const cached = this.audioCache.get(key);
    if (cached) {
      onChunk?.(cached.pcm, cached.sampleRate);
      return Promise.resolve({
        ...cached,
        genMs: 0,
        cached: true,
        durationSec: cached.pcm.length / cached.sampleRate,
      });
    }
    const existing = this.jobs.get(key);
    if (existing) {
      existing.urgent ||= urgent;
      if (onChunk) void existing.promise.then((r) => onChunk(r.pcm, r.sampleRate), () => undefined);
      return existing.promise;
    }
    let settle!: { resolve: (r: SpeakResult) => void; reject: (e: Error) => void };
    const promise = new Promise<SpeakResult>((resolve, reject) => (settle = { resolve, reject }));
    promise.catch(() => undefined);
    this.jobs.set(key, { key, voice, text, speed, urgent, onChunk, promise, ...settle, started: false });
    this.pump();
    return promise;
  }

  private pump() {
    if (this.status.phase !== "ready") return;
    const jobs = [...this.jobs.values()];
    if (jobs.some((j) => j.started)) return;
    const job = jobs.find((j) => j.urgent) ?? jobs[0];
    if (!job) return;
    job.started = true;
    const id = ++this.seq;
    const finish = () => {
      this.jobs.delete(job.key);
      this.pump();
    };
    this.pending.set(id, {
      text: job.text,
      onChunk: job.onChunk,
      chunks: [],
      sampleRate: 0,
      genMs: 0,
      resolve: (result) => {
        this.storeCache(job.key, result.pcm, result.sampleRate);
        job.resolve(result);
        finish();
      },
      reject: (error) => {
        job.reject(error);
        finish();
      },
    });
    this.ensureWorker().postMessage({
      type: job.onChunk ? "speak" : "warm",
      id,
      voice: job.voice,
      text: job.text,
      speed: job.speed,
    });
  }

  /** Check whether an utterance chunk is already cached in memory. */
  isCached(voice: string, text: string, speed = 1): boolean {
    return this.audioCache.has(`${voice}|${speed}|${text}`);
  }

  private storeCache(key: string, pcm: Float32Array<ArrayBuffer>, sampleRate: number) {
    this.audioCache.set(key, { pcm, sampleRate });
    if (this.audioCache.size > MODEL_CACHE_LIMIT) {
      const oldest = this.audioCache.keys().next().value;
      if (oldest) this.audioCache.delete(oldest);
    }
  }

  /**
   * Pre-generate an utterance into the PCM cache so a later speak() returns
   * instantly. `text` and `speed` are optional — if omitted, only the model
   * is loaded (useful when only a voice ID is known ahead of time).
   * Does nothing until the model is ready. Failures are silent: speak() will
   * generate on demand.
   */
  async warm(voice: string, text?: string, speed = 1): Promise<void> {
    if (!text) { await this.load().catch(() => undefined); return; }
    if (isRecorded(voice, text)) { await recordedClip(voice, text)?.catch(() => undefined); return; }
    if (this.status.phase !== "ready") return;
    await this.request(`${voice}|${speed}|${text}`, voice, text, speed, false).catch(() => undefined);
  }

  /**
   * Stop waiting for speech. Jobs that haven't started are dropped; the one in
   * the worker finishes and is cached, since it cannot be interrupted.
   */
  cancel(): void {
    this.abortSpeaker?.();
    this.abortSpeaker = null;
    for (const [key, job] of this.jobs) {
      if (job.started) continue;
      this.jobs.delete(key);
      job.reject(new DOMException("Cancelled", "AbortError") as unknown as Error);
    }
  }

  /** The worker died or the model failed: nothing in flight will ever finish. */
  private failAll(message: string) {
    const error = new Error(message);
    this.pending.clear();
    for (const [, job] of this.jobs) job.reject(error);
    this.jobs.clear();
  }
}

export const kokoroEngine = new KokoroEngine();

/** Convenience getter for code that imports the default export. */
export function getKokoroEngine(): KokoroEngine {
  return kokoroEngine;
}

export default kokoroEngine;
