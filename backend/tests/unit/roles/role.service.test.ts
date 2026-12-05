import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { RoleRecord, RoleRepository } from "../../../src/modules/roles/role.interface";
import { createRoleService } from "../../../src/modules/roles/role.service";
import { createRoleSchema, updateRoleSchema } from "../../../src/modules/roles/role.validation";
import type { BranchScope } from "../../../src/modules/roles-permissions/branch-access.repository";
import type { PermissionCode } from "../../../src/modules/roles-permissions/permission-catalogue";
import type { AccessScope } from "../../../src/modules/users/user.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const actorId = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const roleId = "7cd3a1b2-1111-4c2d-8e3f-0a1b2c3d4e5f";
const context = { actorId, requestId: "r1", ipAddress: "127.0.0.1", userAgent: "Vitest" };

const role = (overrides: Partial<RoleRecord> = {}): RoleRecord => ({
  id: roleId,
  code: "ADMISSION_CLERK",
  name: "Admission clerk",
  description: null,
  isSystem: false,
  permissionCodes: ["admissions.create", "admissions.read"],
  userCount: 0,
  ...overrides,
});

type Fixture = Readonly<{
  scope?: BranchScope;
  own?: readonly string[];
  existing?: RoleRecord | null;
  conflicts?: { code: boolean; name: boolean };
  deleteSucceeds?: boolean;
}>;

