/**
 * Kokoro TTS worker — runs ONNX inference off the main thread so speech
 * generation never blocks orb animations or the rest of the app.
 *
 * Model: onnx-community/Kokoro-82M-v1.0-ONNX (browser-side, no API key,
 * transformers.js Cache API / IndexedDB caching — no HF hosted endpoints).
 */
type KokoroModule = typeof import("kokoro-js");
let kokoroModule: Promise<KokoroModule> | null = null;

// The self-contained browser bundle is served as a static asset and imported
// natively (webpackIgnore). Bundling it breaks ORT's dynamic import() of the
// jsep/wasm EP modules — "Cannot find module" at runtime.
function loadKokoroModule(): Promise<KokoroModule> {
  kokoroModule ??= import(/* webpackIgnore: true */ "/vendor/kokoro.web.js") as Promise<KokoroModule>;
  return kokoroModule;
}

// ORT assets live next to the bundle in /vendor/ (import.meta.url-relative).
function ortBase(): string {
  return typeof self.location?.origin === "string" && self.location.origin !== "null"
    ? `${self.location.origin}/vendor/`
    : "/vendor/";
}

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

export type WorkerInMessage =
  | { type: "load"; device?: "webgpu" | "wasm" }
  | { type: "speak"; id: number; voice: string; text: string; speed?: number }
  | { type: "warm"; id: number; voice: string; text: string; speed?: number }
  | { type: "cancel" };

type WorkerOutMessage =
  | { type: "progress"; file?: string; loaded?: number; total?: number; progress?: number }
  | {
      type: "ready";
      device: string;
      dtype: string;
      voices: string[];
      loadMs: number;
    }
  | { type: "load-error"; error: string }
  | {
      type: "audio-chunk";
      id: number;
      seq: number;
      pcm: ArrayBuffer;
      sampleRate: number;
    }
  | { type: "audio-done"; id: number; genMs: number }
  | { type: "speak-error"; id: number; error: string };

const post = (msg: WorkerOutMessage, transfer?: Transferable[]) =>
  (self as unknown as Worker).postMessage(msg, transfer ?? []);

async function detectDevice(
  forced?: "webgpu" | "wasm"
): Promise<"webgpu" | "wasm"> {
  if (forced) return forced;
  try {
    const nav = self as unknown as { navigator?: { gpu?: { requestAdapter(): Promise<unknown> } } };
    if (nav.navigator?.gpu) {
      const adapter = await nav.navigator.gpu.requestAdapter();
      if (adapter) return "webgpu";
    }
  } catch {
    // fall through to wasm
  }
  return "wasm";
}

let tts: InstanceType<KokoroModule["KokoroTTS"]> | null = null;
const loadStart = { t: 0 };

async function loadModel(forcedDevice?: "webgpu" | "wasm") {
  if (tts) return;
  loadStart.t = performance.now();
  const { KokoroTTS, env } = await loadKokoroModule();
  (env as unknown as { wasmPaths: string }).wasmPaths = ortBase();
  const device = await detectDevice(forcedDevice);
  // dtype must match the device: Q8/Q4 kernels are only correct on WASM —
  // on WebGPU they produce garbled, non-speech audio. fp32 is the
  // recommended WebGPU dtype (kokoro-js README); q8 stays for WASM.
  const dtype = device === "webgpu" ? "fp32" : "q8";
  post({ type: "progress", file: "__device__", loaded: 1, total: 1, progress: 100 });
  tts = await KokoroTTS.from_pretrained(MODEL_ID, {
    dtype: dtype as "fp32" | "fp16" | "q8" | "q4" | "q4f16",
    device: device as "wasm" | "webgpu",
    progress_callback: (p: Record<string, unknown>) => {
      post({
        type: "progress",
        file: typeof p.file === "string" ? p.file : undefined,
        loaded: typeof p.loaded === "number" ? p.loaded : undefined,
        total: typeof p.total === "number" ? p.total : undefined,
        progress: typeof p.progress === "number" ? p.progress : undefined,
      });
    },
  });
  post({
    type: "ready",
    device,
    dtype,
    voices: Object.keys(tts.voices),
    loadMs: Math.round(performance.now() - loadStart.t),
  });
  // Warm the ONNX session/kernels with a tiny utterance so the first real
  // speak doesn't pay session + kernel initialization cost.
  void tts.generate("Hi.", { voice: "af_heart" as never }).catch(() => {});
}

/**
 * Split text into speakable segments for streaming: sentences first, then
 * long sentences subdivided at clause boundaries so the first audio chunk
 * (and thus first audible sound) arrives as early as possible.
 */
