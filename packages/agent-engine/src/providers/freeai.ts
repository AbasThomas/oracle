import type { ZodType } from "zod";
import {
  generateJsonWithRetry,
  stripCodeFences,
} from "./json-mode.js";
import type {
  AIProvider,
  GenerateOptions,
  GenerateStructuredOptions,
  ProviderHealth,
} from "./types.js";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface FreeAIEnv {
  FREEAI_API_KEY?: string;
  FREEAI_BASE_URL?: string;
  FREEAI_MODEL?: string;
}

const DEFAULT_BASE_URL = "https://api.freeai.dev/v1";
const REQUEST_TIMEOUT_MS = 60_000;

/**
 * FreeAI provider — OpenAI-compatible chat-completions API.
 * Configure via FREEAI_API_KEY, FREEAI_BASE_URL (optional) and FREEAI_MODEL.
 */
export class FreeAIProvider implements AIProvider {
  readonly name: string;
  private baseUrl: string;
  private model: string;

  constructor(
    private apiKey: string,
    env: FreeAIEnv = process.env as FreeAIEnv,
    name = "freeai"
  ) {
    this.name = name;
    this.baseUrl = (env.FREEAI_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.model = env.FREEAI_MODEL ?? "default";
  }

  private modelFor(options?: { model?: string }): string {
    return options?.model ?? this.model;
  }

  private async chat(
    messages: ChatMessage[],
    options?: { model?: string; temperature?: number; maxTokens?: number; stream?: boolean }
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelFor(options),
          messages,
          temperature: options?.temperature ?? 0.3,
          ...(options?.maxTokens ? { max_tokens: options.maxTokens } : {}),
          ...(options?.stream ? { stream: true } : {}),
        }),
        signal: controller.signal,
      });
    } finally {
      // Timeout aborts the request; keep timer alive only until headers arrive
      // for streaming bodies, which continue after this returns.
      if (!options?.stream) clearTimeout(timer);
      else setTimeout(() => clearTimeout(timer), REQUEST_TIMEOUT_MS + 5_000);
    }
  }

  private buildMessages(prompt: string, options?: GenerateOptions): ChatMessage[] {
    const messages: ChatMessage[] = [];
    if (options?.system) messages.push({ role: "system", content: options.system });
    messages.push({ role: "user", content: prompt });
    return messages;
  }

  async generate(prompt: string, options?: GenerateOptions): Promise<string> {
    const res = await this.chat(this.buildMessages(prompt, options), options);
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`FreeAI request failed (${res.status}): ${body.slice(0, 300)}`);
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return json.choices?.[0]?.message?.content ?? "";
  }

  async *stream(prompt: string, options?: GenerateOptions): AsyncIterable<string> {
    const res = await this.chat(this.buildMessages(prompt, options), {
      ...options,
      stream: true,
    });
    if (!res.ok || !res.body) {
      const body = await res.text().catch(() => "");
      throw new Error(`FreeAI stream failed (${res.status}): ${body.slice(0, 300)}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let idx: number;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return;
        try {
          const parsed = JSON.parse(data) as {
            choices?: { delta?: { content?: string } }[];
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) yield delta;
        } catch {
          // partial JSON across chunks — ignore malformed SSE data lines
        }
      }
    }
  }

  async generateStructured<T>(
    prompt: string,
    schema: ZodType<T>,
    options?: GenerateStructuredOptions
  ): Promise<T> {
    const model = this.modelFor(options);
    const result = await generateJsonWithRetry(
      async (messages) => {
        const res = await this.chat(messages, {
          model,
          temperature: options?.temperature ?? 0.3,
          maxTokens: options?.maxTokens,
        });
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          throw new Error(`FreeAI request failed (${res.status}): ${body.slice(0, 300)}`);
        }
        const json = (await res.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        return json.choices?.[0]?.message?.content ?? "";
      },
      prompt,
      schema,
      { system: options?.system }
    );
    if (options?.executionMeta) {
      options.executionMeta.provider = this.name;
      options.executionMeta.model = model;
    }
    return result;
  }

  async healthCheck(): Promise<ProviderHealth> {
    try {
      const res = await fetch(`${this.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        return { ok: false, detail: `HTTP ${res.status}` };
      }
      return { ok: true, detail: this.model };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }
}

export function createFreeAIProvider(env: FreeAIEnv = process.env as FreeAIEnv): FreeAIProvider | null {
  const key = env.FREEAI_API_KEY;
  if (!key) return null;
  return new FreeAIProvider(key, env);
}
