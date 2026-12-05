import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { describe, it } from "vitest";
import { newPasswordSchema } from "../../../src/modules/auth/password-policy";
import type { BranchScope } from "../../../src/modules/roles-permissions/branch-access.repository";
import type {
  AccessScope,
  EmployeeRef,
  RoleSummary,
  UserRecord,
  UserRepository,
} from "../../../src/modules/users/user.interface";
import {
  createUserService,
  generateTemporaryPassword,
} from "../../../src/modules/users/user.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const branchA = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const branchB = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const actorId = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const targetId = "6bc29ab7-c0bb-4d6f-9dd7-ef637c819077";
const roleId = "7cd3a1b2-1111-4c2d-8e3f-0a1b2c3d4e5f";
const grantId = "5ab18fa6-bfaa-4c5e-8cc6-de526b708f66";
const employeeId = "2d8e5c73-8c77-4f2b-9f93-ab2f3e4d5c33";

const context = { actorId, requestId: "r1", ipAddress: "127.0.0.1", userAgent: "Vitest" };

const user = (overrides: Partial<UserRecord> = {}): UserRecord => ({
  id: targetId,
  name: "Karim Clerk",
  email: "karim@example.org",
  phone: null,
  status: "ACTIVE",
  mustChangePassword: false,
  lastLoginAt: null,
  lockedUntil: null,
  createdAt: new Date("2026-11-01T00:00:00Z"),
  branches: [{ id: branchA, code: "MUGDA", name: "Mugda", isDefault: true }],
  roles: [],
  employee: null,
  ...overrides,
});

const all: BranchScope = { kind: "all", branchIds: [] };
const onlyA: BranchScope = { kind: "assigned", branchIds: [branchA] };

type Fixture = Readonly<{
  scope?: BranchScope;
  scopes?: Partial<Record<string, BranchScope>>;
  ownPermissions?: readonly string[];
  target?: UserRecord | null;
  role?: RoleSummary | null;
  employee?: EmployeeRef | null;
  conflicts?: { email: boolean; phone: boolean };
  duplicateGrant?: boolean;
  grant?: { id: string; userId: string; roleId: string; branchId: string | null } | null;
}>;

