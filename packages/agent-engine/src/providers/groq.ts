import type { ZodType } from "zod";
import type { AIProvider, GenerateStructuredOptions } from "./types";

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_HTTP_RETRIES = 3;
const DEFAULT_TIMEOUT_MS = 60_000;

const JSON_INSTRUCTION = `
Respond with a single JSON object only — no markdown, no commentary.
The JSON must conform exactly to this shape:
{
  "agent": string,
  "summary": string,
  "findings": [{ "title": string, "description": string, "category": "opportunity"|"risk"|"assumption"|"weakness"|"recommendation", "reasoning": string, "confidence": number (0-1), "evidenceIds": string[] }],
  "assumptions": string[],
  "risks": string[],
  "confidence": number (0-1),
  "evidence": [{ "id"?: string, "title": string, "url": string, "publisher"?: string, "publishedAt"?: string, "excerpt"?: string, "relevance"?: number (0-1), "sourceType"?: string }]
}
Produce between 2 and 6 findings. Never fabricate evidence URLs — only include evidence you were actually given.`;

interface GroqMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Transient failures worth retrying: rate limits, server errors, network issues. */
class TransientGroqError extends Error {
  constructor(
    message: string,
    readonly retryAfterMs?: number
  ) {
    super(message);
  }
}

function isTransientStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GroqProvider implements AIProvider {
  readonly name = "groq";

  private readonly timeoutMs: number;
  private readonly httpRetries: number;

  constructor(private readonly apiKey: string) {
    this.timeoutMs = Number(process.env.GROQ_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
    this.httpRetries = Number(process.env.GROQ_HTTP_RETRIES) || DEFAULT_HTTP_RETRIES;
  }

  async generateStructured<T>(
    prompt: string,
    schema: ZodType<T>,
    options: GenerateStructuredOptions = {}
  ): Promise<T> {
    const model = options.model ?? process.env.MODEL_SPECIALIST ?? "openai/gpt-oss-20b";
    const maxRetries = DEFAULT_MAX_RETRIES;
    const messages: GroqMessage[] = [
      {
        role: "system",
        content:
          options.system ??
          "You are a specialist analysis agent inside ORACLE, a multi-agent decision intelligence system. Be rigorous, specific and honest about uncertainty.",
      },
      { role: "user", content: `${prompt}\n\n${JSON_INSTRUCTION}` },
    ];

    let lastError = "";
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const content = await this.chatWithRetry(messages, {
        model,
        temperature: options.temperature ?? 0.4,
        maxTokens: options.maxTokens ?? 4096,
      });

      let parsed: unknown;
      try {
        parsed = JSON.parse(stripCodeFences(content));
      } catch {
        lastError = "Response was not valid JSON";
        messages.push({ role: "assistant", content });
        messages.push({
          role: "user",
          content: `Your previous response was not valid JSON (${lastError}). Return only the JSON object.`,
        });
        continue;
      }

      const result = schema.safeParse(parsed);
      if (result.success) return result.data;

      lastError = result.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      messages.push({ role: "assistant", content });
      messages.push({
        role: "user",
        content: `Your JSON failed validation: ${lastError}. Fix it and return the corrected JSON object only.`,
      });
    }

    throw new Error(`Groq structured generation failed after ${maxRetries + 1} attempts: ${lastError}`);
  }

  /**
   * Calls the chat endpoint with per-request timeout and exponential-backoff
   * retries on transient failures (429, 5xx, timeouts, network errors).
   */
  private async chatWithRetry(
    messages: GroqMessage[],
    params: { model: string; temperature: number; maxTokens: number }
  ): Promise<string> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.httpRetries; attempt++) {
      try {
        return await this.chat(messages, params);
      } catch (error) {
        lastError = error;
        const transient =
          error instanceof TransientGroqError ||
          error instanceof TypeError || // fetch network failure
          (error instanceof Error && error.name === "TimeoutError");
        if (!transient || attempt === this.httpRetries) break;

        const retryAfter = error instanceof TransientGroqError ? error.retryAfterMs : undefined;
        const backoff = retryAfter ?? 500 * 2 ** attempt + Math.random() * 250;
        await sleep(Math.min(backoff, 30_000));
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  private async chat(
    messages: GroqMessage[],
    params: { model: string; temperature: number; maxTokens: number }
  ): Promise<string> {
    let res: Response;
    try {
      res = await fetch(GROQ_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: params.model,
          messages,
          temperature: params.temperature,
          max_tokens: params.maxTokens,
          response_format: { type: "json_object" },
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new TransientGroqError(`Groq request timed out after ${this.timeoutMs}ms`);
      }
      throw error; // TypeError network failure — treated as transient by caller
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const retryAfterHeader = res.headers.get("retry-after");
      const retryAfterMs = retryAfterHeader
        ? Number(retryAfterHeader) * 1000 || undefined
        : undefined;
      const message = `Groq API error ${res.status}: ${body.slice(0, 300)}`;
      // Groq's json_object mode returns 400 json_validate_failed when the model
      // emits unparseable JSON. That's a generation failure, not a client error
      // — retry it like a transient error so the model gets another shot.
      if (res.status === 400 && /json_validate_failed|validate JSON/i.test(body)) {
        throw new TransientGroqError(message, 1_000);
      }
      if (isTransientStatus(res.status)) {
        throw new TransientGroqError(message, retryAfterMs);
      }
      throw new Error(message);
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("Groq returned empty response");
    return content;
  }
}

function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const fence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return fence ? fence[1] : trimmed;
}
