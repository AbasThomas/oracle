"use client";

import { useSyncExternalStore } from "react";

/**
 * Loudness of the voice playing right now. It changes every frame, so it lives
 * outside React state: only the orb that is speaking subscribes to it.
 */
const EMPTY = new Uint8Array(128);
let current: { level: number; freq: Uint8Array } = { level: 0, freq: EMPTY };
const SILENT = current;
const listeners = new Set<() => void>();

export function setVoiceLevel(level: number, freq?: Uint8Array) {
  current = level === 0 && !freq ? SILENT : { level, freq: freq ? new Uint8Array(freq) : EMPTY };
  listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const noop = () => () => undefined;

export function useVoiceLevel(active: boolean) {
  return useSyncExternalStore(
    active ? subscribe : noop,
    () => (active ? current : SILENT),
    () => SILENT,
  );
}
