"use client";

import { startTransition, useEffect, useRef, useState, type RefObject } from "react";
import { reportUnscaledSize, throttleOrb } from "./orb-measure";

/**
 * Scroll choreography for the landing page.
 *
 * The page is one sticky stage. Scenes are stacked, later ones on top, and each
 * floods over the one before it: scrolling drives how far. Orbs live above all
 * of them and fly between `data-slot="AGENT"` marks, so layout stays in CSS.
 * Move a slot and the choreography follows.
 *
 * Everything written per frame is a transform or an opacity on its own layer, so
 * the graphics card does the work and nothing is laid out or repainted while the
 * reader scrolls. Keep it that way: no clip-path, no inherited custom properties.
 */

export const CAST = ["STRATEGIST", "SKEPTIC", "RED_TEAM", "RESEARCHER", "ADVOCATE", "SIMULATOR"] as const;
export type CastId = (typeof CAST)[number];

export const SCENES = ["intro", ...CAST, "challenge", "decide", "explore", "begin"] as const;
export type SceneId = (typeof SCENES)[number];

const isCast = (id: SceneId): id is CastId => (CAST as readonly string[]).includes(id);

/** How each scene opens over the last one. */
export type Reveal = "iris" | "sides" | "doors" | "bands" | "curtain";
export const revealOf = (id: SceneId): Reveal =>
  id === "challenge" ? "sides" : id === "decide" ? "doors" : id === "explore" ? "bands" : id === "begin" ? "curtain" : "iris";

/** Stage heights each scene holds for, and that opening the next one takes. */
const HOLD: number[] = SCENES.map((id) =>
  id === "intro" ? 0.2 : isCast(id) ? 0.42 : id === "challenge" ? 1.6 : id === "decide" ? 0.8 : id === "explore" ? 0.9 : 0.3
);
const TRAVEL: number[] = SCENES.map((id) => (id === "intro" ? 0 : isCast(id) ? (id === CAST[0] ? 0.9 : 0.62) : id === "begin" ? 1.2 : 0.95));

export const SCENE_START: number[] = SCENES.map((_, i) =>
  SCENES.slice(0, i).reduce((sum, _s, j) => sum + HOLD[j] + TRAVEL[j + 1], 0)
);
export const STAGE_LENGTH = SCENE_START[SCENES.length - 1] + HOLD[SCENES.length - 1] + 1;

export const ORBS = ["ORACLE", ...CAST, "JUDGE"] as const;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Gentle at both ends and close to even between, so motion keeps pace with the hand. */
const ease = (t: number) => 0.5 - Math.cos(Math.PI * t) / 2;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Scroll distance (in stage heights) to scene position, plus progress within the hold. */
function locate(y: number): { scene: number; hold: number } {
  for (let i = SCENES.length - 1; i >= 0; i -= 1) {
    if (y >= SCENE_START[i] || i === 0) {
      const into = Math.max(0, y - SCENE_START[i]);
      if (into <= HOLD[i] || i === SCENES.length - 1) return { scene: i, hold: clamp(into / HOLD[i]) };
      return { scene: i + (into - HOLD[i]) / TRAVEL[i + 1], hold: 1 };
    }
  }
  return { scene: 0, hold: 0 };
}

interface Pose {
  x: number;
  y: number;
  size: number;
  alpha: number;
}

/** Where an element rests inside the stage, ignoring any transforms on it or its parents. */
function restingBox(el: HTMLElement, stage: HTMLElement) {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== stage) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  const w = el.offsetWidth;
  return { x: x + w / 2, y: y + el.offsetHeight / 2, w };
}

/** Diameter in CSS of the disc that a specialist floods the stage with. */
const DISC = 1000;

/** The still version is used for reduced motion and for very short screens. */
export function useStillLayout(): boolean {
  const [still, setStill] = useState(false);
  useEffect(() => {
    const queries = [window.matchMedia("(prefers-reduced-motion: reduce)"), window.matchMedia("(max-height: 519px)")];
    const update = () => setStill(queries.some((q) => q.matches));
    update();
    queries.forEach((q) => q.addEventListener("change", update));
    return () => queries.forEach((q) => q.removeEventListener("change", update));
  }, []);
  return still;
}

export type Greeting = "waiting" | "talking" | "leaving" | "done";

/** What the reader just did, for ORACLE to remark on. */
export type Habit = "rushing" | "returning";

export interface StageHandle {
  /** A small physical nudge, as if tapped. */
  poke: (id: string, force?: number) => void;
  /** Scrolls to a scene at a pace that suits the distance. */
  goTo: (id: SceneId, smooth?: boolean) => void;
}

