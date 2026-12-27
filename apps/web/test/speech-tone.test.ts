import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chunkForTTS, cleanForSpeech, plainSpelling } from "../src/lib/tts/speech-composer";
import { addTone, sentencesWithTone } from "../src/lib/tts/speech-tone";

const RATE = 24000;
/** Sentences as steady tones with a pause between them. */
function speech(...seconds: number[]) {
  const out: number[] = [];
  seconds.forEach((s, n) => {
    if (n) for (let i = 0; i < RATE * 0.3; i += 1) out.push(0);
    for (let i = 0; i < RATE * s; i += 1) out.push(0.3 * Math.sin((2 * Math.PI * 200 * i) / RATE));
  });
  return Float32Array.from(out) as Float32Array<ArrayBuffer>;
}
const pitch = (pcm: Float32Array, from: number, to: number) => {
  let crossings = 0;
  for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i += 1) if (pcm[i] < 0 && pcm[i + 1] >= 0) crossings += 1;
  return crossings / (to - from);
};

describe("tone from punctuation", () => {
  it("leaves calm sentences exactly as they were", () => {
    const pcm = speech(1, 1);
    assert.equal(addTone(pcm, RATE, "That is fine by me. We should carry on."), pcm);
  });
  it("lifts the exclamation and not the sentence after it", () => {
    const pcm = addTone(speech(0.7, 2), RATE, "Hold on! That only works if people stay with us.");
    assert.ok(pitch(pcm, 0.15, 0.4) > 210);
    const end = pcm.length / RATE;
    assert.ok(Math.abs(pitch(pcm, end - 1, end - 0.2) - 200) < 3);
  });
  it("makes a short check rise at the end", () => {
    const pcm = addTone(speech(0.8), RATE, "Okay?");
    const end = pcm.length / RATE;
    assert.ok(pitch(pcm, end - 0.12, end - 0.02) > pitch(pcm, 0.05, 0.25) + 25);
  });
  it("never clips", () => {
    const loud = speech(1).map((v) => v * 3.1) as Float32Array<ArrayBuffer>;
    assert.ok(addTone(loud, RATE, "No way!").every((v) => Math.abs(v) <= 0.96));
  });
  it("gives an interjection its own beat", () => {
    assert.deepEqual(chunkForTTS("Hold on! Who has tested that? Show me one number. Okay?"), [
      "Hold on!",
      "Who has tested that? Show me one number.",
      "Okay?",
    ]);
  });
  it("only short questions count as checks", () => {
    assert.deepEqual(
      sentencesWithTone("Okay? Who has tested that? Wait, what?!").map((s) => s.tone),
      ["ask", null, "ask"]
    );
  });
  it("gives the voice words it can pronounce", () => {
    assert.equal(plainSpelling("Okayy! Nooo, waaait. Hmmm..."), "Okay! No, wait. Hmm...");
    assert.equal(cleanForSpeech("Sooo good!! Too soon, look, noon."), "So good! Too soon, look, noon.");
  });
});
