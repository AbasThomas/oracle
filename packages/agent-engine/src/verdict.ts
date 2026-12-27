import { z } from "zod";
import type { AIProvider } from "./providers/types";
import { judgeFixture } from "./fixtures";
import type { AgentExecutionMeta, DecisionContext } from "./types";

export const VERDICT_CLASSIFICATIONS = [
  "PROCEED",
  "PROCEED_WITH_CONDITIONS",
  "RECONSIDER",
  "DO_NOT_PROCEED",
  "INSUFFICIENT_EVIDENCE",
] as const;
export type VerdictClassification = (typeof VERDICT_CLASSIFICATIONS)[number];

/** Accepts "proceed with conditions" for PROCEED_WITH_CONDITIONS, and drops anything unknown. */
function label<const T extends readonly [string, ...string[]]>(values: T) {
  return z
    .preprocess(
      (v) => (typeof v === "string" ? v.trim().toUpperCase().replace(/[\s-]+/g, "_") : v),
      z.enum(values)
    )
    .optional()
    .catch(undefined);
}
const words = z.string().trim().optional().catch(undefined);
const refs = z.array(z.string()).optional().catch(undefined);

/** Models may answer with a plain sentence or with the fuller object. Both are fine. */
function orText<T extends z.ZodRawShape>(shape: T) {
  return z.array(z.union([z.string(), z.object(shape)])).default([]);
}

export const VerdictOutputSchema = z.object({
  classification: label(VERDICT_CLASSIFICATIONS),
  summary: z.string(),
  assessment: z.string(),
  strengths: orText({ text: z.string(), refs }),
  weaknesses: orText({ text: z.string(), refs }),
  risks: orText({
    title: z.string(),
    explanation: words,
    consequence: words,
    mitigation: words,
    severity: label(["CRITICAL", "HIGH", "MODERATE", "LOW"]),
    refs,
  }),
  opportunities: orText({ text: z.string(), refs }),
  unresolvedAssumptions: orText({
    text: z.string(),
    kind: label(["ASSUMPTION", "QUESTION"]),
    refs,
  }),
  conditions: z
    .array(
      z.object({
        if: z.string(),
        then: z.string(),
        effect: label(["STRENGTHENS", "WEAKENS"]),
        refs,
      })
    )
    .default([])
    .catch([]),
  recommendations: orText({
    title: z.string(),
    explanation: words,
    purpose: words,
    dependsOn: words,
    priority: label(["FIRST", "NEXT", "LATER"]),
    refs,
  }),
  confidence: z.number().min(0).max(1),
});

type RawVerdict = Partial<z.input<typeof VerdictOutputSchema>>;

/** Points at the saved record a statement came from. */
export interface VerdictSource {
  type: "finding" | "debate" | "evidence";
  id: string;
}
export interface VerdictPoint {
  text: string;
  sources: VerdictSource[];
}
export interface VerdictDetail {
  classification: VerdictClassification | null;
  strengths: VerdictPoint[];
  weaknesses: VerdictPoint[];
  opportunities: VerdictPoint[];
  open: (VerdictPoint & { kind: "ASSUMPTION" | "QUESTION" })[];
  risks: {
    title: string;
    explanation?: string;
    consequence?: string;
    mitigation?: string;
    severity?: "CRITICAL" | "HIGH" | "MODERATE" | "LOW";
    sources: VerdictSource[];
  }[];
  conditions: { if: string; then: string; effect?: "STRENGTHENS" | "WEAKENS"; sources: VerdictSource[] }[];
  actions: {
    title: string;
    explanation?: string;
    purpose?: string;
    dependsOn?: string;
    priority?: "FIRST" | "NEXT" | "LATER";
    sources: VerdictSource[];
  }[];
}

export interface VerdictOutput {
  summary: string;
  assessment: string;
  strengths: string[];
  weaknesses: string[];
  risks: string[];
  opportunities: string[];
  unresolvedAssumptions: string[];
  recommendations: string[];
  confidence: number;
  /** The same verdict with its classification, severities and sources. */
  detail: VerdictDetail;
}

const sentence = (...parts: (string | undefined)[]) =>
  parts
    .filter((p): p is string => !!p)
    .map((p) => (/[.!?…]$/.test(p) ? p : `${p}.`))
    .join(" ");

