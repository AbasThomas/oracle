/**
 * The map of futures as data: who came from whom, where each one sits, what its
 * numbers mean and where they came from. Pure functions, no React.
 */

import { SIMULATION_VARIABLES, type SimulationVariable } from "@oracle/shared";
import type { Difference, Milestone, MonthPoint, Scenario, ScenarioStory, SimulationTotals } from "./oracle";

export const ROOT = "root";
/** The change being edited, before it has been simulated. */
export const DRAFT = "draft";

export type Lineage = "OPTIMISTIC" | "BASELINE" | "ADVERSE";
export const LINEAGE: Record<Lineage, { color: string; label: string; question: string }> = {
  OPTIMISTIC: { color: "#35BFA0", label: "Optimistic", question: "If things go well" },
  BASELINE: { color: "#FFFFFF", label: "Baseline", question: "If things go as expected" },
  ADVERSE: { color: "#F06464", label: "Adverse", question: "If things go wrong" },
};
const LINEAGE_ORDER: Lineage[] = ["OPTIMISTIC", "BASELINE", "ADVERSE"];

export interface Future {
  scenario: Scenario;
  id: string;
  parentId: string | null;
  children: string[];
  depth: number;
  /** Which of the three original futures it grew from. */
  lineage: Lineage;
  /** Who made it: one of the original three, ORACLE opening a future up, or the person. */
  origin: "original" | "oracle" | "person";
}

export type FutureTree = Map<string, Future>;

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export function buildTree(scenarios: Scenario[]): FutureTree {
  const ids = new Set(scenarios.map((s) => s.id));
  const parentOf = (s: Scenario) => (s.parentScenarioId && ids.has(s.parentScenarioId) ? s.parentScenarioId : null);
  const childrenOf = new Map<string | null, Scenario[]>();
  for (const s of scenarios) {
    const p = parentOf(s);
    childrenOf.set(p, [...(childrenOf.get(p) ?? []), s]);
  }
  const rank = (s: Scenario) => {
    const i = LINEAGE_ORDER.indexOf(s.scenarioType as Lineage);
    return i < 0 ? LINEAGE_ORDER.length : i;
  };
  childrenOf.set(null, [...(childrenOf.get(null) ?? [])].sort((a, b) => rank(a) - rank(b)));

  const tree: FutureTree = new Map();
  const visit = (s: Scenario, depth: number, inherited: Lineage | null) => {
    const own = LINEAGE_ORDER.includes(s.scenarioType as Lineage) ? (s.scenarioType as Lineage) : null;
    const lineage = inherited ?? own ?? "BASELINE";
    const kids = childrenOf.get(s.id) ?? [];
    const parentId = parentOf(s);
    tree.set(s.id, {
      scenario: s,
      id: s.id,
      parentId,
      children: kids.map((k) => k.id),
      depth,
      lineage,
      origin: !parentId ? "original" : record(s.assumptions).origin === "oracle" ? "oracle" : "person",
    });
    kids.forEach((k) => visit(k, depth + 1, lineage));
  };
  (childrenOf.get(null) ?? []).forEach((s) => visit(s, 1, null));
  return tree;
}

/** From the original future down to this one. */
export function pathTo(tree: FutureTree, id: string | null): Future[] {
  const path: Future[] = [];
  for (let at = id ? tree.get(id) : undefined; at; at = at.parentId ? tree.get(at.parentId) : undefined) path.unshift(at);
  return path;
}

export function descendants(tree: FutureTree, id: string): string[] {
  const kids = tree.get(id)?.children ?? [];
  return kids.flatMap((k) => [k, ...descendants(tree, k)]);
}

// ─── Layout ───────────────────────────────────────────────────────────────────

export const NODE_W = 232;
export const COLUMN = 324;
export const ROW = 148;

/** Left to right by generation; every parent sits level with the middle of its children. */
export function layout(tree: FutureTree, draftParent: string | null = null): Map<string, { x: number; y: number }> {
  const at = new Map<string, { x: number; y: number }>();
  let row = 0;
  const place = (id: string, depth: number): number => {
    // Claimed first, so the map reads from parent to child.
    at.set(id, { x: depth * COLUMN, y: 0 });
    const kids = [...(tree.get(id)?.children ?? []), ...(draftParent === id ? [DRAFT] : [])];
    const ys = kids.map((k) => place(k, depth + 1));
    const y = ys.length > 0 ? (ys[0] + ys[ys.length - 1]) / 2 : row++ * ROW;
    at.set(id, { x: depth * COLUMN, y });
    return y;
  };
  at.set(ROOT, { x: 0, y: 0 });
  const tops = [...tree.values()].filter((f) => !f.parentId).map((f) => place(f.id, 1));
  // Level with the middle one, so the expected future runs straight on.
  at.set(ROOT, { x: 0, y: tops.length > 0 ? tops[Math.floor((tops.length - 1) / 2)] : 0 });
  return at;
}