const createService = (fixture: Fixture = {}) => {
  const calls: Record<string, unknown[]> = {};
  const record = (name: string, value: unknown) => {
    calls[name] = [...(calls[name] ?? []), value];
  };
  const events: PersistedAuditEvent[] = [];
  let target = fixture.target === undefined ? user() : fixture.target;

  const repository: UserRepository = {
    findMany: async (_filters, visible) => {
      record("findMany", visible);
      return { items: target ? [target] : [], total: target ? 1 : 0 };
    },
    findById: async (id) => (id === target?.id ? target : null),
    findIdentityConflicts: async () => fixture.conflicts ?? { email: false, phone: false },
    create: async (data, branchIds, defaultBranchId, linkedEmployee) => {
      record("create", { data, branchIds, defaultBranchId, linkedEmployee });
      target = user({
        name: data.name,
        mustChangePassword: true,
        branches: branchIds.map((id) => ({
          id,
          code: id === branchA ? "MUGDA" : "NAR",
          name: id,
          isDefault: id === defaultBranchId,
        })),
      });
      return target.id;
    },
    updateProfile: async (_id, data) => record("updateProfile", data),
    setStatus: async (_id, status) => {
      record("setStatus", status);
      if (target) target = { ...target, status };
    },
    setTemporaryPassword: async (_id, hash) => record("setTemporaryPassword", hash),
    findBranches: async (ids) => ids.map((id) => ({ id, status: "ACTIVE" })),
    replaceBranches: async (_id, add, remove, defaultBranchId) =>
      record("replaceBranches", { add, remove, defaultBranchId }),
    listRoles: async () => [],
    findRole: async () =>
      fixture.role === undefined
        ? {
            id: roleId,
            code: "CLERK",
            name: "Admission clerk",
            description: null,
            permissionCodes: ["admissions.read", "admissions.create"],
          }
        : fixture.role,
    grantRole: async (_userId, grantedRole, branchId) => {
      if (fixture.duplicateGrant) {
        const { Prisma } = await import("../../../generated/prisma/client");
        throw new Prisma.PrismaClientKnownRequestError("dup", {
          code: "P2002",
          clientVersion: "t",
        });
      }
      record("grantRole", { grantedRole, branchId });
    },
    findGrant: async () =>
      fixture.grant === undefined
        ? { id: grantId, userId: targetId, roleId, branchId: branchA }
        : fixture.grant,
    revokeGrant: async (id) => record("revokeGrant", id),
    findEmployee: async () =>
      fixture.employee === undefined
        ? { id: employeeId, branchId: branchA, userId: null, status: "ACTIVE" }
        : fixture.employee,
    linkEmployee: async (_id, linked) => record("linkEmployee", linked),
    listLinkableEmployees: async () => [],
  };
  const access: AccessScope = {
    scopeFor: async (_actor, permission) => fixture.scopes?.[permission] ?? fixture.scope ?? all,
    permissionsAt: async () =>
      new Set(fixture.ownPermissions ?? ["admissions.read", "admissions.create", "users.read"]),
  };
  const service = createUserService({
    repository,
    access,
    saltRounds: 4,
    generatePassword: () => "Hk4p-Wm9t-Qx2r",
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, calls, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

describe("creating users", () => {
  it("creates an active account with a one-time temporary password", async () => {
    const { service, calls, events } = createService({ target: null });
    const result = await service.createUser(
      actorId,
      { name: "Karim Clerk", email: "karim@example.org", phone: null, branchIds: [branchA] },
      context,
    );
    const created = calls.create?.[0] as {
      data: { passwordHash: string };
      defaultBranchId: string;
    };

    assert.equal(result.temporaryPassword, "Hk4p-Wm9t-Qx2r");
    assert.equal(await bcrypt.compare("Hk4p-Wm9t-Qx2r", created.data.passwordHash), true);
    assert.equal(created.defaultBranchId, branchA);
    assert.equal(result.user.mustChangePassword, true);
    assert.equal(events[0]?.action, "USER_CREATED");
    assert.equal(JSON.stringify(events).includes("Hk4p"), false);
  });

  it("needs an email or phone to sign in with", async () => {
    const { service } = createService({ target: null });
    await assert.rejects(
      () =>
        service.createUser(
          actorId,
          { name: "X", email: null, phone: null, branchIds: [branchA] },
          context,
        ),
      hasCode("USER_IDENTITY_REQUIRED"),
    );
  });

  it("refuses an email already in use", async () => {
    const { service } = createService({ target: null, conflicts: { email: true, phone: false } });
    await assert.rejects(
      () =>
        service.createUser(
          actorId,
          { name: "X", email: "a@b.org", phone: null, branchIds: [branchA] },
          context,
        ),
      hasCode("USER_EMAIL_EXISTS"),
    );
  });

  it("does not let a branch admin create users in another branch", async () => {
    const { service, calls } = createService({ target: null, scope: onlyA });
    await assert.rejects(
      () =>
        service.createUser(
          actorId,
          { name: "X", email: "x@b.org", phone: null, branchIds: [branchB] },
          context,
        ),
      hasCode("USER_BRANCH_INVALID"),
    );
    assert.equal(calls.create, undefined);
  });

  it("refuses linking an employee who already has an account", async () => {
    const { service } = createService({
      target: null,
      employee: { id: employeeId, branchId: branchA, userId: "someone-else", status: "ACTIVE" },
    });
    await assert.rejects(
      () =>
        service.createUser(
          actorId,
          { name: "X", email: "x@b.org", phone: null, branchIds: [branchA], employeeId },
          context,
        ),
      hasCode("USER_EMPLOYEE_INVALID"),
    );
  });
});

describe("branch scope", () => {
  it("lists only users of the actor's branches", async () => {
    const { service, calls } = createService({ scope: onlyA });
    await service.listUsers(actorId, { page: 1, pageSize: 20 });
    assert.deepEqual(calls.findMany?.[0], [branchA]);
  });

  it("hides a user from another branch as not found", async () => {
    const { service } = createService({
      scope: onlyA,
      target: user({ branches: [{ id: branchB, code: "NAR", name: "Nar", isDefault: true }] }),
    });
    await assert.rejects(() => service.getUser(actorId, targetId), hasCode("USER_NOT_FOUND"));
  });

  it("does not let a branch admin reset an organization-wide admin", async () => {
    const { service, calls } = createService({
      scope: onlyA,
      target: user({
        roles: [
          {
            id: grantId,
            roleId,
            roleCode: "SYSTEM_ADMIN",
            roleName: "System Admin",
            branchId: null,
            branchName: null,
          },
        ],
      }),
    });
    await assert.rejects(
      () => service.resetPassword(actorId, targetId, context),
      hasCode("USER_OUTSIDE_SCOPE"),
    );
    assert.equal(calls.setTemporaryPassword, undefined);
  });

  it("does not let a branch admin manage someone who also works in another branch", async () => {
    const { service } = createService({
      scope: onlyA,
      target: user({
        branches: [
          { id: branchA, code: "MUGDA", name: "Mugda", isDefault: true },
          { id: branchB, code: "NAR", name: "Nar", isDefault: false },
        ],
      }),
    });
    await assert.rejects(
      () => service.setStatus(actorId, targetId, "SUSPENDED", context),
      hasCode("USER_OUTSIDE_SCOPE"),
    );
  });
});

describe("account actions", () => {
  it("resets a password, forcing a change and keeping it out of the audit", async () => {
    const { service, calls, events } = createService();
    const result = await service.resetPassword(actorId, targetId, context);
    assert.equal(result.temporaryPassword, "Hk4p-Wm9t-Qx2r");
    assert.equal(
      await bcrypt.compare("Hk4p-Wm9t-Qx2r", String(calls.setTemporaryPassword?.[0])),
      true,
    );
    assert.equal(events[0]?.action, "USER_PASSWORD_RESET");
    assert.equal(JSON.stringify(events).includes("Hk4p"), false);
  });

  it("suspends a user", async () => {
    const { service, calls, events } = createService();
    const after = await service.setStatus(actorId, targetId, "SUSPENDED", context);
    assert.deepEqual(calls.setStatus, ["SUSPENDED"]);
    assert.equal(after.status, "SUSPENDED");
    assert.equal(events[0]?.action, "USER_SUSPENDED");
  });

  it.each([
    [
      "suspend",
      (s: ReturnType<typeof createService>["service"]) =>
        s.setStatus(actorId, actorId, "SUSPENDED", context),
    ],
    [
      "reset",
      (s: ReturnType<typeof createService>["service"]) =>
        s.resetPassword(actorId, actorId, context),
    ],
    [
      "grant",
      (s: ReturnType<typeof createService>["service"]) =>
        s.grantRole(actorId, actorId, roleId, null, context),
    ],
  ])("refuses to %s the actor's own account", async (_label, action) => {
    const { service } = createService({ target: user({ id: actorId }) });
    await assert.rejects(() => action(service), hasCode("USER_SELF_CHANGE"));
  });

  it("keeps branches that still have roles", async () => {
    const { service } = createService({
      target: user({
        branches: [
          { id: branchA, code: "MUGDA", name: "Mugda", isDefault: true },
          { id: branchB, code: "NAR", name: "Nar", isDefault: false },
        ],
        roles: [
          {
            id: grantId,
            roleId,
            roleCode: "CLERK",
            roleName: "Clerk",
            branchId: branchB,
            branchName: "Nar",
          },
        ],
      }),
    });
    await assert.rejects(
      () => service.setBranches(actorId, targetId, [branchA], undefined, context),
      hasCode("USER_BRANCH_HAS_ROLES"),
    );
  });

  it("adds a branch and moves the default", async () => {
    const { service, calls } = createService();
    await service.setBranches(actorId, targetId, [branchA, branchB], branchB, context);
    assert.deepEqual(calls.replaceBranches?.[0], {
      add: [branchB],
      remove: [],
      defaultBranchId: branchB,
    });
  });
});

describe("role grants", () => {
  it("grants a role in a branch the user belongs to", async () => {
    const { service, calls, events } = createService();
    await service.grantRole(actorId, targetId, roleId, branchA, context);
    assert.deepEqual(calls.grantRole?.[0], { grantedRole: roleId, branchId: branchA });
    assert.equal(events[0]?.action, "USER_ROLE_GRANTED");
  });

  it("refuses a role with permissions the actor does not hold", async () => {
    const { service, calls } = createService({ ownPermissions: ["admissions.read"] });
    await assert.rejects(
      () => service.grantRole(actorId, targetId, roleId, branchA, context),
      (error) =>
        hasCode("ROLE_GRANT_EXCEEDS_OWN_PERMISSIONS")(error) &&
        JSON.stringify((error as { details?: unknown }).details).includes("admissions.create"),
    );
    assert.equal(calls.grantRole, undefined);
  });

  it("refuses an organization-wide grant from a branch admin", async () => {
    const { service } = createService({ scope: onlyA });
    await assert.rejects(
      () => service.grantRole(actorId, targetId, roleId, null, context),
      hasCode("ROLE_GLOBAL_GRANT_FORBIDDEN"),
    );
  });

  it("requires the branch on the user before granting a role there", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.grantRole(actorId, targetId, roleId, branchB, context),
      hasCode("USER_BRANCH_REQUIRED"),
    );
  });

  it("reports a duplicate grant", async () => {
    const { service } = createService({ duplicateGrant: true });
    await assert.rejects(
      () => service.grantRole(actorId, targetId, roleId, branchA, context),
      hasCode("ROLE_GRANT_EXISTS"),
    );
  });

  it("does not let a branch admin remove an organization-wide grant", async () => {
    const { service, calls } = createService({
      scope: onlyA,
      grant: { id: grantId, userId: targetId, roleId, branchId: null },
    });
    await assert.rejects(
      () => service.revokeRole(actorId, targetId, grantId, context),
      hasCode("USER_OUTSIDE_SCOPE"),
    );
    assert.equal(calls.revokeGrant, undefined);
  });

  it("ignores a grant ID that belongs to another user", async () => {
    const { service } = createService({
      grant: { id: grantId, userId: "other", roleId, branchId: branchA },
    });
    await assert.rejects(
      () => service.revokeRole(actorId, targetId, grantId, context),
      hasCode("ROLE_GRANT_NOT_FOUND"),
    );
  });
});

describe("employee link", () => {
  it("refuses an employee from a branch the user does not have", async () => {
    const { service } = createService({
      employee: { id: employeeId, branchId: branchB, userId: null, status: "ACTIVE" },
    });
    await assert.rejects(
      () => service.linkEmployee(actorId, targetId, employeeId, context),
      hasCode("USER_EMPLOYEE_INVALID"),
    );
  });

  it("links an employee of the user's branch", async () => {
    const { service, calls } = createService();
    await service.linkEmployee(actorId, targetId, employeeId, context);
    assert.deepEqual(calls.linkEmployee, [employeeId]);
  });
});

describe("generateTemporaryPassword", () => {
  it("creates readable passwords that pass the password policy", () => {
    const samples = Array.from({ length: 50 }, generateTemporaryPassword);
    for (const sample of samples) {
      assert.match(
        sample,
        /^[A-HJ-NP-Za-km-np-z2-9]{4}-[A-HJ-NP-Za-km-np-z2-9]{4}-[A-HJ-NP-Za-km-np-z2-9]{4}$/,
      );
      assert.equal(newPasswordSchema.safeParse(sample).success, true);
    }
    assert.equal(new Set(samples).size, samples.length);
  });
});

describe("no managing a stronger account (security review 2026-11-24)", () => {
  const admin = (branchId: string | null) =>
    user({
      roles: [
        {
          id: grantId,
          roleId,
          roleCode: "SYSTEM_ADMIN",
          roleName: "System Admin",
          branchId,
          branchName: null,
        },
      ],
    });
  const strongRole = {
    id: roleId,
    code: "SYSTEM_ADMIN",
    name: "System Admin",
    description: null,
    permissionCodes: ["users.update", "roles-permissions.assign", "exams.update"],
  };

  it("refuses to reset, suspend or edit an account holding permissions the actor lacks", async () => {
    const { service, calls } = createService({
      target: admin(null),
      role: strongRole,
      ownPermissions: ["users.read", "users.update"],
    });
    await assert.rejects(
      service.resetPassword(actorId, targetId, context),
      hasCode("USER_TARGET_STRONGER"),
    );
    await assert.rejects(
      service.setStatus(actorId, targetId, "SUSPENDED", context),
      hasCode("USER_TARGET_STRONGER"),
    );
    await assert.rejects(
      service.updateUser(actorId, targetId, { email: "me@example.org" }, context),
      hasCode("USER_TARGET_STRONGER"),
    );
    assert.equal(calls.setTemporaryPassword, undefined);
  });

  it("still allows managing an account whose permissions the actor holds", async () => {
    const { service } = createService({
      target: admin(branchA),
      role: { ...strongRole, permissionCodes: ["admissions.read"] },
      ownPermissions: ["users.update", "admissions.read"],
    });
    const result = await service.resetPassword(actorId, targetId, context);
    assert.equal(result.temporaryPassword, "Hk4p-Wm9t-Qx2r");
  });

  it("refuses branch and role changes on organization-wide or stronger accounts", async () => {
    const branchAdmin = createService({
      target: admin(null),
      role: strongRole,
      scope: onlyA,
      ownPermissions: ["users.update", "roles-permissions.assign", "exams.update"],
      grant: { id: grantId, userId: targetId, roleId, branchId: branchA },
    });
    await assert.rejects(
      branchAdmin.service.revokeRole(actorId, targetId, grantId, context),
      hasCode("USER_OUTSIDE_SCOPE"),
    );
    await assert.rejects(
      branchAdmin.service.setBranches(actorId, targetId, [branchA, branchB], undefined, context),
      hasCode("USER_OUTSIDE_SCOPE"),
    );
    const weaker = createService({
      target: admin(branchA),
      role: strongRole,
      ownPermissions: ["users.read"],
    });
    await assert.rejects(
      weaker.service.revokeRole(actorId, targetId, grantId, context),
      hasCode("USER_TARGET_STRONGER"),
    );
  });

  it("refuses changing your own employee link", async () => {
    const { service } = createService({ target: user({ id: actorId }) });
    await assert.rejects(
      service.linkEmployee(actorId, actorId, null, context),
      hasCode("USER_SELF_CHANGE"),
    );
  });
});