/** Internal labels such as [F3] are for tracing, never for reading. */
const plain = (text: string) =>
  text
    .replace(/\s*[[(]\s*(?:[FDE]\d+\s*(?:,|;|and)?\s*)+[\])]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

export function normalizeVerdict(
  input: RawVerdict,
  sourceOf: Map<string, VerdictSource> = new Map()
): VerdictOutput {
  const raw = VerdictOutputSchema.parse({ summary: "", assessment: "", confidence: 0, ...input });
  /** Only labels that were really given to the Judge survive. */
  const sources = (labels?: string[]) => [
    ...new Set(
      (labels ?? [])
        .map((l) => sourceOf.get(l.replace(/[^a-z0-9]/gi, "").toUpperCase()))
        .filter((s): s is VerdictSource => !!s)
    ),
  ];
  const point = (p: string | { text: string; refs?: string[] }): VerdictPoint =>
    typeof p === "string" ? { text: plain(p), sources: [] } : { text: plain(p.text), sources: sources(p.refs) };
  const tidy = (t?: string) => (t ? plain(t) : undefined) || undefined;

  const detail: VerdictDetail = {
    classification: raw.classification ?? null,
    strengths: raw.strengths.map(point),
    weaknesses: raw.weaknesses.map(point),
    opportunities: raw.opportunities.map(point),
    open: raw.unresolvedAssumptions.map((p) => ({
      ...point(p),
      kind: (typeof p === "string" ? undefined : p.kind) ?? "ASSUMPTION",
    })),
    risks: raw.risks.map((r) =>
      typeof r === "string"
        ? { title: plain(r), sources: [] }
        : {
            title: plain(r.title),
            explanation: tidy(r.explanation),
            consequence: tidy(r.consequence),
            mitigation: tidy(r.mitigation),
            severity: r.severity,
            sources: sources(r.refs),
          }
    ),
    conditions: raw.conditions.map((c) => ({
      if: plain(c.if),
      then: plain(c.then),
      effect: c.effect,
      sources: sources(c.refs),
    })),
    actions: raw.recommendations.map((r) =>
      typeof r === "string"
        ? { title: plain(r), sources: [] }
        : {
            title: plain(r.title),
            explanation: tidy(r.explanation),
            purpose: tidy(r.purpose),
            dependsOn: tidy(r.dependsOn),
            priority: r.priority,
            sources: sources(r.refs),
          }
    ),
  };

  return {
    summary: plain(raw.summary),
    assessment: plain(raw.assessment),
    strengths: detail.strengths.map((p) => p.text),
    weaknesses: detail.weaknesses.map((p) => p.text),
    risks: detail.risks.map((r) => (r.explanation ? sentence(r.title, r.explanation) : r.title)),
    opportunities: detail.opportunities.map((p) => p.text),
    unresolvedAssumptions: detail.open.map((p) => p.text),
    recommendations: detail.actions.map((a) => (a.explanation ? sentence(a.title, a.explanation) : a.title)),
    confidence: raw.confidence,
    detail,
  };
}

export interface JudgeFinding {
  id?: string;
  agent: string;
  category: string;
  title: string;
  description: string;
  confidence: number;
}

export interface JudgeEvidence {
  id?: string;
  title: string;
  url: string;
  publisher?: string | null;
  publishedAt?: string | null;
}

export interface JudgeDebateMessage {
  id?: string;
  round: number;
  authorAgent: string;
  targetAgent: string | null;
  messageType: string;
  content: string;
  resolutionStatus: string;
}

export interface JudgeInput {
  analysisId: string;
  decision: DecisionContext;
  findings: JudgeFinding[];
  evidence: JudgeEvidence[];
  debateMessages: JudgeDebateMessage[];
}

const MAX_FIELD = 280;
const clip = (s: string) => (s.length > MAX_FIELD ? s.slice(0, MAX_FIELD) + "…" : s);

export class JudgeAgent {
  constructor(private readonly provider: AIProvider) {}

  async execute(input: JudgeInput, meta?: AgentExecutionMeta): Promise<VerdictOutput> {
    const execMeta = meta ?? {};
    const sourceOf = new Map<string, VerdictSource>();
    const tag = (type: VerdictSource["type"], letter: string, i: number, id?: string) => {
      const key = `${letter}${i + 1}`;
      if (id) sourceOf.set(key, { type, id });
      return key;
    };
    const findingsBlock = input.findings
      .map(
        (f, i) =>
          `- ${tag("finding", "F", i, f.id)} [${f.agent}/${f.category}] ${clip(f.title)} (confidence ${f.confidence}): ${clip(f.description)}`
      )
      .join("\n");

    const debateBlock =
      input.debateMessages.length > 0
        ? input.debateMessages
            .map(
              (m, i) =>
                `- ${tag("debate", "D", i, m.id)} R${m.round} ${m.authorAgent} → ${m.targetAgent ?? "all"} [${m.messageType}/${m.resolutionStatus}]: ${clip(m.content)}`
            )
            .join("\n")
        : "No debate messages were produced.";

    const evidenceBlock =
      input.evidence.length > 0
        ? input.evidence.map((e, i) => `- ${tag("evidence", "E", i, e.id)} ${e.title} — ${e.url}`).join("\n")
        : "No external evidence retrieved.";

    const prompt = `You are the JUDGE in ORACLE's multi-agent decision system. Synthesize the investigation into a final verdict.

## Decision
Title: ${input.decision.title}
Objective: ${input.decision.objective}
Description: ${input.decision.description}
Constraints: ${JSON.stringify(input.decision.constraints ?? [])}
Time horizon: ${input.decision.timeHorizon ?? "unspecified"}

## Agent findings (${input.findings.length})
${findingsBlock || "None."}

## Debate history (${input.debateMessages.length} messages)
${debateBlock}

## Evidence (${input.evidence.length})
${evidenceBlock}

## Instructions
1. Weigh findings by credibility — discount unverified claims and unresolved debates.
2. The assessment must reflect genuine disagreement, not false balance.
3. "classification" is your verdict. Choose the one the evidence supports, however unwelcome:
   PROCEED: the case holds and no open point would change it.
   PROCEED_WITH_CONDITIONS: worth doing only if named conditions are met first.
   RECONSIDER: the plan needs significant change before it deserves a decision.
   DO_NOT_PROCEED: the case against is stronger, or a critical risk has no credible mitigation.
   INSUFFICIENT_EVIDENCE: what is known cannot support a verdict either way.
4. "summary" is the recommendation itself: one plain sentence, at most 25 words, consistent with the classification. "assessment" is 2-3 sentences explaining it. Both will be read aloud, so write them to be spoken: calm, direct, no jargon.
5. "refs" lists the labels (F1, D2, E3) each statement rests on. Use only labels above, put them only in "refs", and leave it empty if nothing above supports the statement.
6. Risks: at most 5, most severe first. "severity" is CRITICAL, HIGH, MODERATE or LOW. Say why it matters in "consequence". Do not state a likelihood.
7. "conditions": 2-4 specific developments that would strengthen or weaken this verdict, using thresholds only if they appear above. "effect" is STRENGTHENS or WEAKENS the case for going ahead.
8. "recommendations": at most 5, in order. Make each specific to this decision: name what to find out or do, and why. "priority" is FIRST, NEXT or LATER.
9. "unresolvedAssumptions": "kind" is ASSUMPTION (must be true for the verdict to hold) or QUESTION (could not be established).
10. At most 4 strengths, 4 weaknesses and 4 unresolvedAssumptions, one or two sentences each. confidence reflects how solid the overall evidence base is (0-1).

Respond with JSON: {"classification","summary","assessment","strengths":[{"text","refs":[]}],"weaknesses":[{"text","refs":[]}],"risks":[{"title","explanation","consequence","severity","mitigation","refs":[]}],"opportunities":[],"unresolvedAssumptions":[{"text","kind","refs":[]}],"conditions":[{"if","then","effect","refs":[]}],"recommendations":[{"title","explanation","priority","purpose","dependsOn","refs":[]}],"confidence"}`;

    return normalizeVerdict(
      await this.provider.generateStructured(prompt, VerdictOutputSchema, {
      model: execMeta.model ?? process.env.MODEL_JUDGE ?? process.env.MODEL_SPECIALIST,
      agentType: "JUDGE",
      executionMeta: execMeta,
      onFallback: execMeta.onFallback,
      system:
        "You are the JUDGE agent in ORACLE. You evaluate multi-agent investigations and produce a rigorous, honest verdict. You do not invent facts.",
      temperature: 0.3,
      maxTokens: 4096,
      fixture:
        this.provider.name === "mock"
          ? judgeFixture({ decisionTitle: input.decision.title })
          : undefined,
      }),
      sourceOf
    );
  }
}
