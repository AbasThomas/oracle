import type { ZodType } from "zod";
import type {
  AIProvider,
  GenerateOptions,
  GenerateStructuredOptions,
  ProviderHealth,
} from "../providers/types.js";
import { ModelRouter } from "./model-router.js";

/**
 * Drop-in AIProvider that delegates every call to the ModelRouter.
 * Agent code stays provider-agnostic; the router decides which backend
 * actually serves each request and records it via executionMeta.
 */
export class RoutedAIProvider implements AIProvider {
  readonly name = "routed";

  constructor(readonly router: ModelRouter) {}

  generate(prompt: string, options?: GenerateOptions): Promise<string> {
    return this.router.generate(prompt, options);
  }

  stream(prompt: string, options?: GenerateOptions): AsyncIterable<string> {
    return this.router.stream(prompt, options);
  }

  generateStructured<T>(
    prompt: string,
    schema: ZodType<T>,
    options?: GenerateStructuredOptions
  ): Promise<T> {
    return this.router.generateStructured(prompt, schema, options);
  }

  async healthCheck(): Promise<ProviderHealth> {
    const all = await this.router.healthCheck();
    const entries = Object.entries(all);
    const okCount = entries.filter(([, h]) => h.ok).length;
    return {
      ok: okCount > 0,
      detail: entries.map(([n, h]) => `${n}:${h.ok ? "ok" : "fail"}`).join(", "),
    };
  }
}
