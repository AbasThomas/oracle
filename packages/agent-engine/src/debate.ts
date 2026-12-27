import { z } from "zod";
import type { AgentType } from "@oracle/contracts";
import { MANNER, SPOKEN_RULES } from "./prompts";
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
  /** What has been said so far, oldest first, so turns build on each other. */
  discussion?: { authorAgent: string; targetAgent: string | null; content: string }[];
}

const DISCUSSION_TURNS = 6;

function discussionBlock(ctx: DebateContext): string {
  const recent = (ctx.discussion ?? []).slice(-DISCUSSION_TURNS);
  if (recent.length === 0) return "";
  return `
## The discussion so far
${recent
  .map((m) => `- ${m.authorAgent}${m.targetAgent ? ` to ${m.targetAgent}` : ""}: ${m.content.slice(0, 260)}`)
  .join("\n")}
Build on this. Do not repeat a point that has already been made.
`;
}

function speakingStyle(speaker: AgentType, length: string): string {
  return `
## How to speak ("content")
- You are talking to the other agent across a table: say "you", not "the agent". You are ${MANNER[speaker] ?? "plain-spoken"}.
- ${length}
- React to what was just said before making your point, with some feeling: surprise, doubt, relief, impatience. Argue with the idea, never insult the person. Don't open the way earlier turns opened.
- Mention a finding by what it says, in passing. Keep every fact, doubt and condition accurate: a natural tone never means a vaguer point.
${SPOKEN_RULES}`;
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
${discussionBlock(ctx)}
## Rules
- Produce 1-2 CHALLENGE messages. Each must reference a specific finding id.
- Focus on the weakest-supported claims, not every finding.
- Content must state the specific weakness and what evidence would resolve it.
${speakingStyle(challenger, "One to three sentences, 15 to 45 words.")}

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
${discussionBlock(ctx)}
## Rules
- For each challenge, choose the honest response: DEFENSE (hold position with reasoning), COUNTERARGUMENT, REVISION (narrow the claim), or CONCESSION (withdraw the challenged part).
- Do not concede everything reflexively; defend what is well-supported.
- Send one message per challenge you answer, with "targetAgent" set to the agent who raised it and "referencedFindingId" set to the challenged finding id.
${speakingStyle(author, "One to three sentences, 15 to 45 words. If you are giving ground, say so plainly.")}

Respond with JSON: {"messages":[{"authorAgent":"${author.toLowerCase()}","targetAgent":"<challenger>","messageType":"DEFENSE|COUNTERARGUMENT|REVISION|CONCESSION","referencedFindingId":"<finding id>","content":"..."}]}`;
}

/** After the answers: does the challenger accept, or is the point still open? */
export function buildFollowUpPrompt(
  ctx: DebateContext,
  challenger: AgentType,
  target: AgentType,
  challenge: { content: string; referencedFindingId: string },
  answer: string
): string {
  return `You are the ${challenger.replace(/_/g, " ")} agent in ORACLE's structured debate. You challenged the ${target.replace(/_/g, " ")}, and they have answered. React.

## Decision
Title: ${ctx.decision.title}

## Your challenge
${challenge.content}

## Their answer
${answer}

## Rules
- Judge the answer honestly. Use CONCESSION if it settles your point, or COUNTERARGUMENT if something important is still open, and say what.
- Introduce no new topic and no new facts.
${speakingStyle(challenger, "One or two short sentences, at most 25 words.")}

Respond with JSON: {"messages":[{"authorAgent":"${challenger.toLowerCase()}","targetAgent":"${target.toLowerCase()}","messageType":"CONCESSION|COUNTERARGUMENT","referencedFindingId":"${challenge.referencedFindingId}","content":"..."}]}`;
}
