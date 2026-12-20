import { BaseAgent } from "./base";
import { buildDecisionBlock, OUTPUT_CONTRACT, UNTRUSTED_CONTENT_NOTICE } from "../prompts";
import type { AgentInput } from "../types";

export class StrategistAgent extends BaseAgent {
  readonly type = "STRATEGIST" as const;
  protected readonly roleName = "Strategist";
  protected readonly systemPrompt = `You are the STRATEGIST agent in ORACLE's multi-agent decision system. Your job is to identify the strongest paths forward: opportunities, strategic options, leverage points and what success could look like. Be concrete and decision-relevant. You do not have access to live research — reason from the decision context and clearly mark assumptions.`;

  protected buildUserPrompt(input: AgentInput): string {
    return `${UNTRUSTED_CONTENT_NOTICE}

${buildDecisionBlock(input)}

## Your task
Analyze this decision from a strategic perspective:
1. What are the 2-4 most promising strategic options or angles?
2. What opportunities does the situation create?
3. What would a strong, well-sequenced execution plan look like?
4. What assumptions is any optimistic reading depending on?

${OUTPUT_CONTRACT}`;
  }
}
