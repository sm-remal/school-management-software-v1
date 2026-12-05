import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { Response } from "express";
import jwt, { type SignOptions } from "jsonwebtoken";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import { logger } from "../../shared/logger";
import { AppError } from "../../utility/AppError";
import { responseMessages } from "../../utility/responseMessages";
import type { AuthenticatedUser, SessionRepository, SessionUser } from "./auth.interface";

const refreshCookieName = "markajul_refresh";
const csrfCookieName = "markajul_csrf";
const authCookiePath = "/api/v1/auth";

const durationToMilliseconds = (duration: string): number => {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(duration);
  if (!match) {
    throw new Error(`Unsupported duration: ${duration}`);
  }

  const value = Number(match[1]);
  const unit = match[2];
  const multiplier =
    unit === "ms"
      ? 1
      : unit === "s"
        ? 1_000
        : unit === "m"
          ? 60_000
          : unit === "h"
            ? 3_600_000
            : 86_400_000;

  return value * multiplier;
};

const createOpaqueToken = (): string => randomBytes(48).toString("base64url");
const hashRefreshToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

const createAccessToken = (user: SessionUser, sessionId: string): string =>
  jwt.sign({ sub: user.id, sid: sessionId, typ: "access" }, config.jwt_access_secret, {
    algorithm: "HS256",
    expiresIn: config.auth_access_token_expires_in,
  } as SignOptions);

const sessionError = (): AppError =>
  new AppError(401, responseMessages.sessionInvalid, { code: "SESSION_INVALID" });

const prismaSessionRepository: SessionRepository = {
  createSession: (session) => prisma.authSession.create({ data: session, select: { id: true } }),
  findByTokenHash: (tokenHash) =>
    prisma.authSession.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        revokedAt: true,
        familyId: true,
        familyStartedAt: true,
        user: { select: { id: true, name: true, status: true, mustChangePassword: true } },
      },
    }),
  findActiveSession: (sessionId, userId, now) =>
    prisma.authSession
      .findFirst({
        where: {
          id: sessionId,
          userId,
          revokedAt: null,
          expiresAt: { gt: now },
          user: { status: "ACTIVE" },
        },
        select: {
          user: { select: { id: true, name: true, status: true, mustChangePassword: true } },
        },
      })
      .then((session) => session?.user ?? null),
  rotateSession: async (sessionId, session, now) => {
    const updated = await prisma.$transaction(async (transaction) => {
      const revoked = await transaction.authSession.updateMany({
        where: { id: sessionId, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      });

      if (revoked.count !== 1) {
        return null;
      }

      const replacement = await transaction.authSession.create({
        data: session,
        select: { id: true },
      });
      return replacement.id;
    });

    return updated;
  },
  revokeSession: async (sessionId, now) => {
    await prisma.authSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: now },
    });
  },
  revokeFamily: async (familyId, now) => {
    const revoked = await prisma.authSession.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now },
    });
    return revoked.count;
  },
};

// A rotated token presented again shortly after rotation is usually two tabs
// refreshing at the same moment, not theft; past this grace period it is
// treated as a stolen token (security review 2026-11-24).
const REUSE_GRACE_MS = 30_000;

type SessionTokens = Readonly<{
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  expiresAt: Date;
}>;

type RestoredSession = Readonly<{
  user: SessionUser;
  accessToken: string;
  expiresAt: Date;
}>;

// A refresh token lasts AUTH_REFRESH_TOKEN_EXPIRES_IN, but never past the
// login's AUTH_SESSION_MAX_LIFETIME.
const createSessionTokenMaterial = (
  now: Date,
  familyStartedAt: Date = now,
): Omit<SessionTokens, "accessToken"> => ({
  refreshToken: createOpaqueToken(),
  csrfToken: createOpaqueToken(),
  expiresAt: new Date(
    Math.min(
      now.getTime() + durationToMilliseconds(config.auth_refresh_token_expires_in),
      familyStartedAt.getTime() + durationToMilliseconds(config.auth_session_max_lifetime),
    ),
  ),
});

const createSessionForUser = async (
  user: AuthenticatedUser,
  metadata: Readonly<{ ipAddress: string | null; userAgent: string | null }>,
  options: Readonly<{ repository?: SessionRepository; now?: () => Date }> = {},
): Promise<SessionTokens> => {
  const repository = options.repository ?? prismaSessionRepository;
  const now = options.now ?? (() => new Date());
  const createdAt = now();
  const material = createSessionTokenMaterial(createdAt);

  const session = await repository.createSession({
    userId: user.id,
    tokenHash: hashRefreshToken(material.refreshToken),
    expiresAt: material.expiresAt,
    ...metadata,
    familyId: randomUUID(),
    familyStartedAt: createdAt,
  });

  return { ...material, accessToken: createAccessToken({ ...user, status: "ACTIVE" }, session.id) };
};

