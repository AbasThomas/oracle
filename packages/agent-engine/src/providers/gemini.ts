import { GoogleGenAI } from "@google/genai";
import type { ZodType } from "zod";
import {
  generateJsonWithRetry,
} from "./json-mode.js";
import { classifyProviderError } from "./errors.js";
import type {
  AIProvider,
  GenerateOptions,
  GenerateStructuredOptions,
  ProviderHealth,
} from "./types.js";

// gemini-2.5-flash is deprecated for new API keys — 3.x flash models are the
// current generation. Override via GEMINI_MODEL.
const DEFAULT_MODEL = "gemini-3.6-flash";
const DEFAULT_BACKUP_MODEL = "gemini-3.5-flash-lite";

interface GeminiEnv {
  GOOGLE_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_BACKUP_MODEL?: string;
  GEMINI_FLASH_MODEL?: string;
  GEMINI_PRO_MODEL?: string;
}

/**
 * Google Gemini provider via the official @google/genai SDK.
 * GEMINI_MODEL is primary; GEMINI_BACKUP_MODEL (default flash-lite) is tried
 * once when the primary fails with a retryable error (quota, 404, 5xx).
 * GEMINI_PRO_MODEL can be used for heavier reasoning roles via routing config.
 */
export class GeminiProvider implements AIProvider {
  readonly name = "gemini";
  private ai: GoogleGenAI | null = null;

  constructor(
    private apiKey: string,
    private env: GeminiEnv = process.env as GeminiEnv
  ) {}

  private client(): GoogleGenAI {
    if (!this.ai) this.ai = new GoogleGenAI({ apiKey: this.apiKey });
    return this.ai;
  }

  private modelFor(options?: { model?: string; agentType?: string }): string {
    if (options?.model) return options.model;
    if (options?.agentType === "JUDGE" || options?.agentType === "SIMULATOR") {
      return this.env.GEMINI_PRO_MODEL ?? this.env.GEMINI_MODEL ?? DEFAULT_MODEL;
    }
    return this.env.GEMINI_MODEL ?? DEFAULT_MODEL;
  }

  /** Backup model used when the primary fails retryably. */
  private backupModelFor(primary: string): string | null {
    const backup = this.env.GEMINI_BACKUP_MODEL ?? DEFAULT_BACKUP_MODEL;
    return backup && backup !== primary ? backup : null;
  }

  /** Runs `call` on the primary model, then once on the backup on retryable failure. */
  private async withModelFallback<T>(
    primary: string,
    call: (model: string) => Promise<T>
  ): Promise<{ result: T; model: string }> {
    try {
      return { result: await call(primary), model: primary };
    } catch (err) {
      const backup = this.backupModelFor(primary);
      if (!backup || !classifyProviderError(err).retryable) throw err;
      return { result: await call(backup), model: backup };
    }
  }

  private config(options?: GenerateOptions) {
    return {
      ...(options?.system ? { systemInstruction: options.system } : {}),
      ...(options?.temperature !== undefined
        ? { temperature: options.temperature }
        : {}),
      ...(options?.maxTokens !== undefined
        ? { maxOutputTokens: options.maxTokens }
        : {}),
    };
  }

  async generate(prompt: string, options?: GenerateOptions): Promise<string> {
    const primary = this.modelFor(options);
    const { result, model } = await this.withModelFallback(primary, async (m) => {
      const res = await this.client().models.generateContent({
        model: m,
        contents: prompt,
        config: this.config(options),
      });
      return res.text ?? "";
    });
    void model;
    return result;
  }

  async *stream(prompt: string, options?: GenerateOptions): AsyncIterable<string> {
    const primary = this.modelFor(options);
    // Fallback only applies before the stream starts — once chunks flow, the
    // chosen model owns the stream.
    let model = primary;
    let stream;
    try {
      stream = await this.client().models.generateContentStream({
        model: primary,
        contents: prompt,
        config: this.config(options),
      });
    } catch (err) {
      const backup = this.backupModelFor(primary);
      if (!backup || !classifyProviderError(err).retryable) throw err;
      model = backup;
      stream = await this.client().models.generateContentStream({
        model: backup,
        contents: prompt,
        config: this.config(options),
      });
    }
    void model;
    for await (const chunk of stream) {
      const text = chunk.text;
      if (text) yield text;
    }
  }

  async generateStructured<T>(
    prompt: string,
    schema: ZodType<T>,
    options?: GenerateStructuredOptions
  ): Promise<T> {
    const primary = this.modelFor(options);
    const { result, model } = await this.withModelFallback(primary, async (m) =>
      generateJsonWithRetry(
        async (messages) => {
          const system = messages.find((msg) => msg.role === "system")?.content;
          const user = messages
            .filter((msg) => msg.role !== "system")
            .map((msg) => `${msg.role === "assistant" ? "Previous response" : "User"}: ${msg.content}`)
            .join("\n\n");
          const res = await this.client().models.generateContent({
            model: m,
            contents: user,
            config: {
              ...(system ? { systemInstruction: system } : {}),
              temperature: options?.temperature ?? 0.3,
              ...(options?.maxTokens !== undefined
                ? { maxOutputTokens: options.maxTokens }
                : {}),
            },
          });
          return res.text ?? "";
        },
        prompt,
        schema,
        {
          system: options?.system,
        }
      )
    );
    if (options?.executionMeta) {
      options.executionMeta.provider = this.name;
      options.executionMeta.model = model;
    }
    return result;
  }

  async healthCheck(): Promise<ProviderHealth> {
    try {
      await this.client().models.list();
      return { ok: true, detail: this.modelFor() };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }
}

export function createGeminiProvider(env: GeminiEnv = process.env as GeminiEnv): GeminiProvider | null {
  const key = env.GOOGLE_API_KEY;
  if (!key) return null;
  return new GeminiProvider(key, env);
}
