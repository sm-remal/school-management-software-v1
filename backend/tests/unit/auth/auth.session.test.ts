import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { describe, it } from "vitest";
import config from "../../../src/config";
import { AppError } from "../../../src/utility/AppError";
import {
  createSessionForUser,
  hashRefreshToken,
  refreshSession,
  restoreSession,
  revokeSession,
  verifyCsrfToken,
} from "../../../src/modules/auth/auth.session";
import type {
  NewSession,
  SessionRepository,
  StoredSession,
} from "../../../src/modules/auth/auth.interface";

const fixedNow = new Date("2026-11-09T10:00:00.000Z");
const user = {
  id: "163a5d60-2128-41b4-85ba-65178a22acbc",
  name: "Initial Admin",
  mustChangePassword: false,
};
const sessionUser = { ...user, status: "ACTIVE" as const };

const createRepository = (
  session: StoredSession | null,
): {
  repository: SessionRepository;
  created: NewSession[];
  rotations: Array<{ sessionId: string; session: NewSession; now: Date }>;
  revoked: Array<{ sessionId: string; now: Date }>;
} => {
  const created: NewSession[] = [];
  const rotations: Array<{ sessionId: string; session: NewSession; now: Date }> = [];
  const revoked: Array<{ sessionId: string; now: Date }> = [];

  return {
    repository: {
      createSession: async (newSession) => {
        created.push(newSession);
        return { id: "a3bcacde-e964-49da-bfe1-66bcba57e329" };
      },
      findByTokenHash: async () => session,
      findActiveSession: async () => session?.user ?? null,
      rotateSession: async (sessionId, newSession, now) => {
        rotations.push({ sessionId, session: newSession, now });
        return "ba4ee8e9-7df4-4d48-8199-6e9674f968c0";
      },
      revokeSession: async (sessionId, now) => {
        revoked.push({ sessionId, now });
      },
      revokeFamily: async (familyId, now) => {
        revoked.push({ sessionId: `family:${familyId}`, now });
        return 1;
      },
    },
    created,
    rotations,
    revoked,
  };
};

const assertSessionFailure = async (action: () => Promise<unknown>): Promise<void> => {
  await assert.rejects(action, (error: unknown) => {
    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 401);
    assert.equal(error.code, "SESSION_INVALID");
    return true;
  });
};

describe("session and refresh lifecycle", () => {
  it("creates a signed access token and stores only a refresh-token hash", async () => {
    const testRepository = createRepository(null);
    const tokens = await createSessionForUser(
      user,
      { ipAddress: null, userAgent: null },
      { repository: testRepository.repository, now: () => fixedNow },
    );

    const payload = jwt.verify(tokens.accessToken, config.jwt_access_secret) as jwt.JwtPayload;
    assert.equal(payload.sub, user.id);
    assert.equal(payload.sid, "a3bcacde-e964-49da-bfe1-66bcba57e329");
    assert.equal(payload.typ, "access");
    assert.equal(testRepository.created.length, 1);
    assert.equal(testRepository.created[0]?.tokenHash, hashRefreshToken(tokens.refreshToken));
    assert.notEqual(testRepository.created[0]?.tokenHash, tokens.refreshToken);
    assert.equal(tokens.expiresAt.toISOString(), "2026-11-16T10:00:00.000Z");
  });

  it("rotates an active refresh session and revokes its predecessor", async () => {
    const activeSession: StoredSession = {
      id: "2fecf202-d79c-41b4-9988-f670c9e1a63e",
      userId: user.id,
      expiresAt: new Date("2026-11-16T10:00:00.000Z"),
      revokedAt: null,
      familyId: "f1a1f1a1-0000-4000-8000-000000000001",
      familyStartedAt: new Date("2026-11-08T10:00:00.000Z"),
      user: sessionUser,
    };
    const testRepository = createRepository(activeSession);
    const currentRefreshToken = "current-refresh-token";

    const refreshed = await refreshSession(
      currentRefreshToken,
      { ipAddress: "127.0.0.1", userAgent: "test" },
      { repository: testRepository.repository, now: () => fixedNow },
    );

    assert.equal(refreshed.user.id, user.id);
    assert.equal(testRepository.rotations.length, 1);
    assert.equal(testRepository.rotations[0]?.sessionId, activeSession.id);
    assert.equal(
      testRepository.rotations[0]?.session.tokenHash,
      hashRefreshToken(refreshed.tokens.refreshToken),
    );
    assert.notEqual(refreshed.tokens.refreshToken, currentRefreshToken);
    const payload = jwt.verify(
      refreshed.tokens.accessToken,
      config.jwt_access_secret,
    ) as jwt.JwtPayload;
    assert.equal(payload.sid, "ba4ee8e9-7df4-4d48-8199-6e9674f968c0");
  });

  it("restores an active session without rotating its refresh token", async () => {
    const activeSession: StoredSession = {
      id: "2fecf202-d79c-41b4-9988-f670c9e1a63e",
      userId: user.id,
      expiresAt: new Date("2026-11-16T10:00:00.000Z"),
      revokedAt: null,
      familyId: "f1a1f1a1-0000-4000-8000-000000000001",
      familyStartedAt: new Date("2026-11-08T10:00:00.000Z"),
      user: sessionUser,
    };
    const testRepository = createRepository(activeSession);

    const restored = await restoreSession("current-refresh-token", {
      repository: testRepository.repository,
      now: () => fixedNow,
    });

    assert.equal(restored.user.id, user.id);
    assert.equal(restored.expiresAt, activeSession.expiresAt);
    assert.equal(testRepository.rotations.length, 0);
    const payload = jwt.verify(restored.accessToken, config.jwt_access_secret) as jwt.JwtPayload;
    assert.equal(payload.sid, activeSession.id);
    assert.equal(payload.typ, "access");
  });

  it("rejects missing, expired, revoked, and inactive refresh sessions", async () => {
    const expiredSession: StoredSession = {
      id: "e1b26da5-830f-41eb-8f3f-67a998ab4658",
      userId: user.id,
      expiresAt: new Date("2026-11-09T09:59:59.999Z"),
      revokedAt: null,
      familyId: "f1a1f1a1-0000-4000-8000-000000000001",
      familyStartedAt: new Date("2026-11-08T10:00:00.000Z"),
      user: sessionUser,
    };

    await assertSessionFailure(() =>
      refreshSession(undefined, { ipAddress: null, userAgent: null }),
    );
    await assertSessionFailure(() =>
      refreshSession(
        "expired",
        { ipAddress: null, userAgent: null },
        {
          repository: createRepository(expiredSession).repository,
          now: () => fixedNow,
        },
      ),
    );
    await assertSessionFailure(() =>
      refreshSession(
        "revoked",
        { ipAddress: null, userAgent: null },
        {
          repository: createRepository({
            ...expiredSession,
            expiresAt: new Date("2026-11-10"),
            revokedAt: fixedNow,
          }).repository,
          now: () => fixedNow,
        },
      ),
    );
    await assertSessionFailure(() =>
      refreshSession(
        "inactive",
        { ipAddress: null, userAgent: null },
        {
          repository: createRepository({
            ...expiredSession,
            expiresAt: new Date("2026-11-10"),
            user: { ...sessionUser, status: "SUSPENDED" },
          }).repository,
          now: () => fixedNow,
        },
      ),
    );
  });

  it("revokes a matched active session and treats a missing token as idempotent logout", async () => {
    const activeSession: StoredSession = {
      id: "1fb6aedd-aa0e-4a48-9bb6-8f81afdc9840",
      userId: user.id,
      expiresAt: new Date("2026-11-16T10:00:00.000Z"),
      revokedAt: null,
      familyId: "f1a1f1a1-0000-4000-8000-000000000001",
      familyStartedAt: new Date("2026-11-08T10:00:00.000Z"),
      user: sessionUser,
    };
    const testRepository = createRepository(activeSession);

    await revokeSession("current-refresh-token", {
      repository: testRepository.repository,
      now: () => fixedNow,
    });
    await revokeSession(undefined, { repository: testRepository.repository, now: () => fixedNow });

    assert.deepEqual(testRepository.revoked, [{ sessionId: activeSession.id, now: fixedNow }]);
  });

  it("requires a matching CSRF cookie and request header", () => {
    assert.doesNotThrow(() => verifyCsrfToken("csrf-value", "csrf-value"));
    for (const [cookie, header] of [
      [undefined, "csrf-value"],
      ["csrf-value", undefined],
      ["csrf-value", "different"],
    ]) {
      assert.throws(
        () => verifyCsrfToken(cookie, header),
        (error: unknown) => error instanceof AppError && error.code === "CSRF_VALIDATION_FAILED",
      );
    }
  });
});

