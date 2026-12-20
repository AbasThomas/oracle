export const ENGINE_VERSION = "1.0.0";

export type SimulationModel = "business_subscription" | "none";

export interface MonthlyPoint {
  month: number;
  subscribers: number;
  revenue: number;
  costs: number;
  profit: number;
  churned: number;
  added: number;
}

export interface SimulationOutput {
  measurable: boolean;
  model: SimulationModel;
  engineVersion: string;
  /** Why the inputs were not measurable, when measurable=false. */
  reason?: string;
  /** Which assumption defaults were applied (transparency for the UI). */
  appliedDefaults: string[];
  monthly?: MonthlyPoint[];
  totals?: {
    totalRevenue: number;
    totalCosts: number;
    totalProfit: number;
    finalSubscribers: number;
    breakEvenMonth: number | null;
  };
}
