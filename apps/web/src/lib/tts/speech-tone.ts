/**
 * Puts the punctuation back into the voice.
 *
 * Kokoro says "Hold on!" and "Hold on." almost identically, so the tone is added
 * to the finished audio: an exclamation is lifted, a little quicker and louder;
 * a short check such as "Okay?" rises at the end. Everything else is untouched.
 */

type Tone = "exclaim" | "ask" | null;

export interface TonedSentence {
  text: string;
  tone: Tone;
}

/** Checks like "Okay?" rise. Longer questions already have their own melody. */
const CHECK_WORDS = 2;
/** A whole paragraph said excitedly sounds unhinged, so only short bursts are lifted fully. */
const BURST_WORDS = 6;

const LIFT = { burst: 1.1, long: 1.05 };
const LOUDER = { burst: 1.3, long: 1.12 };
const RISE = 1.42;
const PEAK = 0.95;

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

export function sentencesWithTone(text: string): TonedSentence[] {
  return text
    .split(/(?<=[.?!…]["”’)]?)\s+/)
    .filter((s) => /\w/.test(s))
    .map((s) => {
      const end = s.replace(/["”’)\s]+$/, "");
      const asks = /\?!?$/.test(end);
      const tone: Tone = asks && wordCount(end) <= CHECK_WORDS ? "ask" : /!$/.test(end) ? "exclaim" : null;
      return { text: s, tone };
    });
}

/** Middles of the quiet stretches inside a clip, in samples, with their length. */
function pauses(pcm: Float32Array, sampleRate: number): { at: number; length: number }[] {
  const size = Math.round(sampleRate * 0.01);
  const rms: number[] = [];
  for (let i = 0; i + size <= pcm.length; i += size) {
    let sum = 0;
    for (let j = i; j < i + size; j += 1) sum += pcm[j] * pcm[j];
    rms.push(Math.sqrt(sum / size));
  }
  const floor = Math.max(...rms, 0) * 0.04;
  const out: { at: number; length: number }[] = [];
  let start = -1;
  rms.forEach((v, w) => {
    if (v < floor) {
      if (start < 0) start = w;
    } else if (start >= 0) {
      if (start > 0 && w - start >= 9) out.push({ at: Math.round(((start + w) / 2) * size), length: w - start });
      start = -1;
    }
  });
  return out;
}

/** Where each sentence starts and ends. Null when that can't be told reliably. */
export function sentenceSpans(
  pcm: Float32Array,
  sampleRate: number,
  sentences: TonedSentence[]
): [number, number][] | null {
  if (sentences.length === 0) return null;
  const quiet = pauses(pcm, sampleRate);
  const total = sentences.reduce((n, s) => n + s.text.length + 6, 0);
  const cuts: number[] = [];
  let said = 0;
  for (const s of sentences.slice(0, -1)) {
    said += s.text.length + 6;
    const expected = (said / total) * pcm.length;
    const reach = Math.max(pcm.length * 0.14, sampleRate * 0.45);
    const from = cuts[cuts.length - 1] ?? 0;
    const near = quiet
      .filter((q) => q.at > from && Math.abs(q.at - expected) < reach)
      // The longest pause close to where the sentence should end.
      .sort((a, b) => b.length - Math.abs(b.at - expected) / (sampleRate * 0.03) - (a.length - Math.abs(a.at - expected) / (sampleRate * 0.03)))[0];
    if (!near) return null;
    cuts.push(near.at);
  }
  const edges = [0, ...cuts, pcm.length];
  return sentences.map((_, i) => [edges[i], edges[i + 1]]);
}

/** Pitch multiplier at a point (0 to 1) through a sentence. */
function pitchAt(tone: Tone, burst: boolean, t: number): number {
  if (tone === "exclaim") {
    const top = burst ? LIFT.burst : LIFT.long;
    // Jumps in, peaks early, settles.
    return 1 + (top - 1) * Math.min(1, t / 0.12) * (1 - 0.45 * Math.max(0, (t - 0.45) / 0.55));
  }
  if (tone === "ask") {
    const up = Math.max(0, (t - 0.4) / 0.6);
    return 1 + (RISE - 1) * up * up * (3 - 2 * up);
  }
  return 1;
}

export function addTone(
  pcm: Float32Array<ArrayBuffer>,
  sampleRate: number,
  text: string
): Float32Array<ArrayBuffer> {
  const sentences = sentencesWithTone(text);
  if (!sentences.some((s) => s.tone)) return pcm;
  const spans = sentenceSpans(pcm, sampleRate, sentences);
  if (!spans) return pcm;

  const out: number[] = [];
  spans.forEach(([from, to], i) => {
    const { tone, text: words } = sentences[i];
    if (!tone) {
      for (let j = from; j < to; j += 1) out.push(pcm[j]);
      return;
    }
    const burst = wordCount(words) <= BURST_WORDS;
    const louder = tone === "exclaim" ? (burst ? LOUDER.burst : LOUDER.long) : 1.05;
    const length = to - from;
    const ramp = Math.min(sampleRate * 0.02, length / 4);
    for (let at = from; at < to - 1; ) {
      const j = Math.floor(at);
      const value = pcm[j] + (pcm[j + 1] - pcm[j]) * (at - j);
      const edge = Math.min(1, (at - from) / ramp, (to - at) / ramp);
      const loud = value * (1 + (louder - 1) * edge);
      // Round off rather than clip the loudest moments.
      out.push(Math.abs(loud) > PEAK * 0.8 ? Math.sign(loud) * PEAK * (0.8 + 0.2 * Math.tanh((Math.abs(loud) / PEAK - 0.8) / 0.2)) : loud);
      at += pitchAt(tone, burst, (at - from) / length);
    }
  });
  return Float32Array.from(out) as Float32Array<ArrayBuffer>;
}
