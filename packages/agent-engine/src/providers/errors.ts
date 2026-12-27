/**
 * Provider-agnostic error classification for the ModelRouter.
 * Providers attach an HTTP `status` where available; SDK errors are
 * classified by message/status-code heuristics.
 */

export interface ProviderErrorInfo {
  /** True for rate limits, timeouts, 5xx, network failures — safe to retry/fallback. */
  retryable: boolean;
  /** True for auth/permission failures — do NOT fallback silently. */
  auth: boolean;
  /** True for malformed requests / unknown models — do NOT retry blindly. */
  invalidRequest: boolean;
  status?: number;
}

function extractStatus(err: unknown): number | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const e = err as Record<string, unknown>;
  for (const key of ["status", "statusCode", "httpStatusCode", "code"]) {
    const v = e[key];
    if (typeof v === "number" && v >= 100 && v < 600) return v;
  }
  return undefined;
}

export function classifyProviderError(err: unknown): ProviderErrorInfo {
  const status = extractStatus(err);
  const message = err instanceof Error ? err.message : String(err);

  const auth =
    status === 401 ||
    status === 403 ||
    /unauthorized|forbidden|invalid api key|permission_denied|unauthenticated|api key not valid/i.test(
      message
    );

  const invalidRequest =
    !auth &&
    (status === 400 ||
      status === 413 ||
      status === 422 ||
      /invalid request|bad request/i.test(message));

  // Groq's json_object mode returns 400 json_validate_failed on bad model JSON —
  // that's a generation failure, retryable, not a client error.
  const jsonValidateFailed = /json_validate_failed|validate JSON/i.test(message);

  const retryable =
    !auth &&
    (jsonValidateFailed ||
      status === undefined || // network/timeout/unknown → treat as transient
      status === 402 || // payment/quota exhausted — provider unavailable, fall back
      status === 404 || // model/endpoint unavailable — router should try next provider
      status === 408 ||
      status === 409 ||
      status === 429 ||
      status >= 500 ||
      /timeout|timed out|rate.?limit|resource_exhausted|overloaded|unavailable|econnrefused|enotfound|fetch failed|socket/i.test(
        message
      ));

  return { retryable, auth, invalidRequest: invalidRequest && !jsonValidateFailed, status };
}

export function isRetryableProviderError(err: unknown): boolean {
  return classifyProviderError(err).retryable;
}
