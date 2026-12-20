import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { HttpException } from "@nestjs/common";
import { AnalysesService } from "../src/analyses/analyses.service";

function makeService() {
  let counter = 0;
  const prisma = {
    decision: { findFirst: async () => ({ id: "dec_1", userId: "user_1" }) },
    analysis: {
      findFirst: async () => null,
      create: async ({ data }: { data: Record<string, unknown> }) => ({
        id: `ana_${++counter}`,
        ...data,
      }),
    },
  };
  const orchestrator = { isRunning: () => false };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new AnalysesService(prisma as any, orchestrator as any);
}

describe("AnalysesService rate limit", () => {
  it("allows up to 5 analyses per hour then returns 429", async () => {
    const svc = makeService();
    for (let i = 0; i < 5; i++) {
      const a = await svc.create("user_rl", { decisionId: "dec_1" });
      assert.ok(a.id);
    }
    await assert.rejects(
      () => svc.create("user_rl", { decisionId: "dec_1" }),
      (err: unknown) => {
        assert.ok(err instanceof HttpException);
        assert.equal(err.getStatus(), 429);
        return true;
      }
    );
  });

  it("rate limit is per-user", async () => {
    const svc = makeService();
    for (let i = 0; i < 5; i++) {
      await svc.create("user_a", { decisionId: "dec_1" });
    }
    const other = await svc.create("user_b", { decisionId: "dec_1" });
    assert.ok(other.id);
  });
});
