import { GroqProvider } from "./groq";
import { MockProvider } from "./mock";
import { NullSearchProvider, TavilySearchProvider } from "./search";
import type { AIProvider, SearchProvider } from "./types";

export function createAIProvider(env: NodeJS.ProcessEnv = process.env): AIProvider {
  const requested = env.AI_PROVIDER?.toLowerCase();
  if (requested === "mock") return new MockProvider();
  if (requested === "groq" || (!requested && env.GROQ_API_KEY)) {
    if (!env.GROQ_API_KEY) {
      // No key configured yet — fall back to the deterministic mock so the
      // pipeline remains exercisable. Set GROQ_API_KEY to activate Groq.
      console.warn("[agent-engine] AI_PROVIDER=groq but GROQ_API_KEY is empty — using mock provider");
      return new MockProvider();
    }
    return new GroqProvider(env.GROQ_API_KEY);
  }
  // Default: use Groq when a key is present, otherwise the deterministic mock.
  if (env.GROQ_API_KEY) return new GroqProvider(env.GROQ_API_KEY);
  return new MockProvider();
}

export function createSearchProvider(env: NodeJS.ProcessEnv = process.env): SearchProvider {
  const requested = env.SEARCH_PROVIDER?.toLowerCase();
  const key = env.TAVILY_API_KEY ?? env.SEARCH_API_KEY;
  if ((requested === "tavily" || (!requested && key)) && key) {
    return new TavilySearchProvider(key);
  }
  return new NullSearchProvider();
}

export * from "./types";
export { GroqProvider } from "./groq";
export { MockProvider } from "./mock";
export { NullSearchProvider, TavilySearchProvider } from "./search";
