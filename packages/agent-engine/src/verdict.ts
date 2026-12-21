import { z } from "zod";
import type { AIProvider } from "./providers/types";
import { judgeFixture } from "./fixtures";
import type { DecisionContext } from "./types";

export const VerdictOutputSchema = z.object({
  summary: z.string(),
  assessment: z.string(),
  strengths: z.array(z.string()).default([]),
  weaknesses: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  opportunities: z.array(z.string()).default([]),
  unresolvedAssumptions: z.array(z.string()).default([]),
  recommendations: z.array(z.string()).default([]),
  confidence: z.number().min(0).max(1),
});

export type VerdictOutput = z.infer<typeof VerdictOutputSchema>;

type RawVerdict = z.input<typeof VerdictOutputSchema>;

export function normalizeVerdict(raw: RawVerdict): VerdictOutput {
  return {
    summary: raw.summary ?? "",
    assessment: raw.assessment ?? "",
    strengths: raw.strengths ?? [],
    weaknesses: raw.weaknesses ?? [],
    risks: raw.risks ?? [],
    opportunities: raw.opportunities ?? [],
    unresolvedAssumptions: raw.unresolvedAssumptions ?? [],
    recommendations: raw.recommendations ?? [],
    confidence: raw.confidence ?? 0,
  };
}

export interface JudgeFinding {
  agent: string;
  category: string;
  title: string;
  description: string;
  confidence: number;
}

export interface JudgeEvidence {
  title: string;
  url: string;
  publisher?: string | null;
  publishedAt?: string | null;
}

export interface JudgeDebateMessage {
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

  async execute(input: JudgeInput): Promise<VerdictOutput> {
    const findingsBlock = input.findings
      .map(
        (f) =>
          `- [${f.agent}/${f.category}] ${clip(f.title)} (confidence ${f.confidence}): ${clip(f.description)}`
      )
      .join("\n");

    const debateBlock =
      input.debateMessages.length > 0
        ? input.debateMessages
            .map(
              (m) =>
                `- R${m.round} ${m.authorAgent} → ${m.targetAgent ?? "all"} [${m.messageType}/${m.resolutionStatus}]: ${clip(m.content)}`
            )
            .join("\n")
        : "No debate messages were produced.";

    const evidenceBlock =
      input.evidence.length > 0
        ? input.evidence.map((e) => `- ${e.title} — ${e.url}`).join("\n")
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
3. Recommendations must be concrete and staged where appropriate.
4. confidence reflects how solid the overall evidence base is (0-1).

Respond with JSON: {"summary","assessment","strengths":[],"weaknesses":[],"risks":[],"opportunities":[],"unresolvedAssumptions":[],"recommendations":[],"confidence"}`;

    return normalizeVerdict(
      await this.provider.generateStructured(prompt, VerdictOutputSchema, {
      model: process.env.MODEL_JUDGE ?? process.env.MODEL_SPECIALIST,
      system:
        "You are the JUDGE agent in ORACLE. You evaluate multi-agent investigations and produce a rigorous, honest verdict. You do not invent facts.",
      temperature: 0.3,
      maxTokens: 3072,
      fixture:
        this.provider.name === "mock"
          ? judgeFixture({ decisionTitle: input.decision.title })
          : undefined,
      })
    );
  }
}
