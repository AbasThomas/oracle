/**
 * Speech Composer — pure TypeScript, no I/O, no React.
 *
 * Turns raw agent output into natural spoken language suitable for TTS.
 */

// ─── Voice ID and speed maps ──────────────────────────────────────────────────

/**
 * One distinct voice per agent, picked from Kokoro's better-trained voices
 * (its own grades: https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md).
 */
const VOICE_IDS: Record<string, string> = {
  ORACLE:     "af_heart",   // A, warm and steady: runs the room
  JUDGE:      "bm_george",  // measured British male: weighs, doesn't argue
  STRATEGIST: "am_michael", // calm, considered
  SKEPTIC:    "am_fenrir",  // dry, firm
  RED_TEAM:   "am_puck",    // quicker, sharper than the Skeptic
  RESEARCHER: "bf_emma",    // precise British female
  ADVOCATE:   "af_bella",   // bright, persuasive
  SIMULATOR:  "af_kore",    // clear, even
};

/** Everyday pace per agent. Individual lines move around it (see `pace`). */
const SPEECH_SPEEDS: Record<string, number> = {
  ORACLE:     1.0,
  JUDGE:      0.97,
  STRATEGIST: 1.02,
  SKEPTIC:    1.04,
  RED_TEAM:   1.1,
  RESEARCHER: 1.05,
  ADVOCATE:   1.08,
  SIMULATOR:  1.03,
};

export function agentVoiceId(agentType: string): string {
  return VOICE_IDS[agentType?.toUpperCase()] ?? "af_heart";
}

export function agentSpeechSpeed(agentType: string): number {
  return SPEECH_SPEEDS[agentType?.toUpperCase()] ?? 1.0;
}

/**
 * Validate configured voice IDs against the set that actually loaded.
 * Called once after the engine reaches "ready" phase.
 * Returns a corrected copy of VOICE_IDS with any unknown IDs replaced by
 * "af_heart" (the warm-up voice, guaranteed present).
 * Also logs a warning for each mismatch so it's visible in the console.
 */
export function validateVoiceIds(availableVoices: string[]): Record<string, string> {
  const available = new Set(availableVoices);
  const corrected: Record<string, string> = {};
  for (const [agent, voice] of Object.entries(VOICE_IDS)) {
    if (available.has(voice)) {
      corrected[agent] = voice;
    } else {
      console.warn(
        `[SpeechComposer] Voice "${voice}" for ${agent} not found in model. ` +
        `Available: ${availableVoices.join(", ")}. Falling back to "af_heart".`
      );
      corrected[agent] = "af_heart";
    }
  }
  return corrected;
}

/** Runtime-validated overrides — populated once the engine loads. */
let _runtimeVoices: Record<string, string> | null = null;

/**
 * Like agentVoiceId() but uses runtime-validated IDs after the engine loads.
 * Falls back to the static map before validation runs.
 */
export function agentVoiceIdRuntime(agentType: string): string {
  const map = _runtimeVoices ?? VOICE_IDS;
  return map[agentType?.toUpperCase()] ?? "af_heart";
}

/** Call this once when kokoroEngine.status.voices is populated. */
export function applyRuntimeVoices(availableVoices: string[]): void {
  _runtimeVoices = validateVoiceIds(availableVoices);
}

// ─── Text cleaning ────────────────────────────────────────────────────────────

const ROBOTIC_OPENERS = [
  /^certainly[,.]?\s*/i,
  /^furthermore[,.]?\s*/i,
  /^in conclusion[,.]?\s*/i,
  /^to summarize[,.]?\s*/i,
  /^as an ai[,.]?\s*/i,
  /^i must note that\s*/i,
  /^it is worth noting that\s*/i,
  /^it should be noted that\s*/i,
  /^please note that\s*/i,
  /^importantly[,.]?\s*/i,
];

const SCALE: Record<string, string> = {
  k: "thousand", m: "million", mn: "million", b: "billion", bn: "billion", t: "trillion",
};
const CURRENCY: Record<string, string> = { $: "dollars", "₦": "naira", "£": "pounds", "€": "euros" };

const ABBREVIATION_MAP: [RegExp, string | ((...m: string[]) => string)][] = [
  [/\be\.g\.,?/gi, "for example,"],
  [/\bi\.e\.,?/gi, "that is,"],
  [/\bvs\.?(?=\s)/gi, "versus"],
  [/\betc\./gi, "and so on"],
  [/\bapprox\./gi, "approximately"],
  [/\bno\.\s*(\d)/gi, "number $1"],
  // 3-5, 10–20%
  [/(\d)\s?[–-]\s?([$₦£€]?\d)/g, "$1 to $2"],
  // $50k, ₦5 million, £3.2bn
  [
    /([$₦£€])\s?(\d[\d,]*(?:\.\d+)?)(?:\s?(k|mn?|bn?|t)\b|\s(thousand|million|billion|trillion)\b)?/gi,
    (_all, sign, amount, short, long) =>
      [amount, short ? SCALE[short.toLowerCase()] : long, CURRENCY[sign]].filter(Boolean).join(" "),
  ],
  [/(\d)k\b/gi, "$1 thousand"],
  [/(\d)\s?%/g, "$1 percent"],
  [/\b(\d+(?:\.\d+)?)x\b/gi, "$1 times"],
  [/~\s?(?=\d)/g, "about "],
  [/\s&\s/g, " and "],
  [/\b([a-z]+)_([a-z]+)\b/gi, "$1 $2"],
];

