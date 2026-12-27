import { runSimulation } from "./business";

/**
 * Explains results by running the same engine again with one input changed at a
 * time. Nothing here estimates: every figure is a difference between two runs.
 */

type Variables = Record<string, unknown>;

/** These two only mean something together, so they are tested together. */
const PAIR = ["monthlyMarketingSpend", "customerAcquisitionCost"];

export interface VariableChange {
  keys: string[];
  from: Record<string, unknown>;
  to: Record<string, unknown>;
  /** Change in total profit if this were the only change. Null if it can't run alone. */
  effect: number | null;
}

export interface OutcomeChange {
  key: "totalProfit" | "totalRevenue" | "totalCosts" | "finalSubscribers" | "breakEvenMonth";
  from: number | null;
  to: number | null;
}

export interface Difference {
  changes: VariableChange[];
  outcomes: OutcomeChange[];
  /** What the changes add up to beyond their separate effects. */
  together: number | null;
}

export interface Influence {
  key: string;
  /** Change in total profit when this input is 10% higher. */
  effect: number;
}

const value = (v: unknown) => (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : v);
const pick = (from: Variables, keys: string[]) => Object.fromEntries(keys.map((k) => [k, from[k] ?? null]));

function groupsChanged(from: Variables, to: Variables): string[][] {
  const changed = [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((k) => value(from[k]) !== value(to[k]));
  const pair = changed.filter((k) => PAIR.includes(k));
  return [...changed.filter((k) => !PAIR.includes(k)).map((k) => [k]), ...(pair.length > 0 ? [pair] : [])];
}

export function explainDifference(from: Variables, to: Variables): Difference {
  const before = runSimulation(from).totals;
  const after = runSimulation(to).totals;
  const changes = groupsChanged(from, to).map((keys): VariableChange => {
    const alone = { ...from };
    for (const k of keys) {
      if (to[k] === undefined) delete alone[k];
      else alone[k] = to[k];
    }
    const result = before ? runSimulation(alone).totals : undefined;
    return {
      keys,
      from: pick(from, keys),
      to: pick(to, keys),
      effect: before && result ? round2(result.totalProfit - before.totalProfit) : null,
    };
  });
  const order: OutcomeChange["key"][] = ["totalProfit", "totalRevenue", "totalCosts", "finalSubscribers", "breakEvenMonth"];
  const known = changes.every((c) => c.effect !== null);
  return {
    changes: changes.sort((a, b) => Math.abs(b.effect ?? 0) - Math.abs(a.effect ?? 0)),
    outcomes: before && after ? order.map((key) => ({ key, from: before[key], to: after[key] })) : [],
    together:
      before && after && known && changes.length > 1
        ? round2(after.totalProfit - before.totalProfit - changes.reduce((n, c) => n + c.effect!, 0))
        : null,
  };
}

/** Which inputs move the result most, strongest first. */
export function influence(variables: Variables): Influence[] {
  const base = runSimulation(variables).totals;
  if (!base) return [];
  return Object.entries(variables)
    .filter(([k, v]) => k !== "months" && typeof value(v) === "number" && value(v) !== 0)
    .flatMap(([key, v]) => {
      const result = runSimulation({ ...variables, [key]: (value(v) as number) * 1.1 }).totals;
      return result ? [{ key, effect: round2(result.totalProfit - base.totalProfit) }] : [];
    })
    .filter((i) => i.effect !== 0)
    .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
