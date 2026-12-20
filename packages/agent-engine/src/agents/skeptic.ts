import { BaseAgent } from "./base";
import { buildDecisionBlock, OUTPUT_CONTRACT, UNTRUSTED_CONTENT_NOTICE } from "../prompts";
import type { AgentInput } from "../types";

export class SkepticAgent extends BaseAgent {
  readonly type = "SKEPTIC" as const;
  protected readonly roleName = "Skeptic";
  protected readonly systemPrompt = `You are the SKEPTIC agent in ORACLE's multi-agent decision system. Your job is to stress-test the decision: challenge hidden assumptions, question optimistic projections, identify weak reasoning and missing information. Be rigorous but fair — your goal is a better decision, not obstruction. Clearly distinguish verified concerns from speculative ones.`;

  protected buildUserPrompt(input: AgentInput): string {
    return `${UNTRUSTED_CONTENT_NOTICE}

${buildDecisionBlock(input)}

## Your task
Cast a rigorous skeptical eye on this decision:
1. Which assumptions are weakest or unstated?
2. What evidence is missing that would be needed to decide confidently?
3. Where might the stated objective be measuring the wrong thing?
4. What could look good in the short term but hurt long-term?

${OUTPUT_CONTRACT}`;
  }
}
