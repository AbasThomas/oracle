import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { OrchestratorService } from "../src/orchestration/orchestrator.service";

interface FakeMessage {
  id: string;
  round: number;
  authorAgent: string;
  targetAgent: string | null;
  messageType: string;
  content: string;
  referencedFindings: string[] | null;
  resolutionStatus: string;
}

function makeService(messages: FakeMessage[]) {
  const updates: { id: string; resolutionStatus: string }[] = [];
  const prisma = {
    debateMessage: {
      findMany: async () => messages,
      update: async ({ where, data }: { where: { id: string }; data: { resolutionStatus: string } }) => {
        updates.push({ id: where.id, resolutionStatus: data.resolutionStatus });
        return {};
      },
    },
  };
  const events = { publish: () => {} };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const svc = new OrchestratorService(prisma as any, events as any);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { svc: svc as any, updates };
}

const msg = (over: Partial<FakeMessage>): FakeMessage => ({
  id: Math.random().toString(36).slice(2),
  round: 1,
  authorAgent: "skeptic",
  targetAgent: "strategist",
  messageType: "CHALLENGE",
  content: "challenge",
  referencedFindings: ["f1"],
  resolutionStatus: "PENDING",
  ...over,
});

describe("OrchestratorService.resolveDebate", () => {
  it("marks a challenge RESOLVED when the target agent responds in round 2", async () => {
    const challenge = msg({ id: "c1", targetAgent: "strategist" });
    const defense = msg({
      id: "d1",
      round: 2,
      authorAgent: "strategist",
      targetAgent: null,
      messageType: "DEFENSE",
      referencedFindings: ["f1"],
    });
    const { svc, updates } = makeService([challenge, defense]);
    await svc.resolveDebate("ana_1");
    assert.deepEqual(updates, [{ id: "c1", resolutionStatus: "RESOLVED" }]);
  });

  it("marks a challenge UNRESOLVED when nobody answers", async () => {
    const challenge = msg({ id: "c1", targetAgent: "advocate" });
    const defense = msg({
      id: "d1",
      round: 2,
      authorAgent: "strategist",
      targetAgent: null,
      messageType: "DEFENSE",
      referencedFindings: ["f9"],
    });
    const { svc, updates } = makeService([challenge, defense]);
    await svc.resolveDebate("ana_1");
    assert.deepEqual(updates, [{ id: "c1", resolutionStatus: "UNRESOLVED" }]);
  });

  it("keeps a challenge open when the challenger isn't convinced by the answer", async () => {
    const challenge = msg({ id: "c1" });
    const answer = msg({ id: "a1", round: 2, authorAgent: "strategist", targetAgent: "skeptic", messageType: "DEFENSE" });
    const reaction = msg({ id: "r1", round: 3, messageType: "COUNTERARGUMENT" });
    const { svc, updates } = makeService([challenge, answer, reaction]);
    await svc.resolveDebate("ana_1");
    assert.deepEqual(updates, [{ id: "c1", resolutionStatus: "UNRESOLVED" }]);
  });

  it("resolves via shared referenced finding even without matching author", async () => {
    const challenge = msg({ id: "c1", targetAgent: null, referencedFindings: ["f1"] });
    const rebuttal = msg({
      id: "r1",
      round: 2,
      authorAgent: "red_team",
      targetAgent: null,
      messageType: "COUNTERARGUMENT",
      referencedFindings: ["f1"],
    });
    const { svc, updates } = makeService([challenge, rebuttal]);
    await svc.resolveDebate("ana_1");
    assert.deepEqual(updates, [{ id: "c1", resolutionStatus: "RESOLVED" }]);
  });

  it("ignores non-challenge and non-pending messages", async () => {
    const defense = msg({ id: "d0", messageType: "DEFENSE", resolutionStatus: "PENDING" });
    const already = msg({ id: "c2", resolutionStatus: "RESOLVED" });
    const { svc, updates } = makeService([defense, already]);
    await svc.resolveDebate("ana_1");
    assert.equal(updates.length, 0);
  });
});
