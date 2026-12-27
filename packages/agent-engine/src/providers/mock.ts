import type { ZodType } from "zod";
import type {
  AIProvider,
  GenerateOptions,
  GenerateStructuredOptions,
  ProviderHealth,
} from "./types";

/**
 * Deterministic provider for local development and tests.
 * Returns the fixture passed by the caller (validated against the schema),
 * or a minimal valid empty result when no fixture is supplied.
 */
export class MockProvider implements AIProvider {
  readonly name = "mock";

  async generate(prompt: string, _options?: GenerateOptions): Promise<string> {
    return `Mock provider response for: ${prompt.slice(0, 120)}`;
  }

  async *stream(prompt: string, options?: GenerateOptions): AsyncIterable<string> {
    const text = await this.generate(prompt, options);
    for (const word of text.split(" ")) {
      yield `${word} `;
    }
  }

  async generateStructured<T>(
    _prompt: string,
    schema: ZodType<T>,
    options: GenerateStructuredOptions = {}
  ): Promise<T> {
    const raw =
      options.fixture ??
      {
        agent: "mock",
        summary: "Mock provider: no AI backend configured.",
        findings: [],
        assumptions: [],
        risks: [],
        confidence: 0,
        evidence: [],
      };

    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`Mock fixture failed schema validation: ${result.error.message}`);
    }
    if (options.executionMeta) {
      options.executionMeta.provider = this.name;
      options.executionMeta.model = "mock";
    }
    return result.data;
  }

  async healthCheck(): Promise<ProviderHealth> {
    return { ok: true, detail: "deterministic mock" };
  }
}