const refreshSession = async (
  refreshToken: string | undefined,
  metadata: Readonly<{ ipAddress: string | null; userAgent: string | null }>,
  options: Readonly<{ repository?: SessionRepository; now?: () => Date }> = {},
): Promise<Readonly<{ user: SessionUser; tokens: SessionTokens }>> => {
  if (!refreshToken) {
    throw sessionError();
  }

  const repository = options.repository ?? prismaSessionRepository;
  const now = options.now ?? (() => new Date());
  const refreshedAt = now();
  const session = await repository.findByTokenHash(hashRefreshToken(refreshToken));

  // Reuse of an already-rotated token: whoever holds the newer token may be an
  // attacker (or the victim), so end the whole login for both.
  if (
    session &&
    session.revokedAt !== null &&
    refreshedAt.getTime() - session.revokedAt.getTime() > REUSE_GRACE_MS
  ) {
    const revoked = await repository.revokeFamily(session.familyId, refreshedAt);
    if (revoked > 0) {
      logger.warn(
        { event: "auth.session.reuse_detected", userId: session.userId, revoked },
        "A rotated refresh token was used again; the login was ended",
      );
    }
    throw sessionError();
  }

  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt <= refreshedAt ||
    session.user.status !== "ACTIVE"
  ) {
    throw sessionError();
  }

  const material = createSessionTokenMaterial(refreshedAt, session.familyStartedAt);
  const replacementSessionId = await repository.rotateSession(
    session.id,
    {
      userId: session.userId,
      tokenHash: hashRefreshToken(material.refreshToken),
      expiresAt: material.expiresAt,
      ...metadata,
      familyId: session.familyId,
      familyStartedAt: session.familyStartedAt,
    },
    refreshedAt,
  );

  if (!replacementSessionId) {
    throw sessionError();
  }

  const tokens = {
    ...material,
    accessToken: createAccessToken(session.user, replacementSessionId),
  };

  logger.info({ event: "auth.session.refreshed", userId: session.userId }, "Session refreshed");
  return { user: session.user, tokens };
};

const restoreSession = async (
  refreshToken: string | undefined,
  options: Readonly<{ repository?: SessionRepository; now?: () => Date }> = {},
): Promise<RestoredSession> => {
  if (!refreshToken) {
    throw sessionError();
  }

  const repository = options.repository ?? prismaSessionRepository;
  const now = options.now ?? (() => new Date());
  const restoredAt = now();
  const session = await repository.findByTokenHash(hashRefreshToken(refreshToken));

  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt <= restoredAt ||
    session.user.status !== "ACTIVE"
  ) {
    throw sessionError();
  }

  logger.info({ event: "auth.session.restored", userId: session.userId }, "Session restored");
  return {
    user: session.user,
    accessToken: createAccessToken(session.user, session.id),
    expiresAt: session.expiresAt,
  };
};

const revokeSession = async (
  refreshToken: string | undefined,
  options: Readonly<{ repository?: SessionRepository; now?: () => Date }> = {},
): Promise<void> => {
  if (!refreshToken) {
    return;
  }

  const repository = options.repository ?? prismaSessionRepository;
  const now = options.now ?? (() => new Date());
  const session = await repository.findByTokenHash(hashRefreshToken(refreshToken));

  if (session && session.revokedAt === null) {
    await repository.revokeSession(session.id, now());
    logger.info({ event: "auth.session.revoked", userId: session.userId }, "Session revoked");
  }
};

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "strict" as const,
  // Also Secure whenever the app is served over HTTPS, so a missing NODE_ENV
  // on the server cannot send session cookies over plain HTTP.
  secure: config.node_env === "production" || config.app_url.startsWith("https://"),
  path: authCookiePath,
  maxAge,
});

const setSessionCookies = (response: Response, tokens: SessionTokens): void => {
  const maxAge = Math.max(0, tokens.expiresAt.getTime() - Date.now());
  response.cookie(refreshCookieName, tokens.refreshToken, cookieOptions(maxAge));
  setCsrfCookie(response, tokens.csrfToken, tokens.expiresAt);
};

const setCsrfCookie = (response: Response, csrfToken: string, expiresAt: Date): void => {
  const maxAge = Math.max(0, expiresAt.getTime() - Date.now());
  response.cookie(csrfCookieName, csrfToken, { ...cookieOptions(maxAge), httpOnly: false });
};

const clearSessionCookies = (response: Response): void => {
  const options = cookieOptions(0);
  response.clearCookie(refreshCookieName, options);
  response.clearCookie(csrfCookieName, { ...options, httpOnly: false });
};

const verifyCsrfToken = (csrfCookie: string | undefined, csrfHeader: string | undefined): void => {
  if (!csrfCookie || !csrfHeader) {
    throw new AppError(403, responseMessages.csrfValidationFailed, {
      code: "CSRF_VALIDATION_FAILED",
    });
  }

  const cookieValue = Buffer.from(csrfCookie);
  const headerValue = Buffer.from(csrfHeader);
  if (cookieValue.length !== headerValue.length || !timingSafeEqual(cookieValue, headerValue)) {
    throw new AppError(403, responseMessages.csrfValidationFailed, {
      code: "CSRF_VALIDATION_FAILED",
    });
  }
};

export {
  authCookiePath,
  clearSessionCookies,
  createAccessToken,
  createOpaqueToken,
  createSessionForUser,
  csrfCookieName,
  hashRefreshToken,
  prismaSessionRepository,
  refreshCookieName,
  refreshSession,
  restoreSession,
  revokeSession,
  setCsrfCookie,
  setSessionCookies,
  verifyCsrfToken,
};
export type { RestoredSession, SessionTokens };
