import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { describe, it } from "vitest";
import { AppError } from "../../../src/utility/AppError";
import { authenticateWithPassword } from "../../../src/modules/auth/auth.service";
import type { AuthUser, AuthUserRepository } from "../../../src/modules/auth/auth.interface";

const fixedNow = new Date("2026-11-04T10:00:00.000Z");

const createUser = async (overrides: Partial<AuthUser> = {}): Promise<AuthUser> => ({
  id: "2d1e2ebd-cfc8-4cee-af38-696cf911762d",
  name: "Initial Admin",
  email: "admin@example.test",
  phone: null,
  passwordHash: await bcrypt.hash("correct-password", 10),
  status: "ACTIVE",
  failedLoginCount: 0,
  lockedUntil: null,
  mustChangePassword: false,
  ...overrides,
});

const createRepository = (
  user: AuthUser | null,
): {
  repository: AuthUserRepository;
  failedAttempts: Array<{ userId: string; failedLoginCount: number; lockedUntil: Date | null }>;
  successfulLogins: Array<{ userId: string; loggedInAt: Date }>;
} => {
  const failedAttempts: Array<{
    userId: string;
    failedLoginCount: number;
    lockedUntil: Date | null;
  }> = [];
  const successfulLogins: Array<{ userId: string; loggedInAt: Date }> = [];

  return {
    repository: {
      findByIdentity: async () => user,
      recordFailedAttempt: async (userId, failedLoginCount, lockedUntil) => {
        failedAttempts.push({ userId, failedLoginCount, lockedUntil });
      },
      recordSuccessfulLogin: async (userId, loggedInAt) => {
        successfulLogins.push({ userId, loggedInAt });
      },
    },
    failedAttempts,
    successfulLogins,
  };
};

const assertAuthenticationFailure = async (action: () => Promise<unknown>): Promise<void> => {
  await assert.rejects(action, (error: unknown) => {
    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 401);
    assert.equal(error.code, "AUTHENTICATION_FAILED");
    return true;
  });
};

describe("password authentication", () => {
  it("verifies a valid password and clears prior failure state", async () => {
    const user = await createUser({ failedLoginCount: 2, mustChangePassword: true });
    const testRepository = createRepository(user);

    const authenticatedUser = await authenticateWithPassword(
      { identity: "admin@example.test", password: "correct-password" },
      { repository: testRepository.repository, now: () => fixedNow },
    );

    assert.deepEqual(authenticatedUser, {
      id: user.id,
      name: user.name,
      mustChangePassword: true,
    });
    assert.deepEqual(testRepository.failedAttempts, []);
    assert.deepEqual(testRepository.successfulLogins, [{ userId: user.id, loggedInAt: fixedNow }]);
  });

  it("refuses a temporary password older than its time limit (72 hours)", async () => {
    const fresh = createRepository(
      await createUser({
        mustChangePassword: true,
        passwordChangedAt: new Date("2026-11-02T10:00:00.000Z"),
      }),
    );
    await authenticateWithPassword(
      { identity: "admin@example.test", password: "correct-password" },
      { repository: fresh.repository, now: () => fixedNow },
    );
    const stale = createRepository(
      await createUser({
        mustChangePassword: true,
        passwordChangedAt: new Date("2026-11-01T09:00:00.000Z"),
      }),
    );
    await assert.rejects(
      authenticateWithPassword(
        { identity: "admin@example.test", password: "correct-password" },
        { repository: stale.repository, now: () => fixedNow },
      ),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "TEMPORARY_PASSWORD_EXPIRED",
    );
    // A normal (already changed) password does not expire.
    const normal = createRepository(
      await createUser({
        mustChangePassword: false,
        passwordChangedAt: new Date("2025-01-01T00:00:00.000Z"),
      }),
    );
    await authenticateWithPassword(
      { identity: "admin@example.test", password: "correct-password" },
      { repository: normal.repository, now: () => fixedNow },
    );
  });

  it("returns the same generic failure for an unknown identity", async () => {
    const testRepository = createRepository(null);

    await assertAuthenticationFailure(() =>
      authenticateWithPassword(
        { identity: "unknown@example.test", password: "incorrect-password" },
        { repository: testRepository.repository, now: () => fixedNow },
      ),
    );
    assert.deepEqual(testRepository.failedAttempts, []);
  });

  // The account-wide lock (AUTH_ACCOUNT_LOCK_ATTEMPTS, default 20) is the
  // backstop; per-client failures are limited by the login rate limiter.
  it("tracks a failed password attempt and locks at the account-wide threshold", async () => {
    const user = await createUser({ failedLoginCount: 19 });
    const testRepository = createRepository(user);

    await assertAuthenticationFailure(() =>
      authenticateWithPassword(
        { identity: "admin@example.test", password: "incorrect-password" },
        { repository: testRepository.repository, now: () => fixedNow },
      ),
    );

    assert.equal(testRepository.failedAttempts.length, 1);
    assert.deepEqual(testRepository.failedAttempts[0], {
      userId: user.id,
      failedLoginCount: 20,
      lockedUntil: new Date("2026-11-04T10:15:00.000Z"),
    });
  });

  it("starts a fresh failure cycle after an expired lock", async () => {
    const user = await createUser({
      failedLoginCount: 5,
      lockedUntil: new Date("2026-11-04T09:45:00.000Z"),
    });
    const testRepository = createRepository(user);

    await assertAuthenticationFailure(() =>
      authenticateWithPassword(
        { identity: "admin@example.test", password: "incorrect-password" },
        { repository: testRepository.repository, now: () => fixedNow },
      ),
    );

    assert.deepEqual(testRepository.failedAttempts[0], {
      userId: user.id,
      failedLoginCount: 1,
      lockedUntil: null,
    });
  });

  it("denies a locked account without changing its failure count", async () => {
    const user = await createUser({ lockedUntil: new Date("2026-11-04T10:15:00.000Z") });
    const testRepository = createRepository(user);

    await assertAuthenticationFailure(() =>
      authenticateWithPassword(
        { identity: "admin@example.test", password: "correct-password" },
        { repository: testRepository.repository, now: () => fixedNow },
      ),
    );
    assert.deepEqual(testRepository.failedAttempts, []);
    assert.deepEqual(testRepository.successfulLogins, []);
  });

  it("denies inactive accounts without changing account state", async () => {
    const user = await createUser({ status: "SUSPENDED" });
    const testRepository = createRepository(user);

    await assertAuthenticationFailure(() =>
      authenticateWithPassword(
        { identity: "admin@example.test", password: "correct-password" },
        { repository: testRepository.repository, now: () => fixedNow },
      ),
    );
    assert.deepEqual(testRepository.failedAttempts, []);
  });
});
