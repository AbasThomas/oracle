import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CreateBranchSchema } from "@oracle/contracts";
import { ScenariosService, usableVariables } from "../src/scenarios/scenarios.service";

const variables = { initialSubscribers: 200, monthlyPrice: 2000, monthlyChurnRate: 0.05, monthlyGrowthRate: 0.08, operatingCosts: 400000, months: 12 };
const REQUEST = "3f0f4b52-6f4e-4f0c-9a51-0b8a7f1f2d11";

function setup(owner = "user_1") {
  const rows = new Map<string, any>();
  rows.set("base", {
    id: "base", analysisId: "ana", parentScenarioId: null, name: "Baseline", scenarioType: "BASELINE", description: "", risks: ["r"], recommendations: [],
    assumptions: { demand: "moderate" }, variables, outcomes: {},
  });
  const prisma = {
    scenario: {
      findUnique: async ({ where }: any) => {
        const row = rows.get(where.id);
        return row
          ? { ...row, analysis: { userId: owner }, parentScenario: rows.get(row.parentScenarioId) ?? null, simulationRuns: [], childScenarios: [...rows.values()].filter((r) => r.parentScenarioId === row.id) }
          : null;
      },
      create: async ({ data }: any) => {
        const id = data.id ?? `gen_${rows.size}`;
        await new Promise((r) => setTimeout(r, 5));
        if (rows.has(id)) throw Object.assign(new Error("duplicate"), { code: "P2002" });
        rows.set(id, { ...data, id });
        return rows.get(id);
      },
      update: async ({ where, data }: any) => Object.assign(rows.get(where.id), data),
    },
    analysis: { findUnique: async () => ({ decision: { title: "Launch?", objective: "Decide", timeHorizon: null } }) },
    verdict: { findUnique: async () => null },
    finding: { findMany: async () => [] },
  };
  process.env.AI_PROVIDER = "mock";
  return { rows, svc: new ScenariosService(prisma as any) };
}
const branch = (over: object) => CreateBranchSchema.parse({ name: "Try", changedAssumptions: {}, requestId: REQUEST, ...over });

describe("scenario branches", () => {
  it("calculates a new branch and leaves its parent alone", async () => {
    const { svc, rows } = setup();
    const before = JSON.stringify(rows.get("base"));
    const made: any = await svc.createBranch("user_1", "base", branch({ variables: { monthlyChurnRate: 0.1 } }));
    assert.equal(made.parentScenarioId, "base");
    assert.equal(made.assumptions.inherited.demand, "moderate");
    assert.deepEqual(made.assumptions.variablesChanged, { monthlyChurnRate: 0.1 });
    assert.equal(made.simulationRuns.create.input.monthlyChurnRate, 0.1);
    assert.equal(JSON.stringify(rows.get("base")), before);
    const detail: any = await svc.detail("user_1", made.id);
    assert.deepEqual(detail.difference.changes[0].keys, ["monthlyChurnRate"]);
    assert.ok(detail.difference.changes[0].effect < 0);
  });
  it("makes one branch however many times the same request arrives", async () => {
    const { svc, rows } = setup();
    const send = () => svc.createBranch("user_1", "base", branch({ variables: { monthlyChurnRate: 0.1 } }));
    const [a, b] = await Promise.all([send(), send()]);
    assert.equal(a.id, b.id);
    assert.equal((await send()).id, a.id);
    assert.equal(rows.size, 2);
  });
  it("refuses numbers the engine can't use, and says which", async () => {
    const { svc, rows } = setup();
    await assert.rejects(svc.createBranch("user_1", "base", branch({ variables: { monthlyChurnRate: 4, luck: 1 } })), (e: any) => {
      assert.deepEqual(Object.keys(e.getResponse().errors).sort(), ["luck", "monthlyChurnRate"]);
      return true;
    });
    assert.equal(rows.size, 1);
  });
  it("is closed to anyone else", async () => {
    const { svc } = setup("someone_else");
    await assert.rejects(svc.createBranch("user_1", "base", branch({})), /not found/i);
    await assert.rejects(svc.grow("user_1", "base"), /not found/i);
    await assert.rejects(svc.perspectives("user_1", "base"), /not found/i);
  });
  it("opens a future into calculated sub-branches once", async () => {
    const { svc, rows } = setup();
    const [a, b]: any[] = await Promise.all([svc.grow("user_1", "base"), svc.grow("user_1", "base")]);
    assert.equal(a.length, 2);
    assert.equal(a[0].id, b[0].id);
    assert.equal(((await svc.grow("user_1", "base")) as any[]).length, 2);
    assert.equal(rows.size, 3);
    assert.ok(a.every((s: any) => s.outcomes.measurable && s.assumptions.origin === "oracle"));
  });
  it("writes a scenario's story once and reads it back", async () => {
    const { svc, rows } = setup();
    const told = await svc.perspectives("user_1", "base");
    assert.ok(told.story!.milestones.length > 0);
    rows.get("base").outcomes.story.narrative = "kept";
    assert.equal((await svc.perspectives("user_1", "base")).story!.narrative, "kept");
  });
  it("drops proposed inputs that don't exist, don't fit or don't change anything", () => {
    assert.deepEqual(usableVariables({ monthlyChurnRate: "0.1", monthlyPrice: 2000, operatingCosts: -1, magic: 3 }, variables), { monthlyChurnRate: 0.1 });
  });
});
