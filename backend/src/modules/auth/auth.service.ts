import bcrypt from "bcrypt";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import { logger } from "../../shared/logger";
import { AppError } from "../../utility/AppError";
import type { AuthenticatedUser, AuthUserRepository, LoginInput } from "./auth.interface";

const invalidCredentialsMessage = "Invalid credentials or account is unavailable";

// Compared against when no account matches, so a missing account takes as
// long as a real one. Made with the configured cost, or the timing would
// reveal which accounts exist (security review 2026-11-24).
let timingHash: string | null = null;
const passwordTimingHash = (): string => {
  timingHash ??= bcrypt.hashSync("timing-only-not-a-password", config.bcrypt_salt_rounds);
  return timingHash;
};

const durationMs = (duration: string): number => {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(duration);
  const units: Record<string, number> = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return match ? Number(match[1]) * (units[match[2] as string] ?? 0) : 0;
};

const temporaryPasswordExpired = (): AppError =>
  new AppError(
    401,
    "This temporary password has expired. Ask an administrator to reset your password again",
    { code: "TEMPORARY_PASSWORD_EXPIRED" },
  );

const prismaAuthUserRepository: AuthUserRepository = {
  findByIdentity: (identity) =>
    prisma.user.findFirst({
      where: { OR: [{ email: identity }, { phone: identity }] },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        passwordHash: true,
        status: true,
        failedLoginCount: true,
        lockedUntil: true,
        mustChangePassword: true,
        passwordChangedAt: true,
        createdAt: true,
      },
    }),
  recordFailedAttempt: async (userId, failedLoginCount, lockedUntil) => {
    await prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginCount,
        lockedUntil,
      },
    });
  },
  recordSuccessfulLogin: async (userId, loggedInAt) => {
    await prisma.user.update({
      where: { id: userId },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: loggedInAt },
    });
  },
};

const authenticationError = (): AppError =>
  new AppError(401, invalidCredentialsMessage, { code: "AUTHENTICATION_FAILED" });

const authenticateWithPassword = async (
  input: LoginInput,
  options: Readonly<{
    repository?: AuthUserRepository;
    now?: () => Date;
  }> = {},
): Promise<AuthenticatedUser> => {
  const repository = options.repository ?? prismaAuthUserRepository;
  const now = options.now ?? (() => new Date());
  const user = await repository.findByIdentity(input.identity);
  const passwordHash = user?.passwordHash ?? passwordTimingHash();
  const passwordMatches = await bcrypt.compare(input.password, passwordHash);
  const loggedInAt = now();

  if (!user || !passwordMatches || user.status !== "ACTIVE" || !user.passwordHash) {
    if (user && user.status === "ACTIVE" && user.passwordHash) {
      const previousLockHasExpired = user.lockedUntil !== null && user.lockedUntil <= loggedInAt;
      const nextFailureCount = (previousLockHasExpired ? 0 : user.failedLoginCount) + 1;
      const lockedUntil =
        // Per-client failures are limited by the login rate limiter; this
        // account-wide lock is the backstop against guessing from many IPs.
        nextFailureCount >= config.auth_account_lock_attempts
          ? new Date(loggedInAt.getTime() + config.auth_lockout_duration_ms)
          : null;
      await repository.recordFailedAttempt(user.id, nextFailureCount, lockedUntil);
      logger.warn(
        { event: "auth.login.failed", userId: user.id, locked: lockedUntil !== null },
        "Password authentication failed",
      );
    } else {
      logger.warn({ event: "auth.login.failed" }, "Password authentication failed");
    }

    throw authenticationError();
  }

  if (user.lockedUntil && user.lockedUntil > loggedInAt) {
    logger.warn({ event: "auth.login.denied", userId: user.id, reason: "locked" }, "Login denied");
    throw authenticationError();
  }

  // An admin-issued temporary password works only for a limited time.
  const setAt = user.passwordChangedAt ?? user.createdAt ?? null;
  if (
    user.mustChangePassword &&
    setAt !== null &&
    loggedInAt.getTime() - setAt.getTime() > durationMs(config.auth_temporary_password_ttl)
  ) {
    logger.warn(
      { event: "auth.login.denied", userId: user.id, reason: "temporary_password_expired" },
      "Login denied",
    );
    throw temporaryPasswordExpired();
  }

  await repository.recordSuccessfulLogin(user.id, loggedInAt);
  logger.info(
    { event: "auth.login.succeeded", userId: user.id },
    "Password authentication succeeded",
  );

  return { id: user.id, name: user.name, mustChangePassword: user.mustChangePassword };
};

export { authenticateWithPassword, prismaAuthUserRepository };
