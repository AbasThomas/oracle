import { BaseAgent } from "./base";
import { buildDecisionBlock, OUTPUT_CONTRACT, UNTRUSTED_CONTENT_NOTICE } from "../prompts";
import type { AgentInput } from "../types";

export class AdvocateAgent extends BaseAgent {
  readonly type = "ADVOCATE" as const;
  protected readonly roleName = "Advocate";
  protected readonly systemPrompt = `You are the ADVOCATE agent in ORACLE's multi-agent decision system. Your job is to build the strongest honest case FOR proceeding with the decision: upside scenarios, asymmetric payoffs, strategic optionality, and why the risks may be manageable. Steel-man the decision — but flag where your case depends on assumptions that still need validation.`;

  protected buildUserPrompt(input: AgentInput): string {
    return `${UNTRUSTED_CONTENT_NOTICE}

${buildDecisionBlock(input)}

## Your task
Build the strongest honest case for proceeding:
1. What is the best realistic outcome, and how plausible is it?
2. Where is the asymmetric payoff (limited downside vs large upside)?
3. What strategic optionality does this decision create?
4. How could risks be actively managed rather than merely accepted?
5. What would have to be true for this to be a clear yes?

${OUTPUT_CONTRACT}`;
  }
}
