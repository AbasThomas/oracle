/**
 * SpeechPlayer — Web Audio API layer for playing PCM output from KokoroEngine.
 *
 * Exports:
 *   primeAudio()          — creates/resumes an AudioContext in a user-gesture
 *   playPcm()             — plays a Float32Array of PCM audio
 *   createSpeechStreamer() — gapless streaming playback with level callbacks
 */

export interface PlayHandle {
  done: Promise<void>;
  cancel(): void;
}

type LevelCallback = (level: number, freqData: Uint8Array) => void;

export interface SpeechStreamer {
  push(chunk: Float32Array): void;
  flush(): void;
  cancel(): void;
}

// Shared AudioContext and master GainNode — one per page lifetime
let _ctx: AudioContext | null = null;
let _masterGain: GainNode | null = null;
let _masterVolume = 1.0;

function getAudioContext(): AudioContext {
  if (!_ctx) {
    _ctx = new AudioContext();
    _masterGain = _ctx.createGain();
    _masterGain.gain.value = _masterVolume;
    _masterGain.connect(_ctx.destination);
  }
  return _ctx;
}

function getMasterGain(): GainNode {
  const ctx = getAudioContext();
  if (!_masterGain) {
    _masterGain = ctx.createGain();
    _masterGain.gain.value = _masterVolume;
    _masterGain.connect(ctx.destination);
  }
  return _masterGain;
}

/** Set master output volume (0..1). Applies immediately to active playback. */
export function setMasterVolume(volume: number): void {
  _masterVolume = Math.max(0, Math.min(1, volume));
  if (_masterGain && _ctx) {
    _masterGain.gain.setValueAtTime(_masterVolume, _ctx.currentTime);
  }
}

/** True when the browser AudioContext is already unlocked and running. */
export function isAudioUnlocked(): boolean {
  return !!_ctx && _ctx.state === "running";
}

/**
 * Must be called from a user-gesture handler (click, keydown) before any audio
 * plays. Resumes the shared AudioContext and returns true if running.
 */
export async function primeAudio(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const ctx = getAudioContext();
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === "running";
}

/** Holds all playback at the current sample. primeAudio() carries on from there. */
export async function pauseAudio(): Promise<void> {
  if (_ctx?.state === "running") await _ctx.suspend().catch(() => undefined);
}

/**
 * Play a Float32Array of mono PCM audio at the given sample rate.
 * Returns a handle with a `done` promise and a `cancel()` method.
 */
export function playPcm(
  pcm: Float32Array,
  sampleRate: number,
  onLevel?: LevelCallback,
  onStart?: () => void
): PlayHandle {
  if (typeof window === "undefined" || pcm.length === 0) {
    return { done: Promise.resolve(), cancel: () => undefined };
  }

  const ctx = getAudioContext();
  const dest = getMasterGain();
  if (ctx.state === "suspended") void ctx.resume();

  const buffer = ctx.createBuffer(1, pcm.length, sampleRate);
  buffer.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  // Lets an interrupted voice trail off instead of being cut mid-word.
  const out = ctx.createGain();
  out.connect(dest);

  let analyser: AnalyserNode | null = null;
  let rafId = 0;

  if (onLevel) {
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    analyser.connect(out);

    const freqData = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (!analyser) return;
      analyser.getByteFrequencyData(freqData);
      const sum = freqData.reduce((a, b) => a + b, 0);
      const level = Math.min(1, sum / (freqData.length * 255));
      onLevel(level, freqData);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  } else {
    source.connect(out);
  }

  let settled = false;
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
  });

  source.onended = () => {
    out.disconnect();
    if (settled) return;
    cancelAnimationFrame(rafId);
    if (onLevel) onLevel(0, new Uint8Array(128));
    resolveDone();
  };

  source.start();
  onStart?.();

  const cancel = () => {
    try {
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      source.stop(ctx.currentTime + 0.14);
    } catch {
      // already stopped
    }
    cancelAnimationFrame(rafId);
    if (onLevel) onLevel(0, new Uint8Array(128));
    resolveDone();
  };

  return { done, cancel };
}

/**
 * Creates a gapless streaming player.
 * Push Float32Array chunks as they arrive; call flush() when done.
 * onLevel is called each animation frame with the current amplitude level.
 */
export function createSpeechStreamer(onLevel: LevelCallback): SpeechStreamer {
  if (typeof window === "undefined") {
    return {
      push: () => undefined,
      flush: () => undefined,
      cancel: () => undefined,
    };
  }

  const ctx = getAudioContext();
  if (ctx.state === "suspended") void ctx.resume();

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.connect(ctx.destination);

  const freqData = new Uint8Array(analyser.frequencyBinCount);
  let rafId = 0;
  let cancelled = false;
  let nextStartTime = ctx.currentTime;

  const tick = () => {
    if (cancelled) return;
    analyser.getByteFrequencyData(freqData);
    const sum = freqData.reduce((a, b) => a + b, 0);
    const level = Math.min(1, sum / (freqData.length * 255));
    onLevel(level, new Uint8Array(freqData));
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);

  const activeSources: AudioBufferSourceNode[] = [];

  const push = (chunk: Float32Array) => {
    if (cancelled || chunk.length === 0) return;
    const buffer = ctx.createBuffer(1, chunk.length, 24000);
    buffer.copyToChannel(chunk as Float32Array<ArrayBuffer>, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(analyser);

    const startAt = Math.max(nextStartTime, ctx.currentTime);
    source.start(startAt);
    nextStartTime = startAt + buffer.duration;
    activeSources.push(source);
  };

  const flush = () => {
    // No-op; sources scheduled via Web Audio scheduling
  };

  const cancel = () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
    onLevel(0, new Uint8Array(128));
    for (const s of activeSources) {
      try { s.stop(); } catch { /* already stopped */ }
    }
    activeSources.length = 0;
  };

  return { push, flush, cancel };
}
