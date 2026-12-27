import clips from "./recorded.json";

/**
 * Lines recorded ahead of time with the same voices, served from /voice. They are
 * a few kilobytes each and start at once, with no voice model to download.
 * Anything not listed in recorded.json falls back to generating speech live.
 */

export interface Clip {
  pcm: Float32Array<ArrayBuffer>;
  sampleRate: number;
}

const FILES = clips as Record<string, string>;
const SAMPLE_RATE = 24000;
const loaded = new Map<string, Promise<Clip>>();

/** `text` is what is actually spoken, after cleanForSpeech. */
export const isRecorded = (voice: string, text: string) => `${voice}|${text}` in FILES;

export function recordedClip(voice: string, text: string): Promise<Clip> | null {
  const file = FILES[`${voice}|${text}`];
  if (!file) return null;
  let clip = loaded.get(file);
  if (!clip) {
    clip = fetch(`/voice/${file}`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`Clip ${r.status}`))))
      // An offline context decodes without needing a click first.
      .then((data) => new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(data))
      .then((buffer) => ({ pcm: buffer.getChannelData(0).slice() as Float32Array<ArrayBuffer>, sampleRate: buffer.sampleRate }));
    loaded.set(file, clip);
    clip.catch(() => loaded.delete(file));
  }
  return clip;
}