const createService = (fixture: Fixture = {}) => {
  const calls: Record<string, unknown[]> = {};
  const events: PersistedAuditEvent[] = [];
  let current = fixture.existing === undefined ? role() : fixture.existing;
  const repository: RoleRepository = {
    findMany: async () => (current ? [current] : []),
    findById: async () => current,
    findConflicts: async () => fixture.conflicts ?? { code: false, name: false },
    create: async (input) => {
      calls.create = [input];
      current = role({ ...input, permissionCodes: [...input.permissionCodes].sort() });
      return roleId;
    },
    update: async (_id, fields, codes) => {
      calls.update = [{ fields, codes }];
      if (current) {
        current = {
          ...current,
          ...(fields.name === undefined ? {} : { name: fields.name }),
          ...(codes ? { permissionCodes: [...codes].sort() } : {}),
        };
      }
    },
    delete: async (id) => {
      calls.delete = [id];
      return fixture.deleteSucceeds ?? true;
    },
  };
  const access: AccessScope = {
    scopeFor: async () => fixture.scope ?? { kind: "all", branchIds: [] },
    permissionsAt: async () =>
      new Set(
        fixture.own ?? [
          "admissions.read",
          "admissions.create",
          "admissions.update",
          "students.read",
        ],
      ),
  };
  const service = createRoleService({
    repository,
    access,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, calls, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const newRole = {
  code: "ADMISSION_CLERK",
  name: "Admission clerk",
  description: null,
  permissionCodes: ["admissions.read", "admissions.create"] as PermissionCode[],
};

describe("role service", () => {
  it("creates a role and audits its permissions", async () => {
    const { service, events } = createService({ existing: null });
    const created = await service.createRole(actorId, newRole, context);
    assert.equal(created.code, "ADMISSION_CLERK");
    assert.equal(events[0]?.action, "ROLE_CREATED");
  });

  it("requires an organization-wide administrator", async () => {
    const { service, calls } = createService({
      existing: null,
      scope: { kind: "assigned", branchIds: ["b1"] },
    });
    await assert.rejects(
      () => service.createRole(actorId, newRole, context),
      hasCode("ROLE_EDIT_REQUIRES_ORGANIZATION_SCOPE"),
    );
    assert.equal(calls.create, undefined);
  });

  it("refuses permissions the actor does not hold", async () => {
    const { service } = createService({ existing: null, own: ["admissions.read"] });
    await assert.rejects(
      () => service.createRole(actorId, newRole, context),
      (error) =>
        hasCode("ROLE_EXCEEDS_OWN_PERMISSIONS")(error) &&
        JSON.stringify((error as { details?: unknown }).details).includes("admissions.create"),
    );
  });

  it("refuses a duplicate code or name", async () => {
    const byCode = createService({ existing: null, conflicts: { code: true, name: false } });
    await assert.rejects(
      () => byCode.service.createRole(actorId, newRole, context),
      hasCode("ROLE_CODE_EXISTS"),
    );
    const byName = createService({ existing: null, conflicts: { code: false, name: true } });
    await assert.rejects(
      () => byName.service.createRole(actorId, newRole, context),
      hasCode("ROLE_NAME_EXISTS"),
    );
  });

  it("updates permissions and records what was added and removed", async () => {
    const { service, events } = createService({ existing: role({ userCount: 3 }) });
    const after = await service.updateRole(
      actorId,
      roleId,
      { permissionCodes: ["admissions.read", "admissions.update"] },
      context,
    );
    assert.deepEqual(after.permissionCodes, ["admissions.read", "admissions.update"]);
    const data = events[0]?.afterData as {
      addedPermissions: string[];
      removedPermissions: string[];
      affectedGrants: number;
    };
    assert.deepEqual(data.addedPermissions, ["admissions.update"]);
    assert.deepEqual(data.removedPermissions, ["admissions.create"]);
    assert.equal(data.affectedGrants, 3);
  });

  it("only checks newly added permissions against the actor's own", async () => {
    // The role already has admissions.create; the actor lacks it but may still remove others.
    const { service, calls } = createService({ own: ["admissions.read"] });
    await service.updateRole(actorId, roleId, { permissionCodes: ["admissions.create"] }, context);
    assert.ok(calls.update);
  });

  it("keeps system roles read-only", async () => {
    const { service, calls } = createService({
      existing: role({ isSystem: true, code: "SYSTEM_ADMIN" }),
    });
    await assert.rejects(
      () => service.updateRole(actorId, roleId, { name: "Renamed" }, context),
      hasCode("ROLE_SYSTEM_LOCKED"),
    );
    await assert.rejects(
      () => service.deleteRole(actorId, roleId, context),
      hasCode("ROLE_SYSTEM_LOCKED"),
    );
    assert.equal(calls.update, undefined);
    assert.equal(calls.delete, undefined);
  });

  it("does not delete a role that users hold", async () => {
    const { service, calls } = createService({ existing: role({ userCount: 2 }) });
    await assert.rejects(
      () => service.deleteRole(actorId, roleId, context),
      hasCode("ROLE_IN_USE"),
    );
    assert.equal(calls.delete, undefined);
  });

  it("reports a role granted between the check and the delete", async () => {
    const { service } = createService({ deleteSucceeds: false });
    await assert.rejects(
      () => service.deleteRole(actorId, roleId, context),
      hasCode("ROLE_IN_USE"),
    );
  });

  it("deletes an unused role and audits it", async () => {
    const { service, events } = createService();
    await service.deleteRole(actorId, roleId, context);
    assert.equal(events[0]?.action, "ROLE_DELETED");
  });

  it("groups the permission catalogue by module", () => {
    const { service } = createService();
    const groups = service.listPermissionGroups();
    const admissions = groups.find((group) => group.module === "admissions");
    assert.ok(
      admissions?.permissions.some((permission) => permission.code === "admissions.approve"),
    );
  });
});

describe("role validation", () => {
  it("upper-cases codes and rejects bad ones", () => {
    const base = { name: "Clerk", permissionCodes: ["admissions.read"] };
    assert.equal(
      createRoleSchema.body.parse({ ...base, code: "admission_clerk" }).code,
      "ADMISSION_CLERK",
    );
    assert.equal(createRoleSchema.body.safeParse({ ...base, code: "1BAD" }).success, false);
    assert.equal(createRoleSchema.body.safeParse({ ...base, code: "HAS SPACE" }).success, false);
  });

  it("accepts only catalogue permission codes", () => {
    assert.equal(
      createRoleSchema.body.safeParse({
        code: "X_ROLE",
        name: "X",
        permissionCodes: ["system.root"],
      }).success,
      false,
    );
    assert.equal(updateRoleSchema.body.safeParse({ permissionCodes: [] }).success, false);
  });
});