function segmentText(text: string): string[] {
  const MAX_SEG = 180;
  const sentences =
    text.match(/[^.!?…]+[.!?…]+["'”’)\]]*\s*|[^.!?…]+$/g) ?? [text];
  const out: string[] = [];
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if (sentence.length <= MAX_SEG) {
      out.push(sentence);
      continue;
    }
    // Subdivide at clause punctuation (comma/semicolon/colon/dash followed
    // by space — hyphens inside words are untouched).
    const clauses = sentence
      .split(/(?<=[,;:])\s+|\s+[—–-]\s+/)
      .map((c) => c.trim())
      .filter(Boolean);
    let cur = "";
    for (const clause of clauses.length ? clauses : [sentence]) {
      const next = cur ? `${cur} ${clause}` : clause;
      if (next.length > MAX_SEG && cur) {
        out.push(cur);
        cur = clause;
      } else {
        cur = next;
      }
    }
    if (cur) out.push(cur);
  }
  return out.length ? out : [text];
}

self.addEventListener("message", (event: MessageEvent<WorkerInMessage>) => {
  const msg = event.data;
  if (msg.type === "load") {
    loadModel(msg.device).catch((err) => {
      post({
        type: "load-error",
        error: err instanceof Error ? err.message : String(err),
      });
    });
    return;
  }
  if (msg.type === "cancel") {
    // ONNX Runtime cannot abort an in-flight session.run; the client
    // discards stale results via its request epoch instead.
    return;
  }
  if (msg.type === "warm") {
    // Background pre-generation for the PCM cache: single generate() of the
    // full text (no segmentation — nobody hears it). Shares the chunk/done
    // protocol so the client caches the result like a normal speak.
    (async () => {
      if (!tts) {
        post({ type: "speak-error", id: msg.id, error: "Model not loaded" });
        return;
      }
      const t0 = performance.now();
      try {
        const audio = await tts.generate(msg.text, {
          voice: msg.voice as never,
          speed: msg.speed ?? 1,
        });
        const raw = audio as unknown as {
          audio?: Float32Array;
          waveform?: Float32Array;
          sampling_rate?: number;
        };
        const pcm = raw.audio ?? raw.waveform;
        if (!pcm) throw new Error("Empty audio returned");
        const sampleRate = raw.sampling_rate ?? 24000;
        const buffer = pcm.buffer.slice(
          pcm.byteOffset,
          pcm.byteOffset + pcm.byteLength
        ) as ArrayBuffer;
        post(
          { type: "audio-chunk", id: msg.id, seq: 0, pcm: buffer, sampleRate },
          [buffer]
        );
        post({ type: "audio-done", id: msg.id, genMs: Math.round(performance.now() - t0) });
      } catch (err) {
        post({
          type: "speak-error",
          id: msg.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
    return;
  }
  if (msg.type === "speak") {
    (async () => {
      if (!tts) {
        post({ type: "speak-error", id: msg.id, error: "Model not loaded" });
        return;
      }
      const t0 = performance.now();
      // Synthesize segment-by-segment (sentences, with long sentences split
      // at clause boundaries) so the client can start playback after the
      // first chunk instead of waiting for the whole utterance. NOTE:
      // tts.stream(string) hangs forever in kokoro-js — the internal
      // TextSplitterStream is never closed — so we segment + generate()
      // ourselves instead.
      const segments = segmentText(msg.text);
      let seq = 0;
      for (const segment of segments) {
        const audio = await tts.generate(segment, {
          voice: msg.voice as never,
          speed: msg.speed ?? 1,
        });
        // RawAudio from @huggingface/transformers: { audio: Float32Array, sampling_rate }
        const raw = audio as unknown as {
          audio?: Float32Array;
          waveform?: Float32Array;
          sampling_rate?: number;
        };
        const pcm = raw.audio ?? raw.waveform;
        const sampleRate = raw.sampling_rate ?? 24000;
        if (!pcm) continue;
        const buffer = pcm.buffer.slice(
          pcm.byteOffset,
          pcm.byteOffset + pcm.byteLength
        ) as ArrayBuffer;
        post(
          { type: "audio-chunk", id: msg.id, seq: seq++, pcm: buffer, sampleRate },
          [buffer]
        );
      }
      post({
        type: "audio-done",
        id: msg.id,
        genMs: Math.round(performance.now() - t0),
      });
    })().catch((err) => {
      post({
        type: "speak-error",
        id: msg.id,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }
});
