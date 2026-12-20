import type { Transition } from "motion/react";

/** Unified ORACLE easing & duration tokens */
export const ORACLE_EASE = [0.22, 1, 0.36, 1] as const;

export const MOTION_DURATION = {
  micro: 0.14,
  small: 0.24,
  panel: 0.34,
  scene: 0.56,
  graphStage: 0.9,
  branch: 0.6,
} as const;

export const ORACLE_TRANSITION: Record<string, Transition> = {
  micro: { duration: MOTION_DURATION.micro, ease: ORACLE_EASE },
  small: { duration: MOTION_DURATION.small, ease: ORACLE_EASE },
  panel: { duration: MOTION_DURATION.panel, ease: ORACLE_EASE },
  scene: { duration: MOTION_DURATION.scene, ease: ORACLE_EASE },
  spring: { type: "spring", stiffness: 360, damping: 32, mass: 0.9 },
  springGentle: { type: "spring", stiffness: 220, damping: 28, mass: 1 },
};

/** Editorial line-reveal helper (no typewriter effect). */
export const lineReveal = (delay = 0) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.62, delay, ease: ORACLE_EASE },
});

export const fadeSlideUp = (delay = 0, y = 12) => ({
  initial: { opacity: 0, y },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.34, delay, ease: ORACLE_EASE },
});
