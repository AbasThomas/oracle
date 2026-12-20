import type { ZodType } from "zod";
import type { AIProvider, GenerateStructuredOptions } from "./types";

/**
 * Deterministic provider for local development and tests.
 * Returns the fixture passed by the caller (validated against the schema),
 * or a minimal valid empty result when no fixture is supplied.
 */
export class MockProvider implements AIProvider {
  readonly name = "mock";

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
    return result.data;
  }
}
