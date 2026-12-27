import { createFreeAIProvider, FreeAIProvider } from "../providers/freeai.js";
import { createGeminiProvider } from "../providers/gemini.js";
import { GroqProvider } from "../providers/groq.js";
import { MockProvider } from "../providers/mock.js";
import type { AIProvider } from "../providers/types.js";
import { ModelRouter, type ModelRouterOptions } from "./model-router.js";
import { RoutedAIProvider } from "./routed-provider.js";

export { ModelRouter } from "./model-router.js";
export { RoutedAIProvider } from "./routed-provider.js";
export type { ModelRouterOptions, RouterRoleOverride } from "./model-router.js";

const DEFAULT_PRIORITY = ["gemini", "freeai", "groq", "huggingface"];

interface RouterEnv {
  AI_PROVIDER?: string;
  AI_PROVIDER_PRIORITY?: string;
  GOOGLE_API_KEY?: string;
  FREEAI_API_KEY?: string;
  GROQ_API_KEY?: string;
  HF_API_KEY?: string;
  HF_BASE_URL?: string;
  HF_MODEL?: string;
  [key: string]: string | undefined;
}

function buildProvider(name: string, env: RouterEnv): AIProvider | null {
  switch (name) {
    case "gemini":
      return createGeminiProvider(env);
    case "freeai":
      return createFreeAIProvider(env);
    case "groq":
      return env.GROQ_API_KEY ? new GroqProvider(env.GROQ_API_KEY) : null;
    case "huggingface": {
      if (!env.HF_API_KEY) return null;
      return new FreeAIProvider(
        env.HF_API_KEY,
        {
          FREEAI_BASE_URL: env.HF_BASE_URL ?? "https://router.huggingface.co/v1",
          FREEAI_MODEL: env.HF_MODEL ?? "meta-llama/Llama-3.3-70B-Instruct",
        },
        "huggingface"
      );
    }
    default:
      return null;
  }
}

/**
 * Builds the routed provider from environment configuration.
 * - AI_PROVIDER=mock forces the deterministic mock (dev/test path).
 * - Providers are registered only when their API key is present.
 * - AI_PROVIDER_PRIORITY (comma-separated) controls fallback order;
 *   unlisted providers are appended in DEFAULT_PRIORITY order.
 * - Falls back to MockProvider when no real provider is configured,
 *   preserving the previous createAIProvider behavior.
 */
export function createRoutedAIProvider(
  env: RouterEnv = process.env as RouterEnv,
  hooks: ModelRouterOptions = {}
): AIProvider {
  if (env.AI_PROVIDER?.toLowerCase() === "mock") {
    return new MockProvider();
  }

  const priorityList = (env.AI_PROVIDER_PRIORITY ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const order = [...priorityList, ...DEFAULT_PRIORITY.filter((n) => !priorityList.includes(n))];

  const providers: { provider: AIProvider; priority: number }[] = [];
  order.forEach((name, i) => {
    const provider = buildProvider(name, env);
    if (provider) providers.push({ provider, priority: i });
  });

  if (providers.length === 0) {
    console.warn(
      "[agent-engine] No AI provider keys configured — using mock provider"
    );
    return new MockProvider();
  }

  const router = new ModelRouter(providers, hooks, env);
  return new RoutedAIProvider(router);
}
