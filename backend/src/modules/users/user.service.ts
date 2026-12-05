import { randomInt } from "node:crypto";
import bcrypt from "bcrypt";
import { Prisma } from "../../../generated/prisma/client";
import config from "../../config";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type { BranchScope } from "../roles-permissions/branch-access.repository";
import type { PermissionCode } from "../roles-permissions/permission-catalogue";
import type {
  AccessScope,
  CreateUserInput,
  UpdateUserInput,
  UserAuditContext,
  UserListFilters,
  UserRecord,
  UserRepository,
  UserStatus,
} from "./user.interface";
import { prismaAccessScope, prismaUserRepository } from "./user.repository";

const notFound = () =>
  new AppError(404, "The requested user was not found", { code: "USER_NOT_FOUND" });
const outsideScope = () =>
  new AppError(
    403,
    "This user has access outside your branches or organization-wide; ask a System Admin",
    { code: "USER_OUTSIDE_SCOPE" },
  );
const targetStronger = (missing: readonly string[]) =>
  new AppError(
    403,
    "This user holds permissions you do not have, so only a higher administrator can change this account",
    { code: "USER_TARGET_STRONGER", details: { missingPermissions: missing } },
  );
const selfChange = (what: string) =>
  new AppError(409, `You cannot ${what} for your own account`, { code: "USER_SELF_CHANGE" });
const identityRequired = () =>
  new AppError(400, "Give an email address or a phone number for signing in", {
    code: "USER_IDENTITY_REQUIRED",
  });
const identityTaken = (field: "email" | "phone") =>
  new AppError(
    409,
    `Another account already uses this ${field === "email" ? "email address" : "phone number"}`,
    {
      code: field === "email" ? "USER_EMAIL_EXISTS" : "USER_PHONE_EXISTS",
    },
  );
const branchInvalid = (branchIds: readonly string[]) =>
  new AppError(422, "Choose active branches within your own access", {
    code: "USER_BRANCH_INVALID",
    details: { branchIds },
  });
const branchHasRoles = (branchIds: readonly string[]) =>
  new AppError(409, "Remove the user's roles in these branches before removing the branches", {
    code: "USER_BRANCH_HAS_ROLES",
    details: { branchIds },
  });
const defaultBranchInvalid = () =>
  new AppError(422, "The default branch must be one of the user's branches", {
    code: "USER_DEFAULT_BRANCH_INVALID",
  });
const roleNotFound = () =>
  new AppError(404, "The selected role was not found", { code: "ROLE_NOT_FOUND" });
const roleEscalation = (missing: readonly string[]) =>
  new AppError(403, "You cannot grant a role with permissions you do not hold yourself", {
    code: "ROLE_GRANT_EXCEEDS_OWN_PERMISSIONS",
    details: { missingPermissions: missing },
  });
const globalGrantNotAllowed = () =>
  new AppError(403, "Only an organization-wide administrator can grant organization-wide roles", {
    code: "ROLE_GLOBAL_GRANT_FORBIDDEN",
  });
const grantBranchRequired = () =>
  new AppError(422, "Give the user this branch before granting a role in it", {
    code: "USER_BRANCH_REQUIRED",
  });
const grantExists = () =>
  new AppError(409, "The user already has this role in this scope", { code: "ROLE_GRANT_EXISTS" });
const grantNotFound = () =>
  new AppError(404, "The role grant was not found", { code: "ROLE_GRANT_NOT_FOUND" });
const employeeInvalid = (reason: string) =>
  new AppError(422, "This employee cannot be linked to the account", {
    code: "USER_EMPLOYEE_INVALID",
    details: { reason },
  });

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const inScope = (scope: BranchScope, branchId: string): boolean =>
  scope.kind === "all" || scope.branchIds.includes(branchId);

