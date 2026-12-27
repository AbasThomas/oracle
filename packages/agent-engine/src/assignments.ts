import { z } from "zod";
import type { AgentType } from "@oracle/contracts";
import type { AIProvider } from "./providers/types";
import { UNTRUSTED_CONTENT_NOTICE } from "./prompts";
import type { DecisionContext } from "./types";

/** What ORACLE asks one specialist to look at, and how that specialist says so. */
export interface Assignment {
  agent: AgentType;
  /** Instruction that goes into the specialist's own prompt. */
  focus: string;
  /** First-person line shown and spoken when the specialist starts. */
  narration: string;
}

export const AssignmentPlanSchema = z.object({
  assignments: z.array(
    z.object({ agent: z.string(), focus: z.string(), narration: z.string() })
  ),
});

const MANDATES: Partial<Record<AgentType, string>> = {
  STRATEGIST: "finds the strongest ways to pursue the decision",
  SKEPTIC: "tests the assumptions the decision depends on",
  RED_TEAM: "looks for the ways the decision could fail",
  ADVOCATE: "builds the strongest honest case for going ahead",
  RESEARCHER: "gathers and checks outside evidence",
};

export function buildAssignmentPrompt(decision: DecisionContext, agents: readonly AgentType[]): string {
  return `${UNTRUSTED_CONTENT_NOTICE}

## Decision
Title: ${decision.title}
Description: ${decision.description.slice(0, 1500)}
Objective: ${decision.objective}
Assumptions and constraints: ${JSON.stringify(decision.constraints ?? [])}

## Specialists
${agents.map((a) => `- ${a}: ${MANDATES[a] ?? "reviews the decision"}`).join("\n")}

## Your task
Give each specialist one assignment that is specific to THIS decision.
- "focus": one or two sentences telling the specialist what to concentrate on. Name the actual subject, option, assumption or constraint.
- "narration": one first-person sentence, at most 24 words, in which the specialist says what they are now examining. Say it the way a colleague would across a desk, with contractions, and vary how the sentences open. It must describe the focus and nothing else.
Never state a finding, number or conclusion: nobody has done any work yet.

Respond with JSON: {"assignments":[{"agent":"STRATEGIST","focus":"...","narration":"I'm ..."}]}`;
}

/** Quoted so any title, question or not, reads naturally inside a sentence. */
function subject(decision: DecisionContext): string {
  const title = decision.title.trim().replace(/[.\s]+$/, "");
  return `“${title.length > 110 ? `${title.slice(0, 107).trimEnd()}…` : title}”`;
}

/** Used when no model is available. Built from the decision itself. */
export function fallbackAssignment(agent: AgentType, decision: DecisionContext): Assignment {
  const about = subject(decision);
  const stated = Array.isArray(decision.constraints)
    ? decision.constraints.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
    : [];
  const first = stated[0]?.trim().replace(/[.\s]+$/, "");
  switch (agent) {
    case "STRATEGIST":
      return {
        agent,
        focus: `Compare the realistic ways to pursue ${about} against the objective: ${decision.objective}`,
        narration: `I'm comparing the realistic ways to approach ${about}.`,
      };
    case "SKEPTIC":
      return {
        agent,
        focus: first
          ? `Test the stated assumptions, starting with: ${stated.slice(0, 3).join("; ")}`
          : `Identify and test what ${about} takes for granted.`,
        narration: first
          ? `I'm testing the assumptions behind this, starting with “${first}”.`
          : "I'm working out what this decision takes for granted.",
      };
    case "RED_TEAM":
      return {
        agent,
        focus: `Assume ${about} went ahead and failed. Work out what caused it.`,
        narration: "I'm assuming this went ahead and failed, and working out why.",
      };
    case "ADVOCATE":
      return {
        agent,
        focus: `Build the strongest honest case for ${about}.`,
        narration: "I'm building the strongest honest case for going ahead.",
      };
    case "RESEARCHER":
      return {
        agent,
        focus: `Find outside evidence that supports or contradicts ${about}.`,
        narration: "I'm searching for outside evidence, for and against.",
      };
    default:
      return { agent, focus: `Review ${about}.`, narration: `I'm reviewing ${about}.` };
  }
}

/** Plans every assignment in one model call. Falls back per specialist, never throws. */
export async function planAssignments(
  provider: AIProvider,
  decision: DecisionContext,
  agents: readonly AgentType[]
): Promise<Assignment[]> {
  const fallback = agents.map((a) => fallbackAssignment(a, decision));
  if (provider.name === "mock") return fallback;
  try {
    const plan = await provider.generateStructured(
      buildAssignmentPrompt(decision, agents),
      AssignmentPlanSchema,
      {
        model: process.env.MODEL_SPECIALIST,
        agentType: "INTAKE",
        system:
          "You are ORACLE, the orchestrator of a decision-intelligence team. You brief specialists precisely and never invent facts.",
        temperature: 0.4,
        maxTokens: 1200,
      }
    );
    const byAgent = new Map(
      plan.assignments.map((a) => [a.agent.toUpperCase().trim().replace(/[\s-]+/g, "_"), a])
    );
    return fallback.map((f) => {
      const planned = byAgent.get(f.agent);
      const focus = planned?.focus.trim();
      const narration = planned?.narration.trim();
      return focus && narration && narration.length <= 260 ? { agent: f.agent, focus, narration } : f;
    });
  } catch {
    return fallback;
  }
}
