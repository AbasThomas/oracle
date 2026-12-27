import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { OrchestratorService } from "../src/orchestration/orchestrator.service";
import { PipelineRecovery } from "../src/orchestration/pipeline.recovery";
import { EventsService } from "../src/events/events.service";

process.env.AI_PROVIDER = "mock";
const LONG_AGO = new Date(Date.now() - OrchestratorService.STALE_MS - 60_000);

function setup(row: Record<string, unknown>, lastEvent: Date = LONG_AGO) {
  const analysis: Record<string, any> = {
    id: "a1", status: "RUNNING", pipelineCursor: "agent:SKEPTIC", updatedAt: LONG_AGO,
    verdict: null, _count: { scenarios: 0 }, ...row,
  };
  const prisma: any = {
    analysis: {
      findUnique: async () => ({ ...analysis }),
      findMany: async () => [{ id: "a1" }],
      updateMany: async ({ where, data }: any) => {
        if (where.status !== analysis.status) return { count: 0 };
        if (where.updatedAt && where.updatedAt.getTime() !== analysis.updatedAt.getTime()) return { count: 0 };
        Object.assign(analysis, data, { updatedAt: new Date() });
        return { count: 1 };
      },
    },
    analysisEvent: { findFirst: async () => ({ createdAt: lastEvent }), create: async () => ({}) },
    agentExecution: { deleteMany: async () => ({ count: 0 }) },
  };
  const events = new EventsService(prisma);
  return { analysis, prisma, orchestrator: new OrchestratorService(prisma, events) };
}

describe("resuming an interrupted analysis", () => {
  it("carries on from the last finished step after a failure", async () => {
    const { analysis, orchestrator } = setup({ status: "FAILED", pipelineCursor: "debate:exchange:ADVOCATE" });
    assert.equal(await orchestrator.prepareResume("a1"), true);
    assert.equal(analysis.status, "DEBATING");
    assert.equal(analysis.pipelineCursor, "debate:exchange:ADVOCATE");
  });
  it("carries on after someone stopped it", async () => {
    const { analysis, orchestrator } = setup({ status: "CANCELLED" });
    assert.equal(await orchestrator.prepareResume("a1"), true);
    assert.equal(analysis.status, "RUNNING");
  });
  it("leaves a slow but living analysis alone", async () => {
    const { orchestrator } = setup({}, new Date());
    assert.equal(await orchestrator.prepareResume("a1"), false);
  });
  it("lets only one of two simultaneous requests win", async () => {
    const { orchestrator } = setup({ status: "FAILED" });
    const both = await Promise.all([orchestrator.prepareResume("a1"), orchestrator.prepareResume("a1")]);
    assert.deepEqual(both.sort(), [false, true]);
  });
  it("sends a finished analysis without a verdict back to the Judge", async () => {
    const { analysis, orchestrator } = setup({ status: "COMPLETED", pipelineCursor: "done" });
    assert.equal(await orchestrator.prepareResume("a1"), true);
    assert.equal(analysis.pipelineCursor, "judge");
  });
  it("does nothing to one that is complete", async () => {
    const { orchestrator } = setup({ status: "COMPLETED", verdict: { id: "v" }, _count: { scenarios: 3 } });
    assert.equal(await orchestrator.prepareResume("a1"), false);
  });
  it("is done automatically when the server comes back", async () => {
    const { prisma, orchestrator } = setup({});
    const ran: string[] = [];
    orchestrator.runAnalysis = async (id: string) => void ran.push(id);
    const recovery = new PipelineRecovery(prisma, orchestrator, { kickoff: async () => "inline" } as any);
    assert.equal(await recovery.sweep(), 1);
    assert.deepEqual(ran, ["a1"]);
  });
});

describe("live events", () => {
  let stop: (() => void) | undefined;
  afterEach(() => stop?.());
  it("closes by itself once the analysis is over", async () => {
    const row = { seq: 1n, type: "analysis.completed", data: {}, createdAt: new Date() };
    const events = new EventsService({
      analysis: { findUnique: async () => ({ status: "COMPLETED" }) },
      analysisEvent: { findMany: async ({ where }: any) => (where.seq ? [] : [row]) },
    } as any);
    const types: string[] = [];
    await new Promise<void>((resolve) => {
      const sub = events.subscribe("a1").subscribe({ next: (e) => types.push(e.type), complete: resolve });
      stop = () => sub.unsubscribe();
    });
    assert.deepEqual(types, ["analysis.completed", "stream.end"]);
  });
});
