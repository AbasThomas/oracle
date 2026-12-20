const BASE = "/api/v1";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: unknown
  ) {
    super(message);
  }
}

// Single-flight refresh: the backend rotates refresh tokens on every call,
// so concurrent 401s must share one refresh attempt or the second would
// reuse an already-revoked token and log the user out.
let refreshPromise: Promise<boolean> | null = null;

const NO_REFRESH_RETRY = ["/auth/refresh", "/auth/login", "/auth/register"];

async function tryRefresh(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch(`${BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  const ok = await refreshPromise;
  if (!ok && typeof window !== "undefined") {
    window.dispatchEvent(new Event("oracle:auth-expired"));
  }
  return ok;
}

async function request<T>(path: string, init?: RequestInit, retried = false): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...init?.headers },
    ...init,
  });

  if (res.status === 204) return undefined as T;

  // Access token expired? Refresh once and retry the original request.
  if (
    res.status === 401 &&
    !retried &&
    !NO_REFRESH_RETRY.some((p) => path.startsWith(p))
  ) {
    if (await tryRefresh()) {
      return request<T>(path, init, true);
    }
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, data?.message ?? res.statusText, data);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};
