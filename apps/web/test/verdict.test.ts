import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentExecution, DebateMessage, Evidence, Finding, Verdict, VerdictDetail } from "../src/lib/oracle";
import { buildVerdictReport, verdictUtterances } from "../src/lib/verdict";

const exec = (agentType: string, status = "COMPLETED", output: AgentExecution["output"] = null): AgentExecution => ({
  id: `x-${agentType}`, agentType, status, output, model: null, errorMessage: null, attempt: 1, startedAt: null, completedAt: null,
});
const finding = (id: string, agent: string): Finding => ({
  id, agentExecutionId: `x-${agent}`, category: "RISK", title: `Finding ${id}`, description: "Because.", reasoning: "", confidence: 0.5, assumptions: null, evidence: null, createdAt: "",
});
const turn = (id: string, round: number, from: string, to: string, type: string, status: string): DebateMessage => ({
  id, round, authorAgent: from, targetAgent: to, messageType: type, content: `${id} words`, referencedFindings: ["f1"], resolutionStatus: status, createdAt: id,
});
const verdict = (more: Partial<Verdict> = {}): Verdict => ({
  summary: "Wait for the numbers.", assessment: "Too much is assumed.", strengths: ["It could work"], weaknesses: ["Nobody has checked"], risks: ["It may fail"], opportunities: [], unresolvedAssumptions: ["Demand exists"], recommendations: ["Ask customers"], confidence: 0.4, ...more,
});
const detail = (more: Partial<VerdictDetail>): VerdictDetail => ({
  classification: "RECONSIDER", strengths: [], weaknesses: [], opportunities: [], open: [], risks: [], conditions: [], actions: [], ...more,
});
const findings = [finding("f1", "STRATEGIST"), finding("f2", "SKEPTIC")];
const debate = [
  turn("a", 1, "SKEPTIC", "STRATEGIST", "CHALLENGE", "UNRESOLVED"),
  turn("b", 2, "STRATEGIST", "SKEPTIC", "DEFENSE", "PENDING"),
  turn("c", 3, "SKEPTIC", "STRATEGIST", "COUNTERARGUMENT", "PENDING"),
];
const agents = [exec("STRATEGIST"), exec("SKEPTIC"), exec("RED_TEAM", "FAILED")];
const judged = (d: Partial<VerdictDetail>) => [...agents, exec("JUDGE", "COMPLETED", { verdict: detail(d) })];

describe("verdict report", () => {
  it("shows the Judge's classification and never guesses one", () => {
    assert.equal(buildVerdictReport(verdict(), judged({ classification: "DO_NOT_PROCEED" }), findings, debate, []).classification, "DO_NOT_PROCEED");
    const old = buildVerdictReport(verdict({ summary: "A strong case, recommended." }), agents, findings, debate, []);
    assert.equal(old.classification, null);
    assert.equal(old.risks[0].severity, undefined);
    assert.equal(old.strengths[0].text, "It could work");
  });
  it("puts the worst risk first and unrated ones last", () => {
    const risks = [{ title: "unrated", sources: [] }, { title: "low", severity: "LOW" as const, sources: [] }, { title: "critical", severity: "CRITICAL" as const, sources: [] }];
    assert.deepEqual(buildVerdictReport(verdict(), judged({ risks }), findings, debate, []).risks.map((r) => r.title), ["critical", "low", "unrated"]);
  });
  it("reports disagreement and missing agents as they are", () => {
    const { positions, exchanges } = buildVerdictReport(verdict(), agents, findings, debate, []);
    const of = (a: string) => positions.find((p) => p.agent === a)!;
    assert.equal(exchanges[0].settled, false);
    assert.equal(of("STRATEGIST").standing, "disputed");
    assert.equal(of("SKEPTIC").status, "Raised 1 challenge, 1 still open");
    assert.equal(of("RED_TEAM").standing, "missing");
  });
  it("traces a statement to its finding, evidence and argument, once", () => {
    const evidence: Evidence[] = [{ id: "e1", findingId: "f1", title: "Survey", url: "https://example.com", publisher: null, publishedAt: null, excerpt: null }];
    const traces = buildVerdictReport(verdict(), agents, findings, debate, evidence).trace([
      { type: "debate", id: "b" }, { type: "finding", id: "f1" }, { type: "finding", id: "gone" },
    ]);
    assert.equal(traces.length, 1);
    assert.equal(traces[0].agent, "STRATEGIST");
    assert.equal(traces[0].evidence[0].id, "e1");
    assert.equal(traces[0].exchanges[0].replies.length, 2);
  });
  it("speaks only what the page shows, and keeps the verdict out of the caption", () => {
    const report = buildVerdictReport(verdict(), judged({ weaknesses: [{ text: "Nobody has checked.", sources: [] }] }), findings, debate, []);
    const lines = verdictUtterances(report);
    assert.match(lines[0].text, /My verdict is: reconsider\./);
    assert.doesNotMatch(lines[0].rawText, /reconsider/i);
    assert.deepEqual(lines.slice(1).map((l) => l.rawText), [report.recommendation, report.explanation, report.reason!.text]);
  });
});