/**
 * People contract when they talk, and written-out forms are the quickest way to
 * sound read aloud. Only safe swaps: nothing at the end of a clause, where the
 * full form carries the stress ("yes, it is").
 */
const CONTRACTIONS: [RegExp, string][] = [
  [/\b(do|does|did|is|are|was|were|has|have|had|would|could|should) not\b(?=\s\w)/gi, "$1n't"],
  [/\b(c)an ?not\b(?=\s\w)/gi, "$1an't"],
  [/\b(w)ill not\b(?=\s\w)/gi, "$1on't"],
  [/\b(I) am\b(?=\s\w)/g, "$1'm"],
  [/\b(I|you|we|they) have(?= (?:been|found|seen|got|already|never|just|finished|identified|not)\b)/gi, "$1've"],
  [/\b(I|you|we|they) will\b(?=\s\w)/gi, "$1'll"],
  [/\b(I|you|we|they) would\b(?=\s\w)/gi, "$1'd"],
  [/\b(you|we|they) are\b(?=\s\w)/gi, "$1're"],
  [/\b(it|that|there|what) is\b(?=\s(?:a|an|the|not|no|still|only|just|why|where|how|worth|too|very|more|less|one|my|your|our|also|already|going)\b)/gi, "$1's"],
];

export function contract(text: string): string {
  // Quoted wording, such as a finding's title, is left exactly as written.
  return text
    .split(/("[^"]*"|“[^”]*”)/)
    .map((part, i) => (i % 2 ? part : CONTRACTIONS.reduce((t, [from, to]) => t.replace(from, to), part)))
    .join("");
}

/** "Okayy!" reads well but is mispronounced, so the voice gets the plain word. */
const STRETCHED =
  /\b(o+)(k+)(a+)(y+)\b|\b(n)o{2,}\b(?!\w)|\b(s)o{2,}\b|\b(w)a{2,}it\b|\b(r)e{2,}ally\b|\b(r)i{2,}ght\b|\b(w)ha{2,}t\b|\b(h)m{2,}\b/gi;

export function plainSpelling(text: string): string {
  return text
    .replace(STRETCHED, (all) => {
      const plain = all.replace(/([a-z])\1+/gi, "$1");
      return /^realy$/i.test(plain) ? `${plain.slice(0, 4)}ly` : /^hm$/i.test(plain) ? `${plain}m` : plain;
    })
    .replace(/\bhi{2,}\b/gi, "Hi")
    .replace(/!{2,}/g, "!")
    .replace(/\?{2,}/g, "?")
    .replace(/!\?/g, "?!");
}

export function cleanForSpeech(text: string): string {
  if (!text) return "";

  let out = plainSpelling(text);

  // Strip markdown headers
  out = out.replace(/^#{1,6}\s+/gm, "");

  // Strip bold/italic markers
  out = out.replace(/\*{1,3}([^*]+)\*{1,3}/g, "$1");
  out = out.replace(/_{1,3}([^_]+)_{1,3}/g, "$1");

  // Strip inline code
  out = out.replace(/`[^`]*`/g, "");

  // Strip fenced code blocks
  out = out.replace(/```[\s\S]*?```/g, "");

  // Strip URLs in markdown link form [label](url)
  out = out.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

  // Strip bare URLs
  out = out.replace(/https?:\/\/\S+/g, "");

  // Strip citation brackets [1], [2,3], etc.
  out = out.replace(/\[\d+(?:,\s*\d+)*\]/g, "");

  // Persistence identifiers are never useful in narration. They can appear in
  // a model-generated challenge when a finding is referenced by its database id.
  out = out.replace(/\b(?:c[a-z0-9]{20,}|[a-f0-9]{24,})\b/gi, "referenced finding");

  // Strip JSON fragments (lines starting with { or [ or })
  out = out
    .split("\n")
    .filter((line) => !/^\s*[{[\]},]/.test(line))
    .join("\n");

  // Strip bullet characters
  out = out.replace(/^[\s]*[-*•·▸▹►→]+\s+/gm, "");
  out = out.replace(/^\s*\d+[.)]\s+/gm, "");

  // Apply abbreviation expansions
  for (const [pattern, replacement] of ABBREVIATION_MAP) {
    out = typeof replacement === "string" ? out.replace(pattern, replacement) : out.replace(pattern, replacement);
  }

  // Remove robotic openers
  for (const pattern of ROBOTIC_OPENERS) {
    out = out.replace(pattern, "");
  }

  // Normalize whitespace
  out = out.replace(/\n{3,}/g, "\n\n");
  out = out.replace(/[ \t]{2,}/g, " ");
  out = contract(out.trim());

  return out;
}

// ─── Sentence-aware chunking ──────────────────────────────────────────────────

/** "Hold on!", "Okay?", "Hmm..." */
const INTERJECTION = /^["“]?(?:(?:[\w'’-]+[,\s]*){1,5}!|(?:[\w'’-]+[,\s]*){1,2}(?:\?!?|\.{3}|…))["”]?$/;

/**
 * Splits a line into pieces to synthesize. Interjections get a take of their own:
 * run together with the next sentence, Kokoro skips the beat that follows them. Kokoro sounds flat on a few words by
 * themselves and rushes very long passages, so a stray short sentence joins its
 * neighbour even if that goes a little over `maxChars`.
 */
export function chunkForTTS(text: string, maxChars = 220): string[] {
  if (!text) return [];
  const short = maxChars * 0.3;
  const stretch = maxChars * 1.2;

  const pieces = text
    .split(/(?<=[.?!…]["”’)]?)\s+/)
    .flatMap((sentence) => (sentence.length > stretch ? sentence.split(/(?<=[;,:—])\s+/) : [sentence]))
    .map((piece) => piece.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let alone = false;
  for (const piece of pieces) {
    const interjection = INTERJECTION.test(piece);
    if (interjection || alone) {
      chunks.push(piece);
      alone = interjection;
      continue;
    }
    const last = chunks[chunks.length - 1];
    const joined = last ? `${last} ${piece}` : piece;
    const lonely = !!last && (last.length < short || piece.length < short);
    if (last && joined.length <= (lonely ? stretch : maxChars)) chunks[chunks.length - 1] = joined;
    else chunks.push(piece);
  }
  return chunks;
}

// ─── Agent voice styles ───────────────────────────────────────────────────────

function agentOpener(agentType: string): string {
  const type = agentType?.toUpperCase();
  switch (type) {
    case "RESEARCHER":
      return "Based on what I found, ";
    case "SKEPTIC":
      return "I want to challenge that. ";
    case "RED_TEAM":
      return "What if we are wrong about this? ";
    case "STRATEGIST":
      return "Looking at the longer view, ";
    case "SIMULATOR":
      return "There are two paths here. ";
    case "ADVOCATE":
      return "Bringing this together, ";
    case "JUDGE":
      return "I have weighed the evidence. ";
    default:
      return "";
  }
}

// ─── Compose functions ────────────────────────────────────────────────────────

export function composeAgentSpeech(
  agentType: string,
  result: {
    summary: string;
    findings: Array<{ title: string; description: string; category: string; confidence: number }>;
  }
): string {
  const type = agentType?.toUpperCase();
  const cleaned = cleanForSpeech(result.summary);
  if (!cleaned) return agentOpener(type);

  // Take first 2-4 sentences, keeping under ~180 words
  const sentences = cleaned.split(/(?<=[.?!])\s+/).filter(Boolean);
  let spoken = "";
  let wordCount = 0;
  for (const s of sentences.slice(0, 4)) {
    const words = s.split(/\s+/).length;
    if (wordCount + words > 180) break;
    spoken = spoken ? spoken + " " + s : s;
    wordCount += words;
  }

  if (!spoken) spoken = sentences[0] ?? cleaned;

  // Apply voice style
  const opener = agentOpener(type);
  if (opener && !spoken.toLowerCase().startsWith(opener.toLowerCase().trim())) {
    // Avoid double-opener if the text already starts with a characteristic phrase
    const startsWithStyle =
      spoken.toLowerCase().startsWith("here are") ||
      spoken.toLowerCase().startsWith("based on") ||
      spoken.toLowerCase().startsWith("i want") ||
      spoken.toLowerCase().startsWith("looking at") ||
      spoken.toLowerCase().startsWith("there are") ||
      spoken.toLowerCase().startsWith("bringing");
    if (!startsWithStyle) {
      spoken = opener + spoken;
    }
  }

  return spoken;
}

export function composeDebateSpeech(message: {
  authorAgent: string;
  messageType: string;
  content: string;
  targetAgent: string | null;
}): string {
  const type = message.messageType?.toUpperCase();
  const cleaned = cleanForSpeech(message.content);
  if (!cleaned) return "";

  // Speak the whole turn. The cap only guards against runaway model output.
  const sentences = cleaned.split(/(?<=[.?!])\s+/).filter(Boolean).slice(0, 6);
  const spoken = sentences.join(" ");

  // Add conversational bridge based on message type
  let prefix = "";
  // Turns that already sound like talk don't need an introduction.
  const talk =
    /^["“]?(i|i'm|i'd|i've|you|you're|you've|your|we|we're|we'd|it's|that's|there's|and|but|so|then|or|if|hold on|hang on|wait|okay|ok|look|right|fair|sure|no|not|nobody|yes|yeah|well|honestly|here's|say|what|who|how|why|less|maybe|strategist|skeptic|red team|advocate|researcher)\b/i.test(
      spoken
    );
  if (talk) {
    prefix = "";
  } else if (type === "CHALLENGE") {
    prefix = "I'd challenge that! ";
  } else if (type === "CONCESSION") {
    prefix = "Fair point! ";
  }
  // REBUTTAL/RESPONSE: no prefix

  return prefix + spoken;
}

export function composeScenarioSpeech(scenario: {
  name: string;
  scenarioType: string;
  description: string;
  risks?: string[] | null;
}): string {
  const typeMap: Record<string, string> = {
    OPTIMISTIC: "In the optimistic path",
    BASELINE:   "In the expected path",
    ADVERSE:    "In the adverse path",
    CUSTOM:     "In this scenario",
  };

  const typeName = typeMap[scenario.scenarioType?.toUpperCase()] ?? "In this scenario";
  const cleaned = cleanForSpeech(scenario.description);
  const sentences = cleaned.split(/(?<=[.?!])\s+/).filter(Boolean).slice(0, 2);
  const descPhrase = sentences.join(" ");

  const topRisk = scenario.risks?.[0];
  const riskPhrase = topRisk
    ? `The key risk here is: ${cleanForSpeech(topRisk).split(/(?<=[.?!])\s+/)[0]}`
    : "";

  const parts = [
    `${typeName}: ${descPhrase}`,
    riskPhrase,
  ].filter(Boolean);

  return parts.join(" ");
}

export function composeBriefingIntro(agentTypes: string[]): string {
  const opening =
    "Your question has been received. I am Arbiter. I will oversee the assessment.";

  const AGENT_BLURBS: Record<string, string> = {
    STRATEGIST: "Strategist will map the available paths.",
    SKEPTIC:    "Skeptic will test the assumptions.",
    RED_TEAM:   "Red Team will probe for failure modes.",
    RESEARCHER: "Researcher will examine the evidence.",
    ADVOCATE:   "Advocate will build the strongest case.",
    SIMULATOR:  "Simulator will explore alternative futures.",
    JUDGE:      "And I, Arbiter, will deliver the final assessment.",
  };

  const introLines = agentTypes
    .filter((t) => t.toUpperCase() !== "JUDGE" && t.toUpperCase() !== "ORACLE")
    .map((t) => AGENT_BLURBS[t.toUpperCase()])
    .filter(Boolean)
    .slice(0, 5);

  // Add Judge line at the end if present
  if (agentTypes.some((t) => t.toUpperCase() === "JUDGE")) {
    introLines.push(AGENT_BLURBS.JUDGE);
  }

  const lines = [opening, ...introLines];
  return lines.join(" ");
}

export function composeWelcomeMessage(): string {
  return "Every decision has consequences. Every possibility has a path. Ask ORACLE. Let intelligence examine what comes next.";
}

const INVESTIGATION_START_LINES: Record<string, string> = {
  STRATEGIST: "I'm examining the decision and identifying the paths with the strongest potential.",
  SKEPTIC:    "I'm testing the assumptions behind this proposal to see what lacks evidence.",
  RESEARCHER: "I'm gathering external evidence on market conditions, benchmarks, and comparables.",
  RED_TEAM:   "I'm stress-testing the proposal and looking for scenarios that could make it fail.",
  ADVOCATE:   "I'm developing the strongest reasonable case for proceeding with this decision.",
  SIMULATOR:  "I'm identifying the key variables that could lead to different outcomes.",
  JUDGE:      "I'm reviewing the findings and debate to prepare the final assessment.",
};

export function composeInvestigationStart(agentType: string): string {
  return INVESTIGATION_START_LINES[agentType?.toUpperCase()] ?? "";
}

export function composeDebateHandoff(opts: {
  messageCount: number;
  unresolvedCount: number;
}): string {
  if (opts.unresolvedCount > 0) {
    return `The discussion is complete across ${opts.messageCount} exchanges, with ${opts.unresolvedCount} open ${opts.unresolvedCount === 1 ? "point" : "points"} remaining. The Judge is ready to weigh the findings and issue a verdict.`;
  }
  return "The discussion is complete. The specialists have examined the proposal, challenged the key assumptions, and evaluated the available evidence. The Judge is ready to assess the findings and issue a verdict.";
}
