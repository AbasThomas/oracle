import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chunkForTTS, cleanForSpeech, contract } from "../src/lib/tts/speech-composer";
import { shapeSpeech } from "../src/lib/tts/speech-shape";

const RATE = 24000;
function clip(before: number, talk: number, after: number, level: number) {
  const pcm = new Float32Array(Math.round((before + talk + after) * RATE));
  const from = Math.round(before * RATE);
  for (let i = 0; i < talk * RATE; i += 1) pcm[from + i] = level * Math.sin(i / 8);
  return pcm;
}
const peak = (pcm: Float32Array) => pcm.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe("shapeSpeech", () => {
  it("removes the padding around a line but none of the line", () => {
    const seconds = shapeSpeech(clip(0.35, 1, 0.6, 0.2), RATE).length / RATE;
    assert.ok(seconds >= 1 && seconds < 1.16, `${seconds}s`);
  });
  it("brings quiet and loud voices to the same level without clipping", () => {
    const quiet = peak(shapeSpeech(clip(0.1, 1, 0.1, 0.1), RATE));
    const loud = peak(shapeSpeech(clip(0.1, 1, 0.1, 0.8), RATE));
    assert.ok(Math.abs(quiet - loud) < 0.01);
    assert.ok(loud <= 0.95);
  });
  it("leaves silence alone", () => {
    assert.equal(shapeSpeech(new Float32Array(500), RATE).length, 500);
  });
});

describe("speaking text", () => {
  it("reads money, ranges and multiples the way people say them", () => {
    assert.equal(
      cleanForSpeech("Spend ₦5m now, $50k later & 10-20% after. Demand is 3x."),
      "Spend 5 million naira now, 50 thousand dollars later and 10 to 20 percent after. Demand is 3 times."
    );
  });
  it("contracts mid-sentence only, and never inside quotes", () => {
    assert.equal(contract("I do not think it is a guess."), "I don't think it's a guess.");
    assert.equal(contract("Yes, it is. We cannot."), "Yes, it is. We cannot.");
    assert.equal(contract('You said "we do not know" twice.'), 'You said "we do not know" twice.');
  });
  it("keeps a short sentence with its neighbour", () => {
    assert.deepEqual(chunkForTTS("Hold on. Who has actually tested that with a real customer?"), [
      "Hold on. Who has actually tested that with a real customer?",
    ]);
  });
});
