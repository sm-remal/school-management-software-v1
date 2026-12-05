import bcrypt from "bcrypt";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import { logger } from "../../shared/logger";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import { identityProblem } from "./password-policy";

type PasswordState = Readonly<{
  passwordHash: string | null;
  email: string | null;
  phone: string | null;
  status: string;
}>;

type PasswordRepository = Readonly<{
  findPasswordState(userId: string): Promise<PasswordState | null>;
  // One transaction: store the new hash, clear "must change", reset lockout,
  // and revoke every other session of the user. Returns how many were revoked.
  savePassword(
    userId: string,
    passwordHash: string,
    keepSessionId: string,
    changedAt: Date,
  ): Promise<number>;
}>;

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const prismaPasswordRepository: PasswordRepository = {
  findPasswordState: (userId) =>
    prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true, email: true, phone: true, status: true },
    }),
  savePassword: (userId, passwordHash, keepSessionId, changedAt) =>
    prisma.$transaction(async (transaction) => {
      await transaction.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          passwordChangedAt: changedAt,
          mustChangePassword: false,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      const revoked = await transaction.authSession.updateMany({
        where: { userId, revokedAt: null, id: { not: keepSessionId } },
        data: { revokedAt: changedAt },
      });
      return revoked.count;
    }, transactionOptions),
};

type ChangePasswordInput = Readonly<{
  userId: string;
  sessionId: string;
  currentPassword: string;
  newPassword: string;
}>;

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

const currentPasswordIncorrect = () =>
  new AppError(400, "The current password is not correct", {
    code: "CURRENT_PASSWORD_INCORRECT",
  });
const samePassword = () =>
  new AppError(400, "Choose a password different from the current one", {
    code: "PASSWORD_UNCHANGED",
  });
const weakPassword = (message: string) => new AppError(400, message, { code: "PASSWORD_TOO_WEAK" });
const accountUnavailable = () =>
  new AppError(401, "Authentication is required", { code: "AUTHENTICATION_REQUIRED" });

type PasswordServiceOptions = Readonly<{
  repository?: PasswordRepository;
  audit?: AuditServiceOptions;
  now?: () => Date;
  saltRounds?: number;
}>;

const createPasswordService = (options: PasswordServiceOptions = {}) => {
  const repository = options.repository ?? prismaPasswordRepository;
  const now = options.now ?? (() => new Date());
  const saltRounds = options.saltRounds ?? config.bcrypt_salt_rounds;

  const changePassword = async (
    input: ChangePasswordInput,
    context: AuditContext,
  ): Promise<Readonly<{ revokedSessions: number }>> => {
    const state = await repository.findPasswordState(input.userId);
    if (state?.status !== "ACTIVE" || !state.passwordHash) {
      throw accountUnavailable();
    }
    if (!(await bcrypt.compare(input.currentPassword, state.passwordHash))) {
      logger.warn(
        { event: "auth.password_change.failed", userId: input.userId },
        "Password change refused: current password incorrect",
      );
      throw currentPasswordIncorrect();
    }
    if (input.newPassword === input.currentPassword) {
      throw samePassword();
    }
    const problem = identityProblem(input.newPassword, state);
    if (problem) {
      throw weakPassword(problem);
    }

    const changedAt = now();
    const passwordHash = await bcrypt.hash(input.newPassword, saltRounds);
    const revokedSessions = await repository.savePassword(
      input.userId,
      passwordHash,
      input.sessionId,
      changedAt,
    );

    logger.info(
      { event: "auth.password_changed", userId: input.userId, revokedSessions },
      "Password changed",
    );
    await recordAuditEvent(
      {
        ...context,
        action: "PASSWORD_CHANGED",
        module: "users",
        branchId: null,
        entityType: "User",
        entityId: input.userId,
        afterData: { revokedOtherSessions: revokedSessions },
      },
      options.audit,
    );
    return { revokedSessions };
  };

  return { changePassword };
};

const passwordService = createPasswordService();

export { createPasswordService, passwordService, prismaPasswordRepository };
export type { ChangePasswordInput, PasswordRepository, PasswordState };
