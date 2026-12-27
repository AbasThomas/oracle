import type { ZodType } from "zod";
import { classifyProviderError } from "../providers/errors.js";
import type {
  AIProvider,
  ExecutionMeta,
  GenerateOptions,
  GenerateStructuredOptions,
  ProviderHealth,
} from "../providers/types.js";

export interface ProviderEntry {
  provider: AIProvider;
  /** Lower = preferred. */
  priority: number;
  /** Epoch ms until which this provider is skipped after failures. */
  cooldownUntil: number;
  consecutiveFailures: number;
}

export interface RouterRoleOverride {
  /** Provider names allowed for this role, in preference order. */
  providers?: string[];
  /** Force a specific model id for this role. */
  model?: string;
}

export interface ModelRouterOptions {
  /** Called when a request falls back from one provider to another. */
  onFallback?: (info: {
    from: string;
    to: string;
    agentType?: string;
    reason: string;
  }) => void;
  /** Called when a provider fails with a non-retryable (auth/invalid) error. */
  onProviderError?: (provider: string, err: unknown) => void;
  /** Per-call timeout; defaults to PROVIDER_CALL_TIMEOUT_MS or 90s. */
  callTimeoutMs?: number;
  /** Base cooldown after a retryable failure; doubles per consecutive failure. */
  cooldownBaseMs?: number;
  /** Max cooldown cap. */
  cooldownMaxMs?: number;
}

const DEFAULT_CALL_TIMEOUT_MS = 90_000;
const DEFAULT_COOLDOWN_BASE_MS = 5_000;
const DEFAULT_COOLDOWN_MAX_MS = 120_000;

interface EnvLike {
  AI_PROVIDER_PRIORITY?: string;
  ROUTER_ROLE_MODELS?: string;
  PROVIDER_CALL_TIMEOUT_MS?: string;
  PROVIDER_COOLDOWN_MS?: string;
}

/**
 * Central model router. Orders configured providers by priority (globally or
 * per agent role), tracks availability via failure cooldowns, and falls back
 * across providers on retryable errors only. Auth and invalid-request errors
 * are surfaced immediately — silent fallback would hide the real problem.
 */
export class ModelRouter {
  private entries: ProviderEntry[] = [];
  private roleOverrides = new Map<string, RouterRoleOverride>();
  private opts: Required<Omit<ModelRouterOptions, "onFallback" | "onProviderError">> &
    Pick<ModelRouterOptions, "onFallback" | "onProviderError">;

