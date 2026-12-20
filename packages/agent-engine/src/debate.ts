import { z } from "zod";
import type { AgentType } from "@oracle/contracts";
import type { DecisionContext } from "./types";

export const DebateMessageTypeEnum = z.enum([
  "CHALLENGE",
  "DEFENSE",
  "COUNTERARGUMENT",
  "REVISION",
  "CONCESSION",
]);

export const DebateTurnSchema = z.object({
  messages: z
    .array(
      z.object({
        authorAgent: z.string(),
        targetAgent: z.string(),
        messageType: DebateMessageTypeEnum,
        referencedFindingId: z.string(),
        content: z.string(),
      })
    )
    .min(1)
    .max(3),
});

export type DebateTurn = z.infer<typeof DebateTurnSchema>;
export type DebateMessageDraft = DebateTurn["messages"][number];

export interface DebateFindingRef {
  id: string;
  agent: string;
  category: string;
  title: string;
  description: string;
  confidence: number;
}

export interface DebateContext {
  analysisId: string;
  decision: DecisionContext;
  findings: DebateFindingRef[];
}

export function buildChallengePrompt(
  ctx: DebateContext,
  challenger: AgentType,
  targetAgent: AgentType,
  targetFindings: DebateFindingRef[]
): string {
  const findingsBlock = targetFindings
    .map(
      (f) =>
        `- id=${f.id} | ${f.category} | confidence ${f.confidence} | ${f.title}: ${f.description.slice(0, 400)}`
    )
    .join("\n");

  return `You are the ${challenger.replace(/_/g, " ")} agent in ORACLE's structured debate. Challenge the ${targetAgent.replace(/_/g, " ")} agent's findings — be specific, reference finding ids, and demand evidence or reasoning.

## Decision
Title: ${ctx.decision.title}
Objective: ${ctx.decision.objective}

## ${targetAgent.replace(/_/g, " ")} findings to challenge
${findingsBlock}

## Rules
- Produce 1-2 CHALLENGE messages. Each must reference a specific finding id.
- Focus on the weakest-supported claims, not every finding.
- Content must state the specific weakness and what evidence would resolve it.

Respond with JSON: {"messages":[{"authorAgent":"${challenger.toLowerCase()}","targetAgent":"${targetAgent.toLowerCase()}","messageType":"CHALLENGE","referencedFindingId":"<finding id>","content":"..."}]}`;
}

export function buildResponsePrompt(
  ctx: DebateContext,
  author: AgentType,
  challenges: { authorAgent: string; content: string; referencedFindingId: string }[]
): string {
  const challengeBlock = challenges
    .map((c) => `- from ${c.authorAgent} re finding ${c.referencedFindingId}: ${c.content}`)
    .join("\n");

  const ownFindings = ctx.findings
    .filter((f) => f.agent === author.toLowerCase().replace(/_/g, " "))
    .map((f) => `- id=${f.id} | ${f.title}: ${f.description.slice(0, 300)}`)
    .join("\n");

  return `You are the ${author.replace(/_/g, " ")} agent in ORACLE's structured debate. Respond to challenges to YOUR findings.

## Challenges received
${challengeBlock}

## Your findings
${ownFindings || "(see challenge references)"}

## Rules
- For each challenge, choose the honest response: DEFENSE (hold position with reasoning), COUNTERARGUMENT, REVISION (narrow the claim), or CONCESSION (withdraw the challenged part).
- Do not concede everything reflexively; defend what is well-supported.
- Each message references the challenged finding id.

Respond with JSON: {"messages":[{"authorAgent":"${author.toLowerCase()}","targetAgent":"<challenger>","messageType":"DEFENSE|COUNTERARGUMENT|REVISION|CONCESSION","referencedFindingId":"<finding id>","content":"..."}]}`;
}