// Readable, unambiguous temporary password (no 0/O, 1/l/I), e.g. "Hk4p-Wm9t-Qx2r".
const passwordAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
const generateTemporaryPassword = (): string =>
  Array.from({ length: 3 }, () =>
    Array.from({ length: 4 }, () => passwordAlphabet[randomInt(passwordAlphabet.length)]).join(""),
  ).join("-");

// Personal data stays out of the audit log: record names of changed fields only.
const userSnapshot = (user: UserRecord) => ({
  name: user.name,
  status: user.status,
  branchCodes: user.branches.map((branch) => branch.code),
});

type UserServiceOptions = Readonly<{
  repository?: UserRepository;
  access?: AccessScope;
  audit?: AuditServiceOptions;
  now?: () => Date;
  saltRounds?: number;
  generatePassword?: () => string;
}>;

const createUserService = (options: UserServiceOptions = {}) => {
  const repository = options.repository ?? prismaUserRepository;
  const access = options.access ?? prismaAccessScope;
  const now = options.now ?? (() => new Date());
  const saltRounds = options.saltRounds ?? config.bcrypt_salt_rounds;
  const generatePassword = options.generatePassword ?? generateTemporaryPassword;

  const audit = (
    action: string,
    userId: string,
    context: UserAuditContext,
    data: Readonly<{ beforeData?: object; afterData?: object }>,
    branchId: string | null = null,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "users",
        branchId,
        entityType: "User",
        entityId: userId,
        ...(data.beforeData ? { beforeData: { ...data.beforeData } } : {}),
        ...(data.afterData ? { afterData: { ...data.afterData } } : {}),
      },
      options.audit,
    );

  // A user is visible when they share at least one branch with the actor's
  // users.read scope; anything else is reported as missing (no ID probing).
  const loadVisible = async (actorId: string, userId: string): Promise<UserRecord> => {
    const user = await repository.findById(userId);
    if (!user) throw notFound();
    const scope = await access.scopeFor(actorId, "users.read");
    if (scope.kind === "all" || user.branches.some((branch) => inScope(scope, branch.id))) {
      return user;
    }
    throw notFound();
  };

  // Managing needs the permission over every branch the user belongs to, and
  // users with an organization-wide role can only be managed organization-wide.
  const assertManageable = async (
    actorId: string,
    user: UserRecord,
    permission: PermissionCode,
  ): Promise<BranchScope> => {
    const scope = await access.scopeFor(actorId, permission);
    if (scope.kind !== "all") {
      const hasGlobalRole = user.roles.some((grant) => grant.branchId === null);
      const allInScope =
        user.branches.length > 0 && user.branches.every((branch) => inScope(scope, branch.id));
      if (hasGlobalRole || !allInScope) throw outsideScope();
    }
    await assertNotStronger(actorId, user);
    return scope;
  };

  // Security review 2026-11-24: nobody may manage (reset, suspend, edit,
  // re-branch, revoke) an account that holds a permission they do not hold
  // themselves where that grant applies. Otherwise an "office" role with
  // users.update could reset a System Admin's password and sign in as them.
  const assertNotStronger = async (actorId: string, user: UserRecord): Promise<void> => {
    const missing = new Set<string>();
    const roles = new Map<string, readonly string[]>();
    for (const grant of user.roles) {
      let codes = roles.get(grant.roleId);
      if (!codes) {
        codes = (await repository.findRole(grant.roleId))?.permissionCodes ?? [];
        roles.set(grant.roleId, codes);
      }
      const own = await access.permissionsAt(actorId, grant.branchId);
      for (const code of codes) if (!own.has(code)) missing.add(code);
    }
    if (missing.size > 0) throw targetStronger([...missing].sort());
  };

  const assertIdentityFree = async (
    email: string | null | undefined,
    phone: string | null | undefined,
    excludeUserId: string | null,
  ) => {
    const conflicts = await repository.findIdentityConflicts(
      email ?? null,
      phone ?? null,
      excludeUserId,
    );
    if (conflicts.email) throw identityTaken("email");
    if (conflicts.phone) throw identityTaken("phone");
  };

  const assertBranchesUsable = async (branchIds: readonly string[], scope: BranchScope) => {
    const found = await repository.findBranches(branchIds);
    const usable = new Set(
      found
        .filter((branch) => branch.status === "ACTIVE" && inScope(scope, branch.id))
        .map((b) => b.id),
    );
    const invalid = branchIds.filter((id) => !usable.has(id));
    if (invalid.length > 0) throw branchInvalid(invalid);
  };

  const assertEmployeeLinkable = async (
    employeeId: string,
    userBranchIds: readonly string[],
    userId: string | null,
  ) => {
    const employee = await repository.findEmployee(employeeId);
    if (!employee || !userBranchIds.includes(employee.branchId)) {
      throw employeeInvalid("NOT_IN_USER_BRANCHES");
    }
    if (employee.status !== "ACTIVE") throw employeeInvalid("INACTIVE");
    if (employee.userId && employee.userId !== userId) throw employeeInvalid("ALREADY_LINKED");
  };

  const listUsers = async (actorId: string, filters: UserListFilters) => {
    const scope = await access.scopeFor(actorId, "users.read");
    if (scope.kind === "assigned" && scope.branchIds.length === 0) {
      return { items: [], total: 0 };
    }
    if (filters.branchId && !inScope(scope, filters.branchId)) {
      return { items: [], total: 0 };
    }
    return repository.findMany(filters, scope.kind === "all" ? null : scope.branchIds);
  };

  const createUser = async (
    actorId: string,
    input: CreateUserInput,
    context: UserAuditContext,
  ): Promise<Readonly<{ user: UserRecord; temporaryPassword: string }>> => {
    if (!input.email && !input.phone) throw identityRequired();
    const scope = await access.scopeFor(actorId, "users.create");
    const branchIds = [...new Set(input.branchIds)];
    await assertBranchesUsable(branchIds, scope);
    const defaultBranchId = input.defaultBranchId ?? branchIds[0];
    if (!defaultBranchId || !branchIds.includes(defaultBranchId)) throw defaultBranchInvalid();
    await assertIdentityFree(input.email, input.phone, null);
    if (input.employeeId) {
      await assertEmployeeLinkable(input.employeeId, branchIds, null);
    }

    const temporaryPassword = generatePassword();
    let userId: string;
    try {
      userId = await repository.create(
        {
          name: input.name,
          email: input.email,
          phone: input.phone,
          passwordHash: await bcrypt.hash(temporaryPassword, saltRounds),
        },
        branchIds,
        defaultBranchId,
        input.employeeId ?? null,
      );
    } catch (error) {
      // Another request took the email/phone or the employee in the meantime.
      if (isUniqueConstraintError(error)) {
        await assertIdentityFree(input.email, input.phone, null);
        throw employeeInvalid("ALREADY_LINKED");
      }
      throw error;
    }
    const user = await repository.findById(userId);
    if (!user) throw notFound();
    await audit("USER_CREATED", userId, context, {
      afterData: { ...userSnapshot(user), employeeLinked: Boolean(input.employeeId) },
    });
    return { user, temporaryPassword };
  };

  const updateUser = async (
    actorId: string,
    userId: string,
    input: UpdateUserInput,
    context: UserAuditContext,
  ): Promise<UserRecord> => {
    const before = await loadVisible(actorId, userId);
    if (actorId !== userId) await assertManageable(actorId, before, "users.update");
    const email = input.email === undefined ? before.email : input.email;
    const phone = input.phone === undefined ? before.phone : input.phone;
    if (!email && !phone) throw identityRequired();
    await assertIdentityFree(
      input.email === undefined ? null : input.email,
      input.phone === undefined ? null : input.phone,
      userId,
    );
    try {
      await repository.updateProfile(userId, input);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        await assertIdentityFree(input.email ?? null, input.phone ?? null, userId);
      }
      throw error;
    }
    const after = await loadVisible(actorId, userId);
    await audit("USER_UPDATED", userId, context, {
      afterData: {
        changedFields: Object.entries(input)
          .filter(([, value]) => value !== undefined)
          .map(([key]) => key),
      },
    });
    return after;
  };

  const setStatus = async (
    actorId: string,
    userId: string,
    status: Exclude<UserStatus, "INVITED">,
    context: UserAuditContext,
  ): Promise<UserRecord> => {
    if (actorId === userId) throw selfChange("change the status");
    const before = await loadVisible(actorId, userId);
    await assertManageable(
      actorId,
      before,
      status === "ACTIVE" ? "users.update" : "users.deactivate",
    );
    if (before.status !== status) {
      await repository.setStatus(userId, status, now());
    }
    const after = await loadVisible(actorId, userId);
    await audit(`USER_${status === "ACTIVE" ? "ACTIVATED" : status}`, userId, context, {
      beforeData: { status: before.status },
      afterData: { status: after.status, sessionsRevoked: status !== "ACTIVE" },
    });
    return after;
  };

  const resetPassword = async (
    actorId: string,
    userId: string,
    context: UserAuditContext,
  ): Promise<Readonly<{ temporaryPassword: string }>> => {
    if (actorId === userId) throw selfChange("reset the password (use Change password)");
    const user = await loadVisible(actorId, userId);
    await assertManageable(actorId, user, "users.update");
    const temporaryPassword = generatePassword();
    await repository.setTemporaryPassword(
      userId,
      await bcrypt.hash(temporaryPassword, saltRounds),
      now(),
    );
    await audit("USER_PASSWORD_RESET", userId, context, {
      afterData: { mustChangePassword: true, sessionsRevoked: true },
    });
    return { temporaryPassword };
  };

  const setBranches = async (
    actorId: string,
    userId: string,
    branchIds: readonly string[],
    defaultBranchId: string | undefined,
    context: UserAuditContext,
  ): Promise<UserRecord> => {
    if (actorId === userId) throw selfChange("change the branches");
    const before = await loadVisible(actorId, userId);
    const wanted = [...new Set(branchIds)];
    const current = before.branches.map((branch) => branch.id);
    const added = wanted.filter((id) => !current.includes(id));
    const removed = current.filter((id) => !wanted.includes(id));
    // Same rule as the other account changes: organization-wide accounts and
    // stronger accounts are managed only by someone who outranks them.
    if (added.length > 0) await assertManageable(actorId, before, "branches.assign");
    if (removed.length > 0) await assertManageable(actorId, before, "branches.revoke");

    if (added.length > 0) {
      await assertBranchesUsable(added, await access.scopeFor(actorId, "branches.assign"));
    }
    if (removed.length > 0) {
      const revokeScope = await access.scopeFor(actorId, "branches.revoke");
      const outside = removed.filter((id) => !inScope(revokeScope, id));
      if (outside.length > 0) throw branchInvalid(outside);
      const withRoles = removed.filter((id) => before.roles.some((grant) => grant.branchId === id));
      if (withRoles.length > 0) throw branchHasRoles(withRoles);
    }
    const nextDefault =
      defaultBranchId ?? before.branches.find((b) => b.isDefault)?.id ?? wanted[0];
    if (!nextDefault || !wanted.includes(nextDefault)) throw defaultBranchInvalid();

    await repository.replaceBranches(userId, added, removed, nextDefault);
    const after = await loadVisible(actorId, userId);
    await audit("USER_BRANCHES_CHANGED", userId, context, {
      beforeData: { branchCodes: before.branches.map((branch) => branch.code) },
      afterData: { branchCodes: after.branches.map((branch) => branch.code) },
    });
    return after;
  };

  const grantRole = async (
    actorId: string,
    userId: string,
    roleId: string,
    branchId: string | null,
    context: UserAuditContext,
  ): Promise<UserRecord> => {
    if (actorId === userId) throw selfChange("change the roles");
    const user = await loadVisible(actorId, userId);
    const scope = await assertManageable(actorId, user, "roles-permissions.assign");
    const role = await repository.findRole(roleId);
    if (!role) throw roleNotFound();

    if (branchId === null) {
      if (scope.kind !== "all") throw globalGrantNotAllowed();
    } else {
      if (!inScope(scope, branchId)) throw branchInvalid([branchId]);
      if (!user.branches.some((branch) => branch.id === branchId)) throw grantBranchRequired();
    }
    // No privilege escalation: every permission in the role must already be
    // held by the actor where the grant applies.
    const own = await access.permissionsAt(actorId, branchId);
    const missing = role.permissionCodes.filter((code) => !own.has(code));
    if (missing.length > 0) throw roleEscalation(missing);

    try {
      await repository.grantRole(userId, roleId, branchId);
    } catch (error) {
      if (isUniqueConstraintError(error)) throw grantExists();
      throw error;
    }
    const after = await loadVisible(actorId, userId);
    await audit(
      "USER_ROLE_GRANTED",
      userId,
      context,
      { afterData: { roleCode: role.code, scope: branchId ? "BRANCH" : "ORGANIZATION" } },
      branchId,
    );
    return after;
  };

  const revokeRole = async (
    actorId: string,
    userId: string,
    grantId: string,
    context: UserAuditContext,
  ): Promise<UserRecord> => {
    if (actorId === userId) throw selfChange("change the roles");
    const user = await loadVisible(actorId, userId);
    const grant = await repository.findGrant(grantId);
    if (!grant || grant.userId !== userId) throw grantNotFound();
    const scope = await assertManageable(actorId, user, "roles-permissions.revoke");
    if (grant.branchId === null ? scope.kind !== "all" : !inScope(scope, grant.branchId)) {
      throw outsideScope();
    }
    await repository.revokeGrant(grantId);
    const roleCode = user.roles.find((entry) => entry.id === grantId)?.roleCode ?? null;
    const after = await loadVisible(actorId, userId);
    await audit(
      "USER_ROLE_REVOKED",
      userId,
      context,
      { beforeData: { roleCode, scope: grant.branchId ? "BRANCH" : "ORGANIZATION" } },
      grant.branchId,
    );
    return after;
  };

  const linkEmployee = async (
    actorId: string,
    userId: string,
    employeeId: string | null,
    context: UserAuditContext,
  ): Promise<UserRecord> => {
    // Changing your own link would let you approve your own leave (unlink) or
    // take over a teacher's subjects (link to their record).
    if (actorId === userId) throw selfChange("change the linked employee");
    const user = await loadVisible(actorId, userId);
    const scope = await assertManageable(actorId, user, "users.update");
    if (employeeId) {
      await assertEmployeeLinkable(
        employeeId,
        user.branches.map((branch) => branch.id).filter((id) => inScope(scope, id)),
        userId,
      );
    }
    try {
      await repository.linkEmployee(userId, employeeId);
    } catch (error) {
      if (isUniqueConstraintError(error)) throw employeeInvalid("ALREADY_LINKED");
      throw error;
    }
    const after = await loadVisible(actorId, userId);
    await audit("USER_EMPLOYEE_LINKED", userId, context, {
      beforeData: { employeeNo: user.employee?.employeeNo ?? null },
      afterData: { employeeNo: after.employee?.employeeNo ?? null },
    });
    return after;
  };

  const listLinkableEmployees = async (actorId: string, branchId: string, search?: string) => {
    const scope = await access.scopeFor(actorId, "users.update");
    if (!inScope(scope, branchId)) return [];
    return repository.listLinkableEmployees(branchId, search);
  };

  return {
    createUser,
    getUser: loadVisible,
    grantRole,
    linkEmployee,
    listLinkableEmployees,
    listRoles: () => repository.listRoles(),
    listUsers,
    resetPassword,
    revokeRole,
    setBranches,
    setStatus,
    updateUser,
  };
};

const userService = createUserService();

export type { UserServiceOptions };
export { createUserService, generateTemporaryPassword, userService };
