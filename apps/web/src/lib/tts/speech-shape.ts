/**
 * Cleans up one piece of synthesized speech so it can be placed in a conversation.
 *
 * Kokoro pads every clip with roughly 0.3s of silence before and 0.5s after, and
 * its voices differ in loudness. Left alone, every reply arrives after the same
 * long beat. Pauses are decided by the conversation instead (see `gap`).
 */

const WINDOW_SEC = 0.01;
/** Quieter than this share of the clip's loudest moment counts as silence. */
const SILENCE = 0.025;
const KEEP_BEFORE_SEC = 0.03;
/** Word endings fade out, so leave more room after the last sound. */
const KEEP_AFTER_SEC = 0.09;
const TARGET_RMS = 0.11;
const MAX_GAIN = 2;
const PEAK = 0.95;

export function shapeSpeech(
  pcm: Float32Array<ArrayBuffer>,
  sampleRate: number
): Float32Array<ArrayBuffer> {
  const size = Math.max(1, Math.round(sampleRate * WINDOW_SEC));
  const windows = Math.ceil(pcm.length / size);
  const rms = new Float32Array(windows);
  let loudest = 0;
  let peak = 0;
  for (let w = 0; w < windows; w += 1) {
    let sum = 0;
    const end = Math.min(pcm.length, (w + 1) * size);
    for (let i = w * size; i < end; i += 1) {
      sum += pcm[i] * pcm[i];
      peak = Math.max(peak, Math.abs(pcm[i]));
    }
    rms[w] = Math.sqrt(sum / (end - w * size));
    loudest = Math.max(loudest, rms[w]);
  }
  if (loudest === 0) return pcm;

  const floor = loudest * SILENCE;
  let first = 0;
  let last = windows - 1;
  while (rms[first] < floor) first += 1;
  while (rms[last] < floor) last -= 1;
  const from = Math.max(0, first * size - Math.round(KEEP_BEFORE_SEC * sampleRate));
  const to = Math.min(pcm.length, (last + 1) * size + Math.round(KEEP_AFTER_SEC * sampleRate));

  // Loudness of the talking itself, so pauses inside a line don't skew it.
  let energy = 0;
  let voiced = 0;
  for (let w = first; w <= last; w += 1) {
    if (rms[w] < loudest * 0.1) continue;
    energy += rms[w] * rms[w];
    voiced += 1;
  }
  const loudness = Math.sqrt(energy / Math.max(1, voiced));
  const gain = Math.min(TARGET_RMS / loudness, MAX_GAIN, PEAK / peak);

  const out = pcm.slice(from, to);
  const fade = Math.min(Math.round(sampleRate * 0.012), Math.floor(out.length / 2));
  for (let i = 0; i < out.length; i += 1) {
    const edge = Math.min(1, (i + 1) / fade, (out.length - i) / fade);
    out[i] *= gain * edge;
  }
  return out;
}
