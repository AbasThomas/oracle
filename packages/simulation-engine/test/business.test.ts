import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runBusinessSimulation, runSimulation } from "../src/business";
import { ENGINE_VERSION } from "../src/types";

const base = {
  initialSubscribers: 100,
  monthlyPrice: 1000,
  monthlyChurnRate: 0.05,
  monthlyGrowthRate: 0.1,
  operatingCosts: 50_000,
  months: 12,
};

describe("runBusinessSimulation", () => {
  it("is deterministic for identical inputs", () => {
    assert.deepEqual(runBusinessSimulation(base), runBusinessSimulation(base));
  });

  it("computes revenue, churn, growth and profit per month", () => {
    const out = runBusinessSimulation(base);
    assert.equal(out.measurable, true);
    const m1 = out.monthly![0];
    assert.equal(m1.revenue, 100_000);
    assert.equal(m1.churned, 5);
    assert.equal(m1.added, 10);
    assert.equal(m1.costs, 50_000);
    assert.equal(m1.profit, 50_000);
    assert.equal(out.monthly![1].revenue, 105_000);
  });

  it("reports totals and break-even month", () => {
    const out = runBusinessSimulation({ ...base, upfrontInvestment: 0 });
    assert.ok(out.totals!.totalRevenue > 0);
    assert.equal(out.totals!.breakEvenMonth, 1);
  });

  it("accounts for upfront investment in break-even", () => {
    const out = runBusinessSimulation({ ...base, upfrontInvestment: 1_000_000 });
    const cum = out.monthly!.reduce((s, m) => s + m.profit, 0);
    assert.ok(cum < 1_000_000);
    assert.equal(out.totals!.breakEvenMonth, null);
  });

  it("rejects missing required variables", () => {
    const out = runBusinessSimulation({ monthlyPrice: 1000 });
    assert.equal(out.measurable, false);
    assert.ok(out.reason!.includes("initialSubscribers"));
  });

  it("rejects out-of-range churn", () => {
    const out = runBusinessSimulation({ ...base, monthlyChurnRate: 1.5 });
    assert.equal(out.measurable, false);
    assert.ok(out.reason!.includes("monthlyChurnRate"));
  });

  it("labels applied defaults", () => {
    const out = runBusinessSimulation({
      initialSubscribers: 10,
      monthlyPrice: 500,
      monthlyChurnRate: 0.1,
      operatingCosts: 1000,
    });
    assert.ok(out.appliedDefaults.join(" ").includes("months"));
    assert.ok(out.appliedDefaults.join(" ").includes("monthlyGrowthRate"));
  });

  it("models paid acquisition only when both inputs present", () => {
    const withPaid = runBusinessSimulation({
      ...base,
      monthlyGrowthRate: 0,
      monthlyMarketingSpend: 10_000,
      customerAcquisitionCost: 100,
    });
    const m1 = withPaid.monthly![0];
    assert.equal(m1.added, 100);
    assert.equal(m1.costs, 60_000);
  });
});

describe("runSimulation", () => {
  it("routes business inputs to the business model", () => {
    const out = runSimulation(base);
    assert.equal(out.model, "business_subscription");
    assert.equal(out.engineVersion, ENGINE_VERSION);
  });

  it("returns measurable=false for qualitative-only variables", () => {
    const out = runSimulation({ brandAwareness: "high", teamMorale: 8 });
    assert.equal(out.measurable, false);
    assert.equal(out.model, "none");
  });
});