describe("refresh-token reuse and lifetime (security review 2026-11-24)", () => {
  const family = "f1a1f1a1-0000-4000-8000-000000000001";
  const stored = (overrides: Partial<StoredSession>): StoredSession => ({
    id: "2fecf202-d79c-41b4-9988-f670c9e1a63e",
    userId: user.id,
    expiresAt: new Date("2026-11-16T10:00:00.000Z"),
    revokedAt: null,
    familyId: family,
    familyStartedAt: new Date("2026-11-08T10:00:00.000Z"),
    user: sessionUser,
    ...overrides,
  });
  const metadata = { ipAddress: null, userAgent: null };

  it("ends the whole login when a rotated token is used again", async () => {
    const testRepository = createRepository(
      stored({ revokedAt: new Date("2026-11-09T09:00:00.000Z") }),
    );
    await assertSessionFailure(() =>
      refreshSession("old-token", metadata, {
        repository: testRepository.repository,
        now: () => fixedNow,
      }),
    );
    assert.deepEqual(testRepository.revoked, [{ sessionId: `family:${family}`, now: fixedNow }]);
    assert.equal(testRepository.rotations.length, 0);
  });

  it("treats a reuse within seconds as two tabs racing, not theft", async () => {
    const testRepository = createRepository(
      stored({ revokedAt: new Date("2026-11-09T09:59:50.000Z") }),
    );
    await assertSessionFailure(() =>
      refreshSession("old-token", metadata, {
        repository: testRepository.repository,
        now: () => fixedNow,
      }),
    );
    assert.deepEqual(testRepository.revoked, []);
  });

  it("keeps the family and never extends past the login's maximum lifetime", async () => {
    // Login started 2026-10-12; the 30-day cap ends 2026-11-11, before now + 7 days.
    const testRepository = createRepository(
      stored({ familyStartedAt: new Date("2026-10-12T10:00:00.000Z") }),
    );
    const refreshed = await refreshSession("current", metadata, {
      repository: testRepository.repository,
      now: () => fixedNow,
    });
    assert.equal(refreshed.tokens.expiresAt.toISOString(), "2026-11-11T10:00:00.000Z");
    assert.equal(testRepository.rotations[0]?.session.familyId, family);
  });

  it("starts a new family at login", async () => {
    const testRepository = createRepository(null);
    await createSessionForUser(user, metadata, {
      repository: testRepository.repository,
      now: () => fixedNow,
    });
    assert.match(testRepository.created[0]?.familyId ?? "", /^[0-9a-f-]{36}$/);
    assert.equal(testRepository.created[0]?.familyStartedAt.toISOString(), fixedNow.toISOString());
  });
});
