import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runSimulation } from "../src/business";
import { explainDifference, influence } from "../src/explain";

const base = { initialSubscribers: 200, monthlyPrice: 2000, monthlyChurnRate: 0.05, monthlyGrowthRate: 0.08, operatingCosts: 400000, months: 12 };
const profit = (v: Record<string, unknown>) => runSimulation(v).totals!.totalProfit;

describe("explainDifference", () => {
  it("gives each change its own effect, and the rest to their combination", () => {
    const to = { ...base, monthlyChurnRate: 0.1, monthlyPrice: 2500 };
    const d = explainDifference(base, to);
    assert.equal(d.changes.length, 2);
    const sum = d.changes.reduce((n, c) => n + c.effect!, 0) + d.together!;
    assert.ok(Math.abs(sum - (profit(to) - profit(base))) < 0.05);
  });
  it("tests marketing spend and acquisition cost together", () => {
    const d = explainDifference(base, { ...base, monthlyMarketingSpend: 50000, customerAcquisitionCost: 5000 });
    assert.deepEqual(d.changes.map((c) => c.keys.length), [2]);
    assert.notEqual(d.changes[0].effect, null);
  });
  it("claims nothing when there is nothing to calculate", () => {
    const d = explainDifference({}, { mood: "calm" });
    assert.deepEqual(d.outcomes, []);
    assert.equal(d.changes[0].effect, null);
  });
});

describe("influence", () => {
  it("ranks inputs by how far they move the result", () => {
    const ranked = influence(base);
    assert.ok(ranked.length >= 4);
    assert.ok(ranked.every((r, i) => i === 0 || Math.abs(ranked[i - 1].effect) >= Math.abs(r.effect)));
    assert.deepEqual(influence({}), []);
  });
});