export function useStage({
  enabled,
  trackRef,
  stageRef,
  emphasis,
  greeting,
  onHabit,
  split,
  loudness,
}: {
  enabled: boolean;
  trackRef: RefObject<HTMLDivElement | null>;
  stageRef: RefObject<HTMLDivElement | null>;
  /** Agent that should swell slightly: the speaking one. */
  emphasis: string | null;
  greeting: Greeting;
  onHabit: (habit: Habit) => void;
  /** Where the reader has dragged the debate line, in percent. */
  split: RefObject<number>;
  /** 0 to 1: how loudly the emphasised agent is talking right now. */
  loudness: (now: number) => number;
}) {
  const [scene, setScene] = useState(0);
  const [debateStep, setDebateStep] = useState(0);
  const live = useRef({ emphasis, greeting, onHabit, loudness });
  live.current = { emphasis, greeting, onHabit, loudness };
  const kicks = useRef(new Map<string, number>());
  const handle = useRef<StageHandle>({ poke: (id, force = 5) => void kicks.current.set(id, force), goTo: () => undefined });

  useEffect(() => {
    const track = trackRef.current;
    const stage = stageRef.current;
    if (!enabled || !track || !stage) return;

    const panels = SCENES.map((id) => stage.querySelector<HTMLElement>(`[data-scene="${id}"]`)!);
    const lineup = stage.querySelector<HTMLElement>("[data-lineup]");
    const strips = Array.from(stage.querySelectorAll<HTMLElement>("[data-strip]"));
    const debateBox = stage.querySelector<HTMLElement>("[data-debate]")!;

    // React can replace elements, so a cached one is only trusted while it is in the document.
    const cache = new Map<string, HTMLElement | null>();
    const find = (root: HTMLElement | null, key: string, selector: string) => {
      const cached = cache.get(key);
      if (cached?.isConnected) return cached;
      const found = root?.querySelector<HTMLElement>(selector) ?? null;
      cache.set(key, found);
      return found;
    };
    interface Part {
      el: HTMLElement;
      kind: string;
      at: number;
    }
    const parts = new Map<number, Part[]>();
    const partsOf = (i: number) => {
      let list = parts.get(i);
      if (!list) {
        list = Array.from(panels[i].querySelectorAll<HTMLElement>("[data-fx]")).map((el) => ({ el, kind: el.dataset.fx!, at: Number(el.dataset.at ?? 0) }));
        parts.set(i, list);
      }
      return list;
    };
    const watcher = new MutationObserver(() => parts.clear());
    panels.forEach((panel) => watcher.observe(panel, { childList: true, subtree: true }));

    // Skips writes that would change nothing, so a scene at rest costs nothing.
    const written = new WeakMap<HTMLElement, Record<string, string>>();
    const put = (el: HTMLElement, prop: "transform" | "opacity" | "visibility" | "transformOrigin" | "pointerEvents", value: string) => {
      let known = written.get(el);
      if (!known) written.set(el, (known = {}));
      if (known[prop] === value) return;
      known[prop] = value;
      el.style[prop] = value;
    };

    const orbs = ORBS.map((id) => {
      const el = stage.querySelector<HTMLElement>(`[data-orb="${id}"]`)!;
      reportUnscaledSize(el);
      return { id, el, draw: throttleOrb(el), dx: 0, dy: 0, swell: 1, speed: 0 };
    });

    const pointer = { x: 0, y: 0, on: false };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.on = true;
    };
    const onLeave = () => {
      pointer.on = false;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    // ── Scrolling ──
    let size = { w: stage.clientWidth, h: stage.clientHeight };
    let trackTop = 0;
    let stacked = false;
    let measured = "";
    const measure = () => {
      size = { w: stage.clientWidth, h: stage.clientHeight };
      trackTop = track.getBoundingClientRect().top + window.scrollY;
      stacked = getComputedStyle(stage).getPropertyValue("--stacked").trim() === "1";
      measured = "";
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(stage);

    const coarse = window.matchMedia("(pointer: coarse)").matches;
    let glide: { from: number; to: number; start: number; ms: number } | null = null;
    let touching = false;
    let heading = 0;
    let lastTop = window.scrollY;
    let lastMoved = 0;
    const glideTo = (top: number, ms: number) => {
      glide = { from: window.scrollY, to: top, start: performance.now(), ms };
    };
    const topOf = (at: number) => trackTop + at * size.h;
    handle.current.goTo = (id, smooth = true) => {
      // Land slightly inside the hold so the scene has fully arrived.
      const top = topOf(SCENE_START[SCENES.indexOf(id)] + 0.05);
      const far = Math.abs(top - window.scrollY) / size.h;
      if (smooth) glideTo(top, clamp(700 + far * 260, 900, 2600));
      else window.scrollTo({ top, behavior: "instant" });
    };
    const onScroll = () => {
      const top = window.scrollY;
      if (Math.abs(top - lastTop) > 0.5) heading = Math.sign(top - lastTop);
      lastTop = top;
      lastMoved = performance.now();
    };
    // The reader's own hand always wins.
    const grab = () => {
      glide = null;
      lastMoved = performance.now();
    };
    const onTouch = (e: TouchEvent) => {
      touching = e.touches.length > 0;
      lastMoved = performance.now();
      glide = null;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", grab, { passive: true });
    window.addEventListener("keydown", grab);
    window.addEventListener("touchstart", onTouch, { passive: true });
    window.addEventListener("touchend", onTouch, { passive: true });
    window.addEventListener("touchcancel", onTouch, { passive: true });

    let frame = 0;
    let last = performance.now();
    let y = (window.scrollY - trackTop) / size.h;
    let speed = 0;
    let line = split.current;
    let lastScene = -1;
    let lastStep = -1;
    let furthest = 0;
    let quietUntil = 0;
    /** 0 while ORACLE greets, 1 once it has taken its place on the page. */
    let arrived = live.current.greeting === "done" ? 1 : 0;
    const born = last;

    const slotFor = (id: string, i: number): HTMLElement | null =>
      find(panels[i], `${i}-${id}`, `[data-slot="${id}"]`) ??
      (id === "ORACLE"
        ? find(stage, "guide", "[data-guide-slot]")
        : isCast(SCENES[i])
          ? find(lineup, `line-${id}`, `[data-slot="${id}"]`)
          : null);

    const poseFor = (id: string, i: number): Pose => {
      const slot = slotFor(id, i);
      const el = slot ?? find(panels[i], `${i}-anchor`, "[data-anchor]");
      if (!el) return { x: size.w / 2, y: size.h / 2, size: 8, alpha: 0 };
      const box = restingBox(el, stage);
      return { x: box.x, y: box.y, size: slot ? box.w : 12, alpha: slot ? 1 : 0 };
    };
    let poses: { a: Pose; b: Pose }[] = [];

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;

      if (glide) {
        const k = clamp((now - glide.start) / glide.ms);
        window.scrollTo({ top: lerp(glide.from, glide.to, ease(k)), behavior: "instant" });
        if (k === 1) glide = null;
      }

      // A critically damped spring: it has weight, so uneven wheel clicks turn into one
      // continuous movement, and it never overshoots.
      const target = (window.scrollY - trackTop) / size.h;
      const stiff = coarse ? 15 : 10.5;
      const gap = y - target;
      const pull = (speed + stiff * gap) * dt;
      const fade = Math.exp(-stiff * dt);
      speed = (speed - stiff * pull) * fade;
      y = target + (gap + pull) * fade;
      if (Math.abs(target - y) < 0.0003 && Math.abs(speed) < 0.002) {
        y = target;
        speed = 0;
      }

      const { scene: s, hold } = locate(Math.max(0, y));
      const from = Math.floor(s);
      const to = Math.min(SCENES.length - 1, Math.ceil(s));
      const t = s - from;
      const { greeting: phase } = live.current;

      // Nobody should be left looking at a half-open scene: finish the move they started.
      if (phase === "done" && !glide && !touching && target > 0 && target < STAGE_LENGTH - 1 && now - lastMoved > 260) {
        const rest = locate(target).scene;
        const i = Math.floor(rest);
        const open = rest - i;
        if (open > 0.001) {
          const onward = heading >= 0 ? open > 0.2 : open > 0.8;
          // Going back undoes what they did, so be surer that they have stopped.
          if (onward || heading < 0 || now - lastMoved > 700) {
            const at = onward ? SCENE_START[i + 1] + 0.04 : SCENE_START[i] + HOLD[i] - 0.04;
            glideTo(topOf(at), 620 + 520 * (onward ? 1 - open : open));
          }
        }
      }

      const wanted = split.current;
      if (line !== wanted) {
        line += (wanted - line) * (1 - Math.exp(-dt * 18));
        if (Math.abs(wanted - line) < 0.03) line = wanted;
        debateBox.style.setProperty("--split", line.toFixed(2));
      }

      // Resting places only change between scenes, so nothing is measured mid-flight.
      const welcome = phase === "done" ? null : find(stage, "hello", "[data-hello-slot]");
      const key = `${from}-${to}`;
      if (from === to || key !== measured) {
        measured = key;
        poses = orbs.map(({ id }) => {
          const a = poseFor(id, from);
          return { a, b: to === from ? a : poseFor(id, to) };
        });
      }
      const hello = welcome ? restingBox(welcome, stage) : null;

      // ── Orbs ──
      const spots = orbs.map((orb, i) => {
        const { a, b } = poses[i];
        const lag = i * 0.02;
        const k = ease(clamp((t - lag) / 0.86));
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        // Travel on an arc, alternating sides, so they never move as a block.
        const bow = Math.sin(Math.PI * k) * 0.14 * (i % 2 ? 1 : -1);
        return {
          x: a.x + dx * k - dy * bow,
          y: a.y + dy * k + dx * bow,
          size: lerp(a.size, b.size, k),
          alpha: a.alpha === b.alpha ? a.alpha : a.alpha > b.alpha ? 1 - clamp(k * 5 - 4) : clamp(k * 6),
        };
      });
      if (phase === "leaving" || phase === "done") arrived = phase === "done" && !hello ? 1 : Math.min(1, arrived + dt / 1.15);
      if (hello && arrived < 1) {
        const k = ease(arrived);
        const o = spots[0];
        // Pops up a moment after the dark.
        const pop = clamp((now - born - 350) / 620);
        const spring = pop === 0 ? 0 : 1 - Math.exp(-6.5 * pop) * Math.cos(11 * pop);
        o.x = lerp(hello.x, o.x, k);
        o.y = lerp(hello.y, o.y, k) - Math.sin(Math.PI * k) * 60;
        o.size = lerp(hello.w * spring, o.size, k);
      }

      const stageTop = Math.min(0, STAGE_LENGTH * size.h - size.h - (window.scrollY - trackTop));
      orbs.forEach((orb, i) => {
        const spot = spots[i];
        let pullX = 0;
        let pullY = 0;
        if (pointer.on) {
          const px = pointer.x - spot.x;
          const py = pointer.y - stageTop - spot.y;
          const near = clamp(1 - Math.hypot(px, py) / (spot.size * 0.9 + 150));
          pullX = px * near * 0.24;
          pullY = py * near * 0.24;
        }
        const follow = 1 - Math.exp(-dt * 7);
        orb.dx += (pullX - orb.dx) * follow;
        orb.dy += (pullY - orb.dy) * follow;
        const kick = kicks.current.get(orb.id);
        if (kick) {
          orb.speed += kick;
          kicks.current.delete(orb.id);
        }
        // Whoever is talking swells with every word.
        const rest = live.current.emphasis === orb.id ? 1.04 + live.current.loudness(now) * 0.2 : 1;
        // Small steps keep the spring steady when a frame runs long.
        for (let left = dt; left > 0; left -= 0.016) {
          const h = Math.min(left, 0.016);
          orb.speed += ((rest - orb.swell) * 170 - orb.speed * 13) * h;
          orb.swell = clamp(orb.swell + orb.speed * h, 0.7, 1.4);
        }

        const base = Number(orb.el.dataset.size);
        const scale = (spot.size * orb.swell) / base;
        const hidden = spot.alpha < 0.01 || scale < 0.002;
        // Unseen orbs stop drawing, and small ones don't need every frame.
        orb.draw(hidden ? 0 : spot.size < 90 ? 3 : 1);
        put(orb.el, "visibility", hidden ? "hidden" : "visible");
        if (hidden) return;
        put(orb.el, "transform", `translate3d(${(spot.x + orb.dx - base / 2).toFixed(2)}px, ${(spot.y + orb.dy - base / 2).toFixed(2)}px, 0) scale(${scale.toFixed(4)})`);
        put(orb.el, "opacity", spot.alpha.toFixed(3));
      });

      // ── Scenes ──
      panels.forEach((panel, i) => {
        const shown = i === from || i === to;
        const reveal = revealOf(SCENES[i]);
        const entry = i <= from ? 1 : i === to ? t : 0;
        const visible = shown && !(reveal === "curtain" && entry < 0.5) && !(i === from && to !== from && revealOf(SCENES[to]) === "curtain" && t >= 0.5);
        put(panel, "visibility", visible ? "visible" : "hidden");
        put(panel, "pointerEvents", visible && Math.abs(s - i) < 0.5 ? "auto" : "none");
        if (!visible) return;
        const come = reveal === "curtain" ? clamp(entry * 2 - 1) : entry;
        const go = i === from ? ease(t) : 0;
        for (const { el, kind, at } of partsOf(i)) {
          if (kind === "disc") {
            // The arriving specialist drags its own colour open.
            const orb = spots[ORBS.indexOf(SCENES[i] as CastId)];
            const reach = Math.hypot(Math.max(orb.x, size.w - orb.x), Math.max(orb.y, size.h - orb.y));
            const r = lerp(orb.size * 0.5, reach + 8, ease(clamp(entry * 1.32)) ** 1.15);
            put(el, "transform", `translate3d(${(orb.x - DISC / 2).toFixed(1)}px, ${(orb.y - DISC / 2).toFixed(1)}px, 0) scale(${((r * 2) / DISC).toFixed(4)})`);
          } else if (kind === "doors") {
            put(el, "transformOrigin", stacked ? `50% ${line.toFixed(1)}%` : `${line.toFixed(1)}% 50%`);
            put(el, "transform", `scale${stacked ? "Y" : "X"}(${ease(clamp(entry * 1.3)).toFixed(4)})`);
          } else if (kind === "band") {
            put(el, "transform", `scaleX(${ease(clamp(entry * 1.5 - at * 0.25)).toFixed(4)})`);
          } else if (kind === "rise") {
            // Words climb out from behind their own line. `at` staggers them, 0 to 1.
            put(el, "transform", `translate3d(0, ${((1 - easeOut(clamp((come - 0.54 - at * 0.18) / 0.28))) * 118).toFixed(2)}%, 0)`);
          } else if (kind === "name") {
            put(el, "transform", `translate3d(0, ${((1 - easeOut(clamp((come - 0.6) / 0.38))) * 112).toFixed(2)}%, 0)`);
          } else if (kind === "lift") {
            const k = easeOut(clamp((come - 0.64 - at * 0.06) / 0.3));
            put(el, "opacity", k.toFixed(3));
            put(el, "transform", `translate3d(0, ${((1 - k) * 48).toFixed(2)}px, 0)`);
          } else if (kind === "drift") {
            // Leaves at its own speed; `at` is how far, in stage widths.
            put(el, "transform", `translate3d(${(go * at * size.w).toFixed(2)}px, 0, 0)`);
          } else if (kind === "side") {
            const off = (1 - easeOut(come)) * 101 * at + go * 26 * at;
            put(el, "transform", stacked ? `translate3d(0, ${off.toFixed(2)}%, 0)` : `translate3d(${off.toFixed(2)}%, 0, 0)`);
          } else if (kind === "handle") {
            put(el, "opacity", Math.min(clamp(come * 3 - 2), clamp(1 - go * 4)).toFixed(3));
          }
        }
      });

      const closing = to === SCENES.length - 1 && from !== to ? t : 0;
      strips.forEach((strip, i) => {
        const up = ease(clamp(closing * 2.9 - i * 0.09));
        const away = ease(clamp((closing - 0.5) * 2.9 - i * 0.09));
        put(strip, "transform", `translate3d(0, ${(100 - up * 100 - away * 101).toFixed(2)}%, 0)`);
        put(strip, "visibility", closing > 0 ? "visible" : "hidden");
      });

      const cast = (i: number) => (isCast(SCENES[i]) ? 1 : 0);
      if (lineup) {
        const o = lerp(cast(from), cast(to), ease(t));
        put(lineup, "opacity", o.toFixed(3));
        put(lineup, "visibility", o < 0.02 ? "hidden" : "visible");
      }

      const nearest = Math.round(s);
      if (nearest !== lastScene) {
        lastScene = nearest;
        // Low priority: React must never hold up a frame of the transition.
        startTransition(() => setScene(nearest));
      }
      const debate = SCENES.indexOf("challenge");
      const step = s < debate ? 0 : s > debate ? 2 : Math.min(2, Math.floor(hold * 3));
      if (step !== lastStep) {
        lastStep = step;
        startTransition(() => setDebateStep(step));
      }

      furthest = Math.max(furthest, y);
      if (now > quietUntil && phase === "done") {
        const habit: Habit | null = !glide && target - y > 2.2 ? "rushing" : furthest - y > 1.6 && target < y - 0.05 ? "returning" : null;
        if (habit) {
          quietUntil = now + 14000;
          furthest = y;
          live.current.onHabit(habit);
        }
      }
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", grab);
      window.removeEventListener("keydown", grab);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("touchend", onTouch);
      window.removeEventListener("touchcancel", onTouch);
      resized.disconnect();
      watcher.disconnect();
      [...panels, ...stage.querySelectorAll<HTMLElement>("[data-fx], [data-strip], [data-lineup]")].forEach((el) => {
        for (const prop of ["transform", "opacity", "visibility", "transform-origin", "pointer-events"]) el.style.removeProperty(prop);
      });
    };
  }, [enabled, trackRef, stageRef, split]);

  return { scene, debateStep, handle: handle.current };
}
