import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createSpecialistAgents,
  JudgeAgent,
  VerdictOutputSchema,
  normalizeVerdict,
  SimulatorAgent,
  MockProvider,
  NullSearchProvider,
  normalizeAgentResult,
  normalizeVerdict,
  normalizeScenarioSet,
  StructuredAgentResultSchema,
  VerdictOutputSchema,
  ScenarioSetSchema,
} from "../src/index";
import type { AgentInput, DecisionContext } from "../src/index";

const decision: DecisionContext = {
  id: "dec_1",
  title: "Launch a subscription meal-planning app",
  description: "Test decision for pipeline tests",
  objective: "Determine whether to launch within 6 months",
  category: "business",
  context: null,
  constraints: ["Bootstrapped"],
  timeHorizon: "6 months",
  successCriteria: ["500 subscribers"],
};

function inputFor(agentType: AgentInput["agentType"]): AgentInput {
  return {
    analysisId: "ana_1",
    agentType,
    decision,
    context: { analysisId: "ana_1", decision },
  };
}

describe("specialist agents (mock provider)", () => {
  const agents = createSpecialistAgents(new MockProvider(), new NullSearchProvider());

  for (const agent of agents) {
    it(`${agent.type} returns a normalized result with findings`, async () => {
      const result = await agent.execute(inputFor(agent.type));
      assert.equal(result.agent, agent.type.toLowerCase());
      assert.ok(result.summary.length > 0);
      assert.ok(Array.isArray(result.findings));
      assert.ok(result.findings.length >= 1, "expected at least one finding");
      for (const f of result.findings) {
        assert.ok(f.title && f.description && f.category);
        assert.ok(f.confidence >= 0 && f.confidence <= 1);
      }
      assert.ok(Array.isArray(result.assumptions));
      assert.ok(Array.isArray(result.risks));
      assert.ok(Array.isArray(result.evidence));
    });
  }
});

describe("JudgeAgent (mock provider)", () => {
  it("produces a complete normalized verdict", async () => {
    const judge = new JudgeAgent(new MockProvider());
    const verdict = await judge.execute({
      analysisId: "ana_1",
      decision,
      findings: [
        { agent: "skeptic", category: "assumption", title: "Unvalidated demand", description: "d", confidence: 0.8 },
      ],
      evidence: [],
      debateMessages: [],
    });
    assert.ok(verdict.summary.length > 0);
    assert.ok(verdict.assessment.length > 0);
    assert.ok(verdict.recommendations.length >= 1);
    assert.ok(verdict.confidence >= 0 && verdict.confidence <= 1);
    for (const key of ["strengths", "weaknesses", "risks", "opportunities", "unresolvedAssumptions"] as const) {
      assert.ok(Array.isArray(verdict[key]), `${key} must be an array`);
    }
  });
});

describe("SimulatorAgent (mock provider)", () => {
  it("produces OPTIMISTIC/BASELINE/ADVERSE scenarios with variables", async () => {
    const sim = new SimulatorAgent(new MockProvider());
    const set = await sim.execute({
      analysisId: "ana_1",
      decision,
      keyRisks: ["slow adoption"],
    });
    assert.equal(set.scenarios.length, 3);
    const types = set.scenarios.map((s) => s.scenarioType).sort();
    assert.deepEqual(types, ["ADVERSE", "BASELINE", "OPTIMISTIC"]);
    for (const s of set.scenarios) {
      assert.ok(s.name && s.description);
      assert.ok(typeof s.variables === "object" && s.variables !== null);
    }
  });
});

describe("normalizers", () => {
  it("normalizeAgentResult fills missing arrays", () => {
    const r = normalizeAgentResult({ agent: "x", summary: "s" }, "x");
    assert.deepEqual(r.findings, []);
    assert.deepEqual(r.assumptions, []);
    assert.deepEqual(r.evidence, []);
  });

  it("normalizeVerdict fills missing arrays", () => {
    const v = normalizeVerdict({ summary: "s", assessment: "a", confidence: 0.5 });
    assert.deepEqual(v.recommendations, []);
    assert.deepEqual(v.risks, []);
  });

  it("normalizeScenarioSet drops malformed drafts", () => {
    const s = normalizeScenarioSet({
      scenarios: [
        { name: "A", scenarioType: "BASELINE", description: "ok" },
        { name: "", scenarioType: "BASELINE", description: "bad" },
      ],
    });
    assert.equal(s.scenarios.length, 1);
    assert.deepEqual(s.scenarios[0].variables, {});
  });
});

describe("schema contracts", () => {
  it("StructuredAgentResultSchema accepts a minimal valid result", () => {
    const parsed = StructuredAgentResultSchema.safeParse({
      agent: "strategist",
      summary: "ok",
      findings: [],
    });
    assert.ok(parsed.success);
  });

  it("VerdictOutputSchema clamps nothing but requires confidence", () => {
    assert.ok(!VerdictOutputSchema.safeParse({ summary: "s" }).success);
    assert.ok(
      VerdictOutputSchema.safeParse({ summary: "s", assessment: "a", confidence: 0.5 }).success
    );
  });

  it("ScenarioSetSchema enforces 1-5 scenarios", () => {
    assert.ok(!ScenarioSetSchema.safeParse({ scenarios: [] }).success);
  });
});

describe("verdict details", () => {
  const sources = new Map([["F1", { type: "finding" as const, id: "finding-1" }]]);
  const parse = (extra: object) =>
    normalizeVerdict(
      VerdictOutputSchema.parse({ summary: "Wait.", assessment: "Too little is known.", confidence: 0.3, ...extra }),
      sources
    );

  it("keeps the Judge's classification and only the sources it was given", () => {
    const v = parse({
      classification: "do not proceed",
      risks: [{ title: "Cash runs out [F1]", severity: "Critical", explanation: "Costs are fixed", refs: ["F1", "F99"] }],
    });
    assert.equal(v.detail.classification, "DO_NOT_PROCEED");
    assert.deepEqual(v.detail.risks[0].sources, [{ type: "finding", id: "finding-1" }]);
    assert.equal(v.risks[0], "Cash runs out. Costs are fixed.");
  });

  it("never invents a classification or severity", () => {
    const v = parse({ classification: "maybe", risks: ["Something could go wrong"] });
    assert.equal(v.detail.classification, null);
    assert.equal(v.detail.risks[0].severity, undefined);
    assert.deepEqual(v.risks, ["Something could go wrong"]);
  });
});
