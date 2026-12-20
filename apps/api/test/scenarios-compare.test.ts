import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ScenariosService } from "../src/scenarios/scenarios.service";

function makeService(scenarios: unknown[]) {
  const prisma = {
    analysis: { findFirst: async () => ({ id: "ana_1", userId: "user_1" }) },
    scenario: { findMany: async () => scenarios },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new ScenariosService(prisma as any);
}

describe("ScenariosService.compare", () => {
  it("maps measurable scenario totals into comparison metrics", async () => {
    const svc = makeService([
      {
        id: "s1",
        name: "Baseline",
        scenarioType: "BASELINE",
        parentScenarioId: null,
        variables: { monthlyPrice: 2000 },
        assumptions: {},
        risks: ["r1"],
        recommendations: ["rec1"],
        createdAt: new Date(),
        outcomes: {
          measurable: true,
          model: "business_subscription",
          engineVersion: "1.0.0",
          totals: {
            totalRevenue: 1000,
            totalCosts: 400,
            totalProfit: 600,
            finalSubscribers: 50,
            breakEvenMonth: 3,
          },
        },
        simulationRuns: [
          {
            engineVersion: "1.0.0",
            output: { monthly: [{ month: 1, profit: 10 }, { month: 2, profit: 20 }] },
          },
        ],
      },
    ]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = await (svc as any).compare("user_1", "ana_1", ["s1"]);
    assert.equal(rows.length, 1);
    const r = rows[0];
    assert.equal(r.measurable, true);
    assert.equal(r.metrics.totalProfit, 600);
    assert.equal(r.metrics.breakEvenMonth, 3);
    assert.deepEqual(r.monthlyProfit, [10, 20]);
    assert.equal(r.riskCount, 1);
  });

  it("returns null metrics for qualitative scenarios", async () => {
    const svc = makeService([
      {
        id: "s2",
        name: "Qualitative",
        scenarioType: "CUSTOM",
        parentScenarioId: null,
        variables: {},
        assumptions: {},
        risks: [],
        recommendations: [],
        createdAt: new Date(),
        outcomes: { measurable: false, reason: "no measurable variables" },
        simulationRuns: [],
      },
    ]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = await (svc as any).compare("user_1", "ana_1", ["s2"]);
    assert.equal(rows[0].measurable, false);
    assert.equal(rows[0].metrics, null);
    assert.equal(rows[0].monthlyProfit, null);
  });
});
