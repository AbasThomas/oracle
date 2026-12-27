/** Holds a typed decision while someone signs in, so they come back to it. */
export const PENDING_DECISION_KEY = "oracle_pending_decision";

/** Where to go after signing in. Only ever a page of ours. */
export function pageAfterSignIn(search: string): string {
  const next = new URLSearchParams(search).get("next");
  return next && /^\/app(\/[\w-]+)*(\?[\w=&-]*)?$/.test(next) ? next : "/app";
}

/** The sign-in page, with a way back to where the person was. */
export const signInFrom = (path: string) => `/login?next=${encodeURIComponent(path)}`;
