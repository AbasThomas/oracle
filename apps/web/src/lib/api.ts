import { serverAway } from "./connection";

const BASE = "/api/v1";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: unknown
  ) {
    super(message);
  }

  /** The server never really answered: asleep, restarting, or no internet. */
  get unreachable() {
    return this.status === 0;
  }
}

/** Turns "nothing answered" into one recognisable error, whatever produced it. */
async function reach(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, init);
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    serverAway();
    throw new ApiError(0, "ORACLE can't be reached right now.");
  }
  // Our API always answers in JSON. A bare 5xx comes from whatever stands in front of it.
  const gateway = res.status >= 500 && !res.headers.get("content-type")?.includes("json");
  if (gateway || res.status === 502 || res.status === 503 || res.status === 504) {
    serverAway();
    throw new ApiError(0, "ORACLE can't be reached right now.");
  }
  return res;
}

// Single-flight refresh: the backend rotates refresh tokens on every call,
// so concurrent 401s must share one refresh attempt or the second would
// reuse an already-revoked token and log the user out.
let refreshPromise: Promise<boolean> | null = null;

const NO_REFRESH_RETRY = ["/auth/refresh", "/auth/login", "/auth/register"];

async function tryRefresh(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = reach("/auth/refresh", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
      .then(async (r) => {
        if (r.ok) return true;
        // Another tab may have refreshed a moment earlier. The cookie is shared, so check it.
        await new Promise((resolve) => setTimeout(resolve, 350));
        return (await reach("/auth/me", { credentials: "include" })).ok;
      })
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
  const res = await reach(path, {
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
  post: <T>(path: string, body?: unknown, signal?: AbortSignal) =>
    request<T>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined, signal }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "DELETE", body: body ? JSON.stringify(body) : undefined }),
};
