import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  debateUtterances,
  buildActivity,
  buildDebateScript,
  buildInvestigationScript,
  composeInvestigationSummary,
  investigationFinished,
} from "../src/lib/narration";
import type { AgentExecution, DebateMessage, Finding, LoggedEvent } from "../src/lib/oracle";

let seq = 0;
const event = (type: string, data: Record<string, unknown>): LoggedEvent =>
  ({ id: String(++seq), type, analysisId: "a", data, timestamp: new Date(seq * 1000).toISOString() }) as LoggedEvent;
const exec = (agentType: string, status = "COMPLETED") => ({ id: `x-${agentType}`, agentType, status }) as AgentExecution;
const finding = (id: string, category: string, title: string, confidence = 0.5) =>
  ({ id, category, title, confidence, description: `${title} in detail. More.`, createdAt: "" }) as Finding;
const message = (id: string, authorAgent: string, targetAgent: string | null, messageType: string, ref: string) =>
  ({
    id, authorAgent, targetAgent, messageType, round: messageType === "CHALLENGE" ? 1 : 2,
    content: `${id} content.`, referencedFindings: [ref], resolutionStatus: "RESOLVED", createdAt: id,
  }) as DebateMessage;

const started = event("agent.started", { agent: "SKEPTIC", narration: "I'm testing the budget assumption." });

describe("investigation script", () => {
  it("speaks the assignment the pipeline sent, not a stock line", () => {
    const script = buildInvestigationScript(buildActivity([started], [], []), [], null);
    assert.deepEqual(script.map((u) => u.text), ["I'm testing the budget assumption."]);
  });

  it("drops what an agent was about to do once it has finished, and leads with its best finding", () => {
    const findings = [finding("f1", "risk", "Costs may slip", 0.9), finding("f2", "assumption", "Demand is untested", 0.6)];
    const events = [
      started,
      ...findings.map((f) => event("finding.created", { agent: "SKEPTIC", findingId: f.id, title: f.title, category: f.category })),
      event("agent.completed", { agent: "SKEPTIC", spoken_summary: "The plan depends on demand nobody has measured." }),
    ];
    const script = buildInvestigationScript(buildActivity(events, [], findings), findings, null);
    assert.equal(script.length, 2);
    assert.match(script[0].text, /Demand is untested\.$/);
    assert.equal(script[1].text, "The plan depends on demand nobody has measured.");
  });

  it("does not report completion while some specialists haven't been created yet", () => {
    assert.equal(investigationFinished([exec("STRATEGIST")]), false);
    assert.equal(investigationFinished(["STRATEGIST", "SKEPTIC", "RED_TEAM", "ADVOCATE", "RESEARCHER"].map((a) => exec(a))), true);
  });

  it("says who is missing when a specialist fails", () => {
    const execs = ["STRATEGIST", "SKEPTIC", "RED_TEAM", "ADVOCATE"].map((a) => exec(a)).concat(exec("RESEARCHER", "FAILED"));
    const text = composeInvestigationSummary([finding("f", "risk", "R")], execs);
    assert.match(text, /Four specialists surfaced 1 risk\./);
    assert.match(text, /The Researcher couldn't finish/);
  });
});

describe("debate script", () => {
  const findings = [finding("f1", "opportunity", "Start with a pilot"), finding("f2", "opportunity", "Upside is large")];

  it("puts each answer after the challenge it answers", () => {
    // Stored the old way: every challenge first, then every answer.
    const script = buildDebateScript(
      [
        message("1", "skeptic", "strategist", "CHALLENGE", "f1"),
        message("2", "skeptic", "advocate", "CHALLENGE", "f2"),
        message("3", "Red Team", "strategist", "CHALLENGE", "f1"),
        message("4", "advocate", "skeptic", "CONCESSION", "f2"),
        message("5", "strategist", "red_team", "DEFENSE", "f1"),
        message("6", "strategist", "skeptic", "REVISION", "f1"),
      ],
      findings,
      { live: false, complete: true }
    );
    assert.deepEqual(script.lines.map((l) => l.id), [
      "debate-open", "present-f1", "1", "6", "3", "5", "present-f2", "2", "4", "debate-close",
    ]);
    assert.equal(script.lines[4].speaker, "RED_TEAM");
    assert.match(script.closing!.text, /3 challenges, and every one was answered/);
  });

  it("names who still owes an answer while the debate is live", () => {
    const script = buildDebateScript([message("1", "skeptic", "strategist", "CHALLENGE", "f1")], findings, { live: true, complete: false });
    assert.equal(script.awaiting, "STRATEGIST");
    assert.equal(script.closing, null);
  });

  it("ends an exchange with the challenger's reaction, and paces it like talk", () => {
    const script = buildDebateScript(
      [
        message("1", "skeptic", "strategist", "CHALLENGE", "f1"),
        message("2", "strategist", "skeptic", "CONCESSION", "f1"),
        { ...message("3", "skeptic", "strategist", "COUNTERARGUMENT", "f1"), round: 3 },
        message("4", "skeptic", "advocate", "CHALLENGE", "f2"),
      ],
      findings,
      { live: true, complete: false }
    );
    assert.deepEqual(script.lines.map((l) => l.id), ["debate-open", "present-f1", "1", "2", "3", "present-f2", "4"]);
    const [, , challenge, concession, pushback, next] = debateUtterances(script.lines);
    assert.ok(concession.gap! > challenge.gap!, "hesitates before giving ground");
    assert.ok(pushback.gap! < challenge.gap!, "cuts back in quickly");
    assert.ok(next.gap! > concession.gap!, "takes a breath before a new subject");
  });
});
