import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Scenario, ScenarioStory } from "../src/lib/oracle";
import { DRAFT, ROOT, buildTree, descendants, layout, momentAt, momentsOf, neighbour, pathTo, provenance, requestId, showTotal, showValue, wordsOf } from "../src/lib/futures";

const s = (id: string, scenarioType: Scenario["scenarioType"], parent: string | null = null, more: Partial<Scenario> = {}): Scenario => ({
  id, analysisId: "a", parentScenarioId: parent, name: id, scenarioType, description: "", assumptions: {}, variables: {}, outcomes: {}, risks: [], recommendations: [], createdAt: "", ...more,
});
const scenarios = [
  s("bad", "ADVERSE"), s("mid", "BASELINE"), s("good", "OPTIMISTIC"),
  s("mine", "CUSTOM", "good", { assumptions: { inherited: { mood: "calm" }, changed: { mood: "tense" }, variablesChanged: { monthlyPrice: 3 }, origin: "person" }, variables: { monthlyPrice: 3 } }),
  s("deeper", "CUSTOM", "mine"),
];
const tree = buildTree(scenarios);

describe("future tree", () => {
  it("keeps the colour of the future a branch grew from", () => {
    assert.equal(tree.get("deeper")!.lineage, "OPTIMISTIC");
    assert.deepEqual(pathTo(tree, "deeper").map((f) => f.id), ["good", "mine", "deeper"]);
    assert.deepEqual(descendants(tree, "good"), ["mine", "deeper"]);
  });
  it("never puts two futures in the same place, and adds a draft without moving others off course", () => {
    const at = layout(tree, "mid");
    const spots = [...at.values()].map((p) => `${p.x},${p.y}`);
    assert.equal(new Set(spots).size, spots.length);
    assert.ok(at.get(DRAFT)!.x > at.get("mid")!.x);
    assert.equal(at.get(ROOT)!.y, at.get("mid")!.y);
  });
  it("copes with two hundred branches", () => {
    const many = [...scenarios, ...Array.from({ length: 200 }, (_, i) => s(`n${i}`, "CUSTOM", i < 10 ? "mid" : `n${Math.floor(i / 4)}`))];
    const start = performance.now();
    assert.equal(layout(buildTree(many)).size, many.length + 1);
    assert.ok(performance.now() - start < 100);
  });
  it("can be walked with the arrow keys", () => {
    assert.equal(neighbour(tree, ROOT, "ArrowRight"), "mid");
    assert.equal(neighbour(tree, "mid", "ArrowUp"), "good");
    assert.equal(neighbour(tree, "good", "ArrowUp"), null);
    assert.equal(neighbour(tree, "good", "ArrowLeft"), ROOT);
  });
  it("knows whose number it is", () => {
    assert.equal(provenance(tree, "deeper", "monthlyPrice"), "You set this");
    assert.equal(provenance(tree, "deeper", "operatingCosts"), "ORACLE's estimate");
    assert.deepEqual(wordsOf(tree.get("mine")!.scenario), [["mood", "tense"]]);
    assert.equal(showValue("monthlyChurnRate", 0.055), "5.5%");
  });
});

it("doesn't call a future that ends in a loss break-even", () => {
  assert.equal(showTotal("breakEvenMonth", 1, -2_200_000), "Not by the end");
  assert.equal(showTotal("breakEvenMonth", 5, 10), "Month 5");
  const stale = s("z", "CUSTOM", null, { assumptions: { churnRate: 0.05, demand: "low" }, variables: { monthlyChurnRate: 0.2 } });
  assert.deepEqual(wordsOf(stale), [["demand", "low"]]);
});

describe("timeline", () => {
  const story = { narrative: "", milestones: [{ month: 2, title: "Launch", turningPoint: false, dependsOn: [] }, { title: "Someday", turningPoint: false, dependsOn: [] }] } as unknown as ScenarioStory;
  const run = [-5, -1, 4, 6].map((profit, i) => ({ month: i + 1, profit, subscribers: 1, revenue: 0, costs: 0 }));
  it("mixes calculated moments with written ones, in order, and marks which is which", () => {
    const x = s("x", "BASELINE", null, { simulationRuns: [{ id: "r", engineVersion: "1", createdAt: "", output: { monthly: run } }], outcomes: { totals: { breakEvenMonth: 4 } as never } });
    const m = momentsOf(x, story);
    assert.deepEqual(m.map((k) => [k.month, k.calculated]), [[2, false], [3, true], [4, true]]);
    assert.equal(momentAt(m, 1), null);
    assert.equal(momentAt(m, 3)!.title, "Months start making money");
  });
  it("invents no months for a future that wasn't calculated", () => {
    assert.ok(momentsOf(s("y", "BASELINE"), story).every((k) => k.month === null));
  });
});

it("makes valid request ids", () => {
  assert.match(requestId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