  constructor(
    providers: { provider: AIProvider; priority?: number }[],
    options: ModelRouterOptions = {},
    env: EnvLike = process.env as EnvLike
  ) {
    this.entries = providers
      .map((p, i) => ({
        provider: p.provider,
        priority: p.priority ?? i,
        cooldownUntil: 0,
        consecutiveFailures: 0,
      }))
      .sort((a, b) => a.priority - b.priority);

    this.opts = {
      callTimeoutMs:
        options.callTimeoutMs ??
        (Number(env.PROVIDER_CALL_TIMEOUT_MS) || DEFAULT_CALL_TIMEOUT_MS),
      cooldownBaseMs:
        options.cooldownBaseMs ??
        (Number(env.PROVIDER_COOLDOWN_MS) || DEFAULT_COOLDOWN_BASE_MS),
      cooldownMaxMs: DEFAULT_COOLDOWN_MAX_MS,
      onFallback: options.onFallback,
      onProviderError: options.onProviderError,
    };

    const raw = env.ROUTER_ROLE_MODELS;
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Record<string, RouterRoleOverride>;
        for (const [role, override] of Object.entries(parsed)) {
          this.roleOverrides.set(role.toUpperCase(), override);
        }
      } catch {
        console.warn("[model-router] ROUTER_ROLE_MODELS is not valid JSON — ignoring");
      }
    }
  }

  /** Ordered candidate entries for a request, honoring role overrides + cooldowns. */
  private candidatesFor(agentType?: string): ProviderEntry[] {
    const override = agentType
      ? this.roleOverrides.get(agentType.toUpperCase()) ??
        this.roleOverrides.get("*")
      : undefined;

    let pool = this.entries;
    if (override?.providers?.length) {
      const allowed = new Set(override.providers.map((p) => p.toLowerCase()));
      pool = pool.filter((e) => allowed.has(e.provider.name));
    }

    const now = Date.now();
    const available = pool.filter((e) => e.cooldownUntil <= now);
    // If everything is cooling down, still try the least-recently-failed one
    // rather than failing outright — a stale cooldown beats no provider.
    return available.length > 0 ? available : [...pool].sort((a, b) => a.cooldownUntil - b.cooldownUntil).slice(0, 1);
  }

  private recordSuccess(entry: ProviderEntry) {
    entry.consecutiveFailures = 0;
    entry.cooldownUntil = 0;
  }

  private recordFailure(entry: ProviderEntry, err: unknown) {
    const info = classifyProviderError(err);
    if (!info.retryable) return; // auth/invalid handled by caller
    entry.consecutiveFailures += 1;
    const cooldown = Math.min(
      this.opts.cooldownBaseMs * 2 ** (entry.consecutiveFailures - 1),
      this.opts.cooldownMaxMs
    );
    entry.cooldownUntil = Date.now() + cooldown;
  }

  private async withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`${label} timed out after ${ms}ms`)),
            ms
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Routes a structured-generation request across providers until one
   * succeeds or all candidates are exhausted.
   */
  async generateStructured<T>(
    prompt: string,
    schema: ZodType<T>,
    options: GenerateStructuredOptions = {}
  ): Promise<T> {
    const candidates = this.candidatesFor(options.agentType);
    if (candidates.length === 0) {
      throw new Error("ModelRouter: no AI providers configured");
    }

    const roleOverride = options.agentType
      ? this.roleOverrides.get(options.agentType.toUpperCase()) ??
        this.roleOverrides.get("*")
      : undefined;
    const routedOptions: GenerateStructuredOptions = {
      ...options,
      ...(roleOverride?.model ? { model: roleOverride.model } : {}),
      executionMeta: options.executionMeta ?? {},
    };

    let lastError: unknown;
    for (const entry of candidates) {
      const provider = entry.provider;
      try {
        const result = await this.withTimeout(
          provider.generateStructured(prompt, schema, routedOptions),
          this.opts.callTimeoutMs,
          `${provider.name}.generateStructured`
        );
        // Ensure meta is populated even if the provider didn't set it.
        if (routedOptions.executionMeta && !routedOptions.executionMeta.provider) {
          routedOptions.executionMeta.provider = provider.name;
          routedOptions.executionMeta.model = routedOptions.model;
        }
        this.recordSuccess(entry);
        return result;
      } catch (err) {
        lastError = err;
        const info = classifyProviderError(err);

        if (info.auth || info.invalidRequest) {
          // Do not silently switch providers on auth/invalid-request errors —
          // surface the underlying issue instead.
          this.opts.onProviderError?.(provider.name, err);
          throw err;
        }

        if (!info.retryable) {
          this.opts.onProviderError?.(provider.name, err);
          throw err;
        }

        this.recordFailure(entry, err);
        const next = candidates[candidates.indexOf(entry) + 1];
        const reason = info.status
          ? `HTTP ${info.status}`
          : err instanceof Error
            ? err.message.slice(0, 200)
            : "unknown error";
        const fallbackInfo = {
          from: provider.name,
          to: next?.provider.name ?? "none",
          agentType: options.agentType,
          reason,
        };
        this.opts.onFallback?.(fallbackInfo);
        options.onFallback?.({ from: fallbackInfo.from, to: fallbackInfo.to, reason });
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error(`All AI providers failed: ${String(lastError)}`);
  }

  /** Routes plain-text generation to the best available provider. */
  async generate(prompt: string, options: GenerateOptions = {}): Promise<string> {
    const candidates = this.candidatesFor(options.agentType);
    if (candidates.length === 0) throw new Error("ModelRouter: no AI providers configured");

    let lastError: unknown;
    for (const entry of candidates) {
      try {
        const result = await this.withTimeout(
          entry.provider.generate(prompt, options),
          this.opts.callTimeoutMs,
          `${entry.provider.name}.generate`
        );
        this.recordSuccess(entry);
        return result;
      } catch (err) {
        lastError = err;
        const info = classifyProviderError(err);
        if (info.auth || info.invalidRequest || !info.retryable) {
          this.opts.onProviderError?.(entry.provider.name, err);
          throw err;
        }
        this.recordFailure(entry, err);
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  /**
   * Streaming: picks the first available provider that supports streaming.
   * Mid-stream fallback is not possible — the chosen provider owns the stream.
   */
  async *stream(prompt: string, options: GenerateOptions = {}): AsyncIterable<string> {
    const candidates = this.candidatesFor(options.agentType);
    const entry = candidates[0];
    if (!entry) throw new Error("ModelRouter: no AI providers configured");
    try {
      yield* entry.provider.stream(prompt, options);
      this.recordSuccess(entry);
    } catch (err) {
      this.recordFailure(entry, err);
      throw err;
    }
  }

  async healthCheck(): Promise<Record<string, ProviderHealth>> {
    const results: Record<string, ProviderHealth> = {};
    await Promise.all(
      this.entries.map(async (e) => {
        results[e.provider.name] = await e.provider.healthCheck();
      })
    );
    return results;
  }

  /** Names of registered providers, in priority order. */
  providerNames(): string[] {
    return this.entries.map((e) => e.provider.name);
  }
}
