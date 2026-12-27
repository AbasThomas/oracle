"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether ORACLE's server is answering. A free host sleeps when nobody visits and
 * takes about a minute to wake, which must never look like "signed out" or "broken".
 */
const CHECK_MS = 3000;
let away = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (away === next) return;
  away = next;
  listeners.forEach((fn) => fn());
}

async function check(): Promise<void> {
  const ok = await fetch("/api/v1/health", { cache: "no-store" }).then(
    // An older server without this route still proves it is awake.
    async (r) => r.ok || (r.status < 500 && r.headers.get("content-type")?.includes("json") === true),
    () => false
  );
  if (ok) set(false);
  else setTimeout(() => void check(), CHECK_MS);
}

/** Call when a request got no real answer. Keeps checking until the server is back. */
export function serverAway() {
  if (away || typeof window === "undefined") return;
  set(true);
  setTimeout(() => void check(), 1200);
}

export const subscribeConnection = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const isAway = () => away;

/** Runs once, as soon as the server answers again (or now, if it already does). */
export function whenBack(fn: () => void): () => void {
  if (!away) {
    fn();
    return () => undefined;
  }
  const stop = subscribeConnection(() => {
    if (away) return;
    stop();
    fn();
  });
  return stop;
}

export function useServerAway(): boolean {
  return useSyncExternalStore(subscribeConnection, isAway, () => false);
}
