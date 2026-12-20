import type { MonthlyPoint, SimulationOutput } from "./types";
import { ENGINE_VERSION } from "./types";

/**
 * Deterministic subscription-business simulation.
 *
 * Model (documented, reproducible):
 *   revenue_m   = subscribers_m * monthlyPrice
 *   churned_m   = subscribers_m * monthlyChurnRate
 *   organic_m   = subscribers_m * monthlyGrowthRate
 *   paid_m      = monthlyMarketingSpend / customerAcquisitionCost   (only if both provided)
 *   subscribers_{m+1} = subscribers_m - churned_m + organic_m + paid_m
 *   costs_m     = operatingCosts + paid_m * customerAcquisitionCost
 *   profit_m    = revenue_m - costs_m
 *
 * All inputs are validated; missing optional inputs are simply not modeled
 * and are reported via appliedDefaults. Nothing is invented silently.
 */

export interface BusinessVariables {
  initialSubscribers: number;
  monthlyPrice: number;
  monthlyChurnRate: number;
  monthlyGrowthRate?: number;
  operatingCosts: number;
  upfrontInvestment?: number;
  months?: number;
  monthlyMarketingSpend?: number;
  customerAcquisitionCost?: number;
}

const DEFAULT_MONTHS = 12;
const MAX_MONTHS = 60;

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

export function runBusinessSimulation(
  raw: Record<string, unknown>
): SimulationOutput {
  const appliedDefaults: string[] = [];

  const initialSubscribers = num(raw.initialSubscribers);
  const monthlyPrice = num(raw.monthlyPrice);
  const monthlyChurnRate = num(raw.monthlyChurnRate);
  const operatingCosts = num(raw.operatingCosts);

  const missing = [
    ["initialSubscribers", initialSubscribers],
    ["monthlyPrice", monthlyPrice],
    ["monthlyChurnRate", monthlyChurnRate],
    ["operatingCosts", operatingCosts],
  ]
    .filter(([, v]) => v === undefined)
    .map(([k]) => k);

  if (missing.length > 0) {
    return {
      measurable: false,
      model: "none",
      engineVersion: ENGINE_VERSION,
      reason: `Missing required measurable variables: ${missing.join(", ")}`,
      appliedDefaults,
    };
  }

  const v: BusinessVariables = {
    initialSubscribers: initialSubscribers!,
    monthlyPrice: monthlyPrice!,
    monthlyChurnRate: monthlyChurnRate!,
    operatingCosts: operatingCosts!,
    monthlyGrowthRate: num(raw.monthlyGrowthRate),
    upfrontInvestment: num(raw.upfrontInvestment),
    months: num(raw.months),
    monthlyMarketingSpend: num(raw.monthlyMarketingSpend),
    customerAcquisitionCost: num(raw.customerAcquisitionCost),
  };

  // Range validation — reject rather than silently clamp.
  const errors: string[] = [];
  if (v.initialSubscribers! < 0) errors.push("initialSubscribers must be >= 0");
  if (v.monthlyPrice! <= 0) errors.push("monthlyPrice must be > 0");
  if (v.monthlyChurnRate! < 0 || v.monthlyChurnRate! > 1) errors.push("monthlyChurnRate must be in [0,1]");
  if (v.operatingCosts! < 0) errors.push("operatingCosts must be >= 0");
  if (v.monthlyGrowthRate !== undefined && (v.monthlyGrowthRate < 0 || v.monthlyGrowthRate > 1))
    errors.push("monthlyGrowthRate must be in [0,1]");
  if (v.months !== undefined && (v.months < 1 || v.months > MAX_MONTHS))
    errors.push(`months must be in [1,${MAX_MONTHS}]`);
  if (v.upfrontInvestment !== undefined && v.upfrontInvestment < 0)
    errors.push("upfrontInvestment must be >= 0");
  if ((v.monthlyMarketingSpend === undefined) !== (v.customerAcquisitionCost === undefined))
    errors.push("monthlyMarketingSpend and customerAcquisitionCost must be provided together");
  if (v.customerAcquisitionCost !== undefined && v.customerAcquisitionCost <= 0)
    errors.push("customerAcquisitionCost must be > 0");

  if (errors.length > 0) {
    return {
      measurable: false,
      model: "none",
      engineVersion: ENGINE_VERSION,
      reason: `Invalid variables: ${errors.join("; ")}`,
      appliedDefaults,
    };
  }

  const months = Math.round(v.months ?? DEFAULT_MONTHS);
  if (v.months === undefined) appliedDefaults.push(`months defaulted to ${DEFAULT_MONTHS}`);
  const growthRate = v.monthlyGrowthRate ?? 0;
  if (v.monthlyGrowthRate === undefined) appliedDefaults.push("monthlyGrowthRate defaulted to 0 (no organic growth modeled)");

  const monthly: MonthlyPoint[] = [];
  let subscribers = v.initialSubscribers!;
  let cumulativeProfit = 0;
  let breakEvenMonth: number | null = null;
  const investment = v.upfrontInvestment ?? 0;

  for (let m = 1; m <= months; m++) {
    const revenue = subscribers * v.monthlyPrice!;
    const churned = subscribers * v.monthlyChurnRate!;
    const organic = subscribers * growthRate;
    const paid =
      v.monthlyMarketingSpend !== undefined && v.customerAcquisitionCost
        ? v.monthlyMarketingSpend / v.customerAcquisitionCost
        : 0;
    const acquisitionSpend = paid * (v.customerAcquisitionCost ?? 0);
    const added = organic + paid;
    const costs = v.operatingCosts! + acquisitionSpend;
    const profit = revenue - costs;

    monthly.push({
      month: m,
      subscribers: round2(subscribers),
      revenue: round2(revenue),
      costs: round2(costs),
      profit: round2(profit),
      churned: round2(churned),
      added: round2(added),
    });

    cumulativeProfit += profit;
    if (breakEvenMonth === null && cumulativeProfit >= investment) {
      breakEvenMonth = m;
    }

    subscribers = Math.max(0, subscribers - churned + added);
  }

  const totalRevenue = monthly.reduce((s, p) => s + p.revenue, 0);
  const totalCosts = monthly.reduce((s, p) => s + p.costs, 0) + investment;

  return {
    measurable: true,
    model: "business_subscription",
    engineVersion: ENGINE_VERSION,
    appliedDefaults,
    monthly,
    totals: {
      totalRevenue: round2(totalRevenue),
      totalCosts: round2(totalCosts),
      totalProfit: round2(totalRevenue - totalCosts),
      finalSubscribers: round2(subscribers),
      breakEvenMonth,
    },
  };
}

/**
 * Entry point used by the API. Routes variables to the appropriate
 * deterministic model; returns measurable=false when nothing applies.
 */
export function runSimulation(
  variables: Record<string, unknown>
): SimulationOutput {
  const hasBusinessInputs =
    num(variables.initialSubscribers) !== undefined ||
    num(variables.monthlyPrice) !== undefined ||
    num(variables.monthlyChurnRate) !== undefined;

  if (hasBusinessInputs) {
    return runBusinessSimulation(variables);
  }

  return {
    measurable: false,
    model: "none",
    engineVersion: ENGINE_VERSION,
    reason: "No measurable variables recognized; qualitative scenario only.",
    appliedDefaults: [],
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
