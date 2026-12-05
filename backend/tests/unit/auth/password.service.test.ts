import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { describe, it } from "vitest";
import { identityProblem, newPasswordSchema } from "../../../src/modules/auth/password-policy";
import {
  createPasswordService,
  type PasswordRepository,
  type PasswordState,
} from "../../../src/modules/auth/password.service";
import { changePasswordSchema } from "../../../src/modules/auth/auth.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const userId = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const sessionId = "6898c83a-cd67-4a93-a223-4881a0272e44";
const currentPassword = "Old-pass-2026!";
const context = { actorId: userId, requestId: "r1", ipAddress: "127.0.0.1", userAgent: "Vitest" };

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const createService = async (state: Partial<PasswordState> | null = {}) => {
  const saved: { hash: string; keepSessionId: string }[] = [];
  const events: PersistedAuditEvent[] = [];
  const passwordHash = await bcrypt.hash(currentPassword, 4);
  const repository: PasswordRepository = {
    findPasswordState: async () =>
      state === null
        ? null
        : {
            passwordHash,
            email: "admin.rahman@example.org",
            phone: "+8801711223344",
            status: "ACTIVE",
            ...state,
          },
    savePassword: async (_userId, hash, keepSessionId) => {
      saved.push({ hash, keepSessionId });
      return 3;
    },
  };
  const service = createPasswordService({
    repository,
    saltRounds: 4,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, saved, events };
};

const input = (newPassword: string, current = currentPassword) => ({
  userId,
  sessionId,
  currentPassword: current,
  newPassword,
});

describe("password policy", () => {
  it("accepts a long passphrase without composition rules", () => {
    assert.equal(newPasswordSchema.safeParse("green mango river 7").success, true);
    assert.equal(newPasswordSchema.safeParse("ছাত্রছাত্রী-২০২৬").success, true);
  });

  it.each([
    ["too short", "short1"],
    ["common", "Password123"],
    ["repeated", "aaaaaaaaaaaa"],
    ["over 72 bytes", "a".repeat(40) + "ব".repeat(12)],
    ["mostly spaces", "  ab        "],
  ])("rejects a %s password", (_label, value) => {
    assert.equal(newPasswordSchema.safeParse(value).success, false);
  });

  it("rejects passwords built from the user's email or phone", () => {
    const identity = { email: "admin.rahman@example.org", phone: "+8801711223344" };
    assert.match(identityProblem("my-admin.rahman-key", identity) ?? "", /email/);
    assert.match(identityProblem("pin-01711223344-x", identity) ?? "", /phone/);
    assert.equal(identityProblem("green mango river 7", identity), null);
  });

  it("requires the current password in the request", () => {
    assert.equal(
      changePasswordSchema.body.safeParse({
        currentPassword: "",
        newPassword: "green mango river 7",
      }).success,
      false,
    );
  });
});

describe("password service", () => {
  it("stores a new bcrypt hash, keeps this session, and audits without the password", async () => {
    const { service, saved, events } = await createService();
    const result = await service.changePassword(input("green mango river 7"), context);

    assert.equal(result.revokedSessions, 3);
    assert.equal(saved[0]?.keepSessionId, sessionId);
    assert.equal(await bcrypt.compare("green mango river 7", saved[0]?.hash ?? ""), true);
    assert.equal(events[0]?.action, "PASSWORD_CHANGED");
    assert.equal(JSON.stringify(events).includes("green mango"), false);
    assert.equal(JSON.stringify(events).includes(currentPassword), false);
  });

  it("refuses a wrong current password", async () => {
    const { service, saved } = await createService();
    await assert.rejects(
      () => service.changePassword(input("green mango river 7", "wrong-password"), context),
      hasCode("CURRENT_PASSWORD_INCORRECT"),
    );
    assert.deepEqual(saved, []);
  });

  it("refuses reusing the current password", async () => {
    const { service } = await createService();
    await assert.rejects(
      () => service.changePassword(input(currentPassword), context),
      hasCode("PASSWORD_UNCHANGED"),
    );
  });

  it("refuses a password containing the user's email name", async () => {
    const { service } = await createService();
    await assert.rejects(
      () => service.changePassword(input("admin.rahman-2026"), context),
      hasCode("PASSWORD_TOO_WEAK"),
    );
  });

  it.each([
    ["a missing user", null],
    ["a disabled user", { status: "DISABLED" }],
  ] as const)("treats %s as signed out", async (_label, state) => {
    const { service } = await createService(state);
    await assert.rejects(
      () => service.changePassword(input("green mango river 7"), context),
      hasCode("AUTHENTICATION_REQUIRED"),
    );
  });
});