/** Where an arrow key goes from here. */
export function neighbour(tree: FutureTree, id: string, key: string): string | null {
  const tops = [...tree.values()].filter((f) => !f.parentId).map((f) => f.id);
  if (id === ROOT) return key === "ArrowRight" ? (tops[Math.floor((tops.length - 1) / 2)] ?? null) : null;
  const here = tree.get(id);
  if (!here) return null;
  if (key === "ArrowRight") return here.children[0] ?? null;
  if (key === "ArrowLeft") return here.parentId ?? ROOT;
  // Up and down move through everyone in the same generation.
  const row = [...tree.values()].filter((f) => f.depth === here.depth).map((f) => f.id);
  const next = row[row.indexOf(id) + (key === "ArrowDown" ? 1 : -1)];
  return next ?? null;
}

// ─── Numbers ──────────────────────────────────────────────────────────────────

export const variableSpec = (key: string): SimulationVariable | undefined => SIMULATION_VARIABLES.find((v) => v.key === key);

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const plainNumber = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

export const amount = (n: number) =>
  (Math.abs(n) < 10_000 ? plainNumber.format(Math.round(n)) : compact.format(n)).replace("-", "−");
export const profitWords = (n: number) => (n < 0 ? `Loss ${amount(-n)}` : `Profit ${amount(n)}`);
export const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${amount(Math.abs(n))}`;

export function showValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return "not set";
  if (typeof value !== "number") return String(value);
  const kind = variableSpec(key)?.kind;
  if (kind === "rate") return `${plainNumber.format(Number((value * 100).toFixed(2)))}%`;
  if (kind === "months") return months(value);
  return plainNumber.format(value);
}

export const months = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;

export const TOTAL_LABEL: Record<keyof SimulationTotals, string> = {
  totalProfit: "Profit",
  totalRevenue: "Revenue",
  totalCosts: "Costs",
  finalSubscribers: "Customers at the end",
  breakEvenMonth: "Breaks even",
};

/**
 * The engine reports the first month the total reaches zero, even if money is
 * lost again afterwards. `profit` decides whether that is worth calling break-even.
 */
export function showTotal(key: keyof SimulationTotals, value: number | null, profit?: number | null): string {
  if (key === "breakEvenMonth") {
    if (value === null || (typeof profit === "number" && profit < 0)) return "Not by the end";
    return value === 1 ? "From the start" : `Month ${value}`;
  }
  return value === null ? "Not calculated" : amount(value);
}

export function numbersOf(s: Scenario): [string, number][] {
  const v = record(s.variables);
  return SIMULATION_VARIABLES.flatMap((spec): [string, number][] =>
    typeof v[spec.key] === "number" ? [[spec.key, v[spec.key] as number]] : []
  );
}

export const horizonOf = (s: Scenario): number | null => {
  const run = monthlyOf(s);
  return run.length > 0 ? run.length : null;
};
export const monthlyOf = (s: Scenario): MonthPoint[] => s.simulationRuns?.[0]?.output?.monthly ?? [];
export const isCalculated = (s: Scenario) => s.outcomes?.measurable === true && !!s.outcomes.totals;

/** Assumptions in words, without repeating the figures the engine works from. */
export function wordsOf(s: Scenario): [string, string | boolean | number][] {
  const all = record(s.assumptions);
  const flat = "inherited" in all ? { ...record(all.inherited), ...record(all.changed) } : all;
  const inputs = record(s.variables);
  // The engine's inputs are the truth. An inherited note of an old figure would contradict them.
  const hasInputs = Object.keys(inputs).length > 0;
  return Object.entries(flat).filter(
    (e): e is [string, string | boolean | number] =>
      ["string", "boolean", "number"].includes(typeof e[1]) &&
      !(e[0] in inputs) &&
      !(typeof e[1] === "number" && hasInputs)
  );
}

/** Assumptions in words that this branch changed, with what they were. */
export function wordsChanged(s: Scenario): { label: string; from: string | null; to: string }[] {
  const all = record(s.assumptions);
  const inherited = record(all.inherited);
  const inputs = record(s.variables);
  const say = (v: unknown) => (typeof v === "boolean" ? (v ? "yes" : "no") : String(v));
  return Object.entries(record(all.changed))
    .filter(([k, v]) => ["string", "boolean"].includes(typeof v) && !(k in inputs))
    .map(([k, v]) => ({ label: readable(k), from: k in inherited ? say(inherited[k]) : null, to: say(v) }));
}

/** "churnRate" and "demand_level" as a person would write them. */
export function readable(key: string): string {
  const words = key.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
  const lower = /[A-Z][a-z]+ [a-z]/.test(key) || key.includes(" ") ? words : words.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export type Provenance = "You set this" | "ORACLE's estimate";

/** The nearest ancestor that set a number decides whose number it is. */
export function provenance(tree: FutureTree, id: string, key: string): Provenance {
  for (let at = tree.get(id); at; at = at.parentId ? tree.get(at.parentId) : undefined) {
    if (key in record(record(at.scenario.assumptions).variablesChanged))
      return at.origin === "person" ? "You set this" : "ORACLE's estimate";
  }
  return "ORACLE's estimate";
}

// ─── Time ─────────────────────────────────────────────────────────────────────

export interface Moment {
  /** Null when this future has no monthly calculation: its order is all there is. */
  month: number | null;
  when: string;
  title: string;
  detail?: string;
  turningPoint: boolean;
  dependsOn: string[];
  /** From the engine, not written by a model. */
  calculated: boolean;
}

/** Profit so far, after paying back the upfront investment. */
export function runningTotal(s: Scenario): number[] {
  const upfront = Number(record(s.variables).upfrontInvestment) || 0;
  let sum = -upfront;
  return monthlyOf(s).map((m) => (sum += m.profit));
}

/** What the engine itself shows happening, then what the story adds. */
export function momentsOf(s: Scenario, story: ScenarioStory | undefined): Moment[] {
  const monthly = monthlyOf(s);
  const out: Moment[] = [];
  const calc = (month: number, title: string, detail: string) =>
    out.push({ month, when: `Month ${month}`, title, detail, turningPoint: true, dependsOn: [], calculated: true });

  const turn = monthly.findIndex((m, i) => i > 0 && m.profit >= 0 !== monthly[i - 1].profit >= 0);
  if (turn > 0) {
    const up = monthly[turn].profit >= 0;
    calc(
      monthly[turn].month,
      up ? "Months start making money" : "Months start losing money",
      up ? "From here, each month brings in more than it costs." : "From here, each month costs more than it brings in."
    );
  }
  const even = s.outcomes?.totals?.breakEvenMonth;
  if (even && even > 1) calc(even, "Breaks even", "Everything spent so far has been earned back.");

  for (const m of (story?.milestones ?? []) as Milestone[]) {
    if (monthly.length > 0 && !m.month) continue;
    out.push({
      month: monthly.length > 0 ? m.month! : null,
      when: monthly.length > 0 ? `Month ${m.month}` : (m.when ?? "Later"),
      title: m.title,
      detail: m.detail,
      turningPoint: m.turningPoint,
      dependsOn: m.dependsOn,
      calculated: false,
    });
  }
  return monthly.length > 0 ? out.sort((a, b) => a.month! - b.month!) : out;
}

/** The latest thing to have happened by this month. */
export function momentAt(moments: Moment[], month: number): Moment | null {
  return moments.filter((m) => m.month !== null && m.month <= month).at(-1) ?? null;
}

// ─── Changes ──────────────────────────────────────────────────────────────────

export function describeChange(c: Difference["changes"][number]): string {
  return c.keys
    .map((k) => `${variableSpec(k)?.label ?? readable(k)} ${showValue(k, c.from[k])} → ${showValue(k, c.to[k])}`)
    .join(", ");
}

/** A name for a branch nobody has named, from what was changed. */
export function nameFor(numbers: Record<string, number>, words: Record<string, unknown>, note: string): string {
  const [key, value] = Object.entries(numbers)[0] ?? [];
  if (key) {
    const more = Object.keys(numbers).length - 1;
    return `${variableSpec(key)?.label ?? readable(key)} ${showValue(key, value)}${more > 0 ? ` and ${more} more` : ""}`;
  }
  const word = Object.entries(words)[0];
  if (word) return `${readable(word[0])}: ${typeof word[1] === "boolean" ? (word[1] ? "yes" : "no") : String(word[1])}`.slice(0, 120);
  return note.split(/[.!?\n]/)[0].slice(0, 120) || "An alternative";
}

/** Slider travel around the starting value. Exact entry can go to the engine's own limits. */
export function sliderRange(spec: SimulationVariable, original: number): { min: number; max: number; step: number } {
  if (spec.kind === "months") return { min: 1, max: spec.max, step: 1 };
  if (spec.kind === "rate") return { min: 0, max: Math.min(1, Math.max(0.2, Math.ceil(original * 30) / 10)), step: 0.005 };
  const top = original > 0 ? original * 3 : spec.kind === "count" ? 1000 : 1_000_000;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(top)) - 2);
  return { min: 0, max: Math.ceil(top / step) * step, step };
}

const LEVELS = [
  ["low", "moderate", "high"],
  ["low", "medium", "high"],
  ["weak", "moderate", "strong"],
  ["slow", "steady", "fast"],
];
/** A word on a known scale can be picked from the scale. */
export const levelsFor = (value: unknown) =>
  typeof value === "string" ? (LEVELS.find((l) => l.includes(value.toLowerCase())) ?? null) : null;

/** Works where crypto.randomUUID doesn't, such as a phone on the local network. */
export function requestId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
