import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as bcrypt from "bcryptjs";
import { AuthService } from "../src/auth/auth.service";
import { RateLimitStore } from "../src/common/rate-limit.store";

function setup() {
  const user = { id: "u1", email: "ada@example.com", name: "Ada", avatarUrl: null, createdAt: new Date(), passwordHash: bcrypt.hashSync("correct horse", 4) };
  const calls: string[] = [];
  const prisma: any = {
    user: {
      findFirst: async ({ where }: any) => (where.email.equals.toLowerCase() === user.email ? user : null),
      findUnique: async () => user,
      findUniqueOrThrow: async () => user,
      update: async ({ data }: any) => Object.assign(user, data),
      delete: async () => void calls.push("deleted"),
    },
    refreshToken: { create: async () => ({}), deleteMany: async () => { calls.push("signed out elsewhere"); return { count: 1 }; } },
    $transaction: async (all: Promise<unknown>[]) => Promise.all(all),
  };
  const res: any = { cookie: () => res, clearCookie: () => res };
  const jwt: any = { signAsync: async () => "token" };
  return { auth: new AuthService(prisma, jwt, new RateLimitStore()), res, calls, user };
}

describe("account", () => {
  it("signs in whatever the capitals or spaces in the email", async () => {
    const { auth, res } = setup();
    assert.equal((await auth.login({ email: " Ada@Example.com ", password: "correct horse" }, res)).id, "u1");
  });
  it("stops password guessing after ten tries", async () => {
    const { auth, res } = setup();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) await auth.login({ email: "ada@example.com", password: "nope" }, res).catch((e) => statuses.push(e.getStatus()));
    assert.deepEqual([statuses[9], statuses[10]], [401, 429]);
  });
  it("changes the password only with the current one, and signs out other devices", async () => {
    const { auth, res, calls, user } = setup();
    await assert.rejects(auth.changePassword("u1", { currentPassword: "nope", newPassword: "new password" }, res), (e: any) => e.getStatus() === 403);
    assert.deepEqual(calls, []);
    await auth.changePassword("u1", { currentPassword: "correct horse", newPassword: "new password" }, res);
    assert.deepEqual(calls, ["signed out elsewhere"]);
    assert.ok(bcrypt.compareSync("new password", user.passwordHash));
  });
  it("deletes the account only with the password", async () => {
    const { auth, res, calls } = setup();
    await assert.rejects(auth.deleteAccount("u1", { password: "nope" }, res));
    assert.deepEqual(calls, []);
    await auth.deleteAccount("u1", { password: "correct horse" }, res);
    assert.deepEqual(calls, ["deleted"]);
  });
});
