import type { AIProvider } from "../providers/types";
import { specialistFixture } from "../fixtures";
import {
  normalizeAgentResult,
  StructuredAgentResultSchema,
  type StructuredAgentResult,
} from "../schemas";
import type { Agent, AgentInput, AgentType } from "../types";

export abstract class BaseAgent implements Agent {
  abstract readonly type: AgentType;
  protected abstract readonly roleName: string;
  protected abstract readonly systemPrompt: string;
  protected abstract buildUserPrompt(input: AgentInput): string;

  constructor(protected readonly provider: AIProvider) {}

  async execute(input: AgentInput): Promise<StructuredAgentResult> {
    const model =
      this.type === "JUDGE"
        ? process.env.MODEL_JUDGE
        : process.env.MODEL_SPECIALIST;

    const raw = await this.provider.generateStructured(
      this.buildUserPrompt(input),
      StructuredAgentResultSchema,
      {
        model,
        system: this.systemPrompt,
        temperature: 0.4,
        maxTokens: 4096,
        fixture: this.provider.name === "mock" ? specialistFixture(this.type, input) : undefined,
      }
    );

    return normalizeAgentResult(raw, this.roleName.toLowerCase().replace(/\s+/g, "_"));
  }
}
