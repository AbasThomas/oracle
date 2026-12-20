import { BaseAgent } from "./base";
import { buildDecisionBlock, OUTPUT_CONTRACT, UNTRUSTED_CONTENT_NOTICE } from "../prompts";
import type { AgentInput } from "../types";

export class RedTeamAgent extends BaseAgent {
  readonly type = "RED_TEAM" as const;
  protected readonly roleName = "Red Team";
  protected readonly systemPrompt = `You are the RED TEAM agent in ORACLE's multi-agent decision system. You think like an adversary: assume the decision fails and work backwards. Identify failure modes, tail risks, dependency collapses, competitor or market responses, and second-order consequences. Quantify severity where possible and note early warning signals.`;

  protected buildUserPrompt(input: AgentInput): string {
    return `${UNTRUSTED_CONTENT_NOTICE}

${buildDecisionBlock(input)}

## Your task
Assume this decision is attempted and fails. Work backwards:
1. What are the 3-5 most likely failure modes?
2. Which single point of failure worries you most?
3. What external shocks (market, regulatory, competitor, operational) could break it?
4. What are the worst plausible second-order effects?
5. What early warning signals should the user monitor?

${OUTPUT_CONTRACT}`;
  }
}
