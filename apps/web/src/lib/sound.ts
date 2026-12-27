"use client";

import { useEffect, useSyncExternalStore } from "react";
import { isAudioUnlocked, primeAudio } from "./tts/speech-player";

/**
 * Whether ORACLE speaks out loud. On unless someone turns it off, but browsers
 * stay silent until the first click or key press, so `useSound` is only true
 * once sound can really come out.
 */
const KEY = "oracle_sound";
const listeners = new Set<() => void>();
let live = false;

/** What they chose, whether or not the browser allows sound yet. */
export const soundWanted = () => {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
};
const refresh = () => {
  const next = soundWanted() && isAudioUnlocked();
  if (next === live) return;
  live = next;
  listeners.forEach((fn) => fn());
};

/** Call from a click. */
export function setSound(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // Private windows can refuse storage. The choice lasts until the page closes.
  }
  if (on) void primeAudio().then(refresh);
  refresh();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function useSound(): boolean {
  useEffect(() => {
    // The first real gesture anywhere is enough.
    const unlock = () => {
      if (soundWanted()) void primeAudio().then(refresh);
    };
    // Some browsers already trust the site and need no gesture.
    if (navigator.userActivation?.hasBeenActive) unlock();
    window.addEventListener("pointerup", unlock);
    window.addEventListener("keydown", unlock);
    refresh();
    return () => {
      window.removeEventListener("pointerup", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);
  return useSyncExternalStore(subscribe, () => live, () => false);
}
