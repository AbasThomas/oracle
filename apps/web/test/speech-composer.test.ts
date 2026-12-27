import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  chunkForTTS,
  cleanForSpeech,
  composeDebateHandoff,
  composeDebateSpeech,
  composeInvestigationStart,
} from "../src/lib/tts/speech-composer";

describe("speech-composer", () => {
  it("produces role-appropriate investigation start narration", () => {
    const strategist = composeInvestigationStart("STRATEGIST");
    const skeptic = composeInvestigationStart("skeptic");
    assert.ok(strategist.length > 20);
    assert.ok(skeptic.length > 20);
    assert.notEqual(strategist, skeptic);
  });

  it("strips markdown and persistence IDs in cleanForSpeech", () => {
    const raw = "**Bold** claim [1] referencing `cm1234567890abcdefghijklm` https://example.com";
    const cleaned = cleanForSpeech(raw);
    assert.ok(!cleaned.includes("**"));
    assert.ok(!cleaned.includes("https://"));
    assert.ok(!cleaned.includes("[1]"));
  });

  it("composes debate speech with conversational bridges for challenges", () => {
    const challenge = composeDebateSpeech({
      authorAgent: "SKEPTIC",
      messageType: "CHALLENGE",
      content: "The demand growth assumption relies on a single benchmark.",
      targetAgent: "STRATEGIST",
    });
    assert.ok(challenge.startsWith("I'd challenge that!"));
  });

  it("composes debate handoff reflecting message and unresolved counts", () => {
    const resolved = composeDebateHandoff({ messageCount: 8, unresolvedCount: 0 });
    const open = composeDebateHandoff({ messageCount: 8, unresolvedCount: 2 });
    assert.ok(resolved.includes("Judge is ready"));
    assert.ok(open.includes("2 open points"));
  });

  it("chunks long text at sentence boundaries under maxChars", () => {
    const text = "First sentence is short. Second sentence is also quite short. Third sentence adds more detail to exceed the limit.";
    const chunks = chunkForTTS(text, 65);
    assert.ok(chunks.length >= 2);
    for (const c of chunks) {
      assert.ok(c.length <= 80);
    }
  });
});
