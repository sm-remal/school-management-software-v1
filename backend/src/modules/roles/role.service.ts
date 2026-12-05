import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import {
  getPermissionDefinition,
  type PermissionCode,
  permissionCatalogue,
} from "../roles-permissions/permission-catalogue";
import type { AccessScope } from "../users/user.interface";
import { prismaAccessScope } from "../users/user.repository";
import type { AuditContext, RoleRecord, RoleRepository, RoleWrite } from "./role.interface";

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const roleSelect = {
  id: true,
  code: true,
  name: true,
  description: true,
  isSystem: true,
  permissions: { select: { permission: { select: { code: true } } } },
  _count: { select: { users: true } },
} as const;

type RoleRow = Prisma.RoleGetPayload<{ select: typeof roleSelect }>;

const toRecord = ({ permissions, _count, ...role }: RoleRow): RoleRecord => ({
  ...role,
  permissionCodes: permissions.map((entry) => entry.permission.code).sort(),
  userCount: _count.users,
});

// Permission rows are seeded from the catalogue; upserting here keeps a role
// editable even when the catalogue gained codes after the last seed run.
const permissionIds = async (
  transaction: Prisma.TransactionClient,
  codes: readonly PermissionCode[],
): Promise<string[]> => {
  const ids: string[] = [];
  for (const code of codes) {
    const definition = getPermissionDefinition(code);
    const permission = await transaction.permission.upsert({
      where: { code },
      create: {
        code,
        module: definition.module,
        action: definition.action,
        description: definition.description,
      },
      update: {},
      select: { id: true },
    });
    ids.push(permission.id);
  }
  return ids;
};

const prismaRoleRepository: RoleRepository = {
  async findMany() {
    const rows = await prisma.role.findMany({ select: roleSelect, orderBy: { name: "asc" } });
    return rows.map(toRecord);
  },
  async findById(roleId) {
    const row = await prisma.role.findUnique({ where: { id: roleId }, select: roleSelect });
    return row ? toRecord(row) : null;
  },
  async findConflicts(code, name, excludeRoleId) {
    const exclude = excludeRoleId ? { id: { not: excludeRoleId } } : {};
    const [byCode, byName] = await Promise.all([
      code ? prisma.role.findFirst({ where: { code, ...exclude }, select: { id: true } }) : null,
      name
        ? prisma.role.findFirst({
            where: { name: { equals: name, mode: "insensitive" }, ...exclude },
            select: { id: true },
          })
        : null,
    ]);
    return { code: byCode !== null, name: byName !== null };
  },
  async create(role) {
    return prisma.$transaction(async (transaction) => {
      const created = await transaction.role.create({
        data: { code: role.code, name: role.name, description: role.description, isSystem: false },
        select: { id: true },
      });
      const ids = await permissionIds(transaction, role.permissionCodes);
      await transaction.rolePermission.createMany({
        data: ids.map((permissionId) => ({ roleId: created.id, permissionId })),
      });
      return created.id;
    }, transactionOptions);
  },
  async update(roleId, fields, permissionCodes) {
    await prisma.$transaction(async (transaction) => {
      if (fields.name !== undefined || fields.description !== undefined) {
        await transaction.role.update({ where: { id: roleId }, data: fields });
      }
      if (permissionCodes) {
        const ids = await permissionIds(transaction, permissionCodes);
        await transaction.rolePermission.deleteMany({
          where: { roleId, permissionId: { notIn: ids } },
        });
        await transaction.rolePermission.createMany({
          data: ids.map((permissionId) => ({ roleId, permissionId })),
          skipDuplicates: true,
        });
      }
    }, transactionOptions);
  },
  // UserRole -> Role cascades on delete, so a plain delete would silently remove
  // grants. The condition makes "only if unused" part of the same statement.
  async delete(roleId) {
    const result = await prisma.role.deleteMany({ where: { id: roleId, users: { none: {} } } });
    return result.count === 1;
  },
};

const roleNotFound = () =>
  new AppError(404, "The requested role was not found", { code: "ROLE_NOT_FOUND" });
const organizationScopeRequired = () =>
  new AppError(
    403,
    "Roles apply to the whole organization; only an organization-wide administrator can change them",
    {
      code: "ROLE_EDIT_REQUIRES_ORGANIZATION_SCOPE",
    },
  );
const systemRoleLocked = () =>
  new AppError(
    409,
    "System roles are managed by the bootstrap configuration and cannot be changed here",
    {
      code: "ROLE_SYSTEM_LOCKED",
    },
  );
const exceedsOwnPermissions = (missing: readonly string[]) =>
  new AppError(403, "A role cannot contain permissions you do not hold yourself", {
    code: "ROLE_EXCEEDS_OWN_PERMISSIONS",
    details: { missingPermissions: missing },
  });
const roleInUse = (userCount: number) =>
  new AppError(409, `This role is given to ${userCount} user grant(s); remove it from them first`, {
    code: "ROLE_IN_USE",
    details: { userCount },
  });
const codeExists = () =>
  new AppError(409, "Another role already uses this code", { code: "ROLE_CODE_EXISTS" });
const nameExists = () =>
  new AppError(409, "Another role already uses this name", { code: "ROLE_NAME_EXISTS" });

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

type RoleServiceOptions = Readonly<{
  repository?: RoleRepository;
  access?: AccessScope;
  audit?: AuditServiceOptions;
}>;

// The catalogue grouped by module, for the permission matrix in the editor.
const permissionGroups = () => {
  const groups = new Map<string, { code: string; action: string; description: string }[]>();
  for (const permission of permissionCatalogue) {
    const list = groups.get(permission.module) ?? [];
    list.push({
      code: permission.code,
      action: permission.action,
      description: permission.description,
    });
    groups.set(permission.module, list);
  }
  return [...groups].map(([module, permissions]) => ({ module, permissions }));
};

const createRoleService = (options: RoleServiceOptions = {}) => {
  const repository = options.repository ?? prismaRoleRepository;
  const access = options.access ?? prismaAccessScope;

  const audit = (
    action: string,
    roleId: string,
    context: AuditContext,
    data: Readonly<{ beforeData?: object; afterData?: object }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "roles-permissions",
        branchId: null,
        entityType: "Role",
        entityId: roleId,
        ...(data.beforeData ? { beforeData: { ...data.beforeData } } : {}),
        ...(data.afterData ? { afterData: { ...data.afterData } } : {}),
      },
      options.audit,
    );

  const assertOrganizationScope = async (actorId: string, permission: PermissionCode) => {
    const scope = await access.scopeFor(actorId, permission);
    if (scope.kind !== "all") throw organizationScopeRequired();
  };

  const assertWithinOwnPermissions = async (actorId: string, codes: readonly string[]) => {
    const own = await access.permissionsAt(actorId, null);
    const missing = codes.filter((code) => !own.has(code));
    if (missing.length > 0) throw exceedsOwnPermissions(missing);
  };

  const assertNamesFree = async (
    code: string | null,
    name: string | null,
    excludeRoleId: string | null,
  ) => {
    const conflicts = await repository.findConflicts(code, name, excludeRoleId);
    if (conflicts.code) throw codeExists();
    if (conflicts.name) throw nameExists();
  };

  const loadEditable = async (roleId: string): Promise<RoleRecord> => {
    const role = await repository.findById(roleId);
    if (!role) throw roleNotFound();
    if (role.isSystem) throw systemRoleLocked();
    return role;
  };

  const createRole = async (actorId: string, input: RoleWrite, context: AuditContext) => {
    await assertOrganizationScope(actorId, "roles-permissions.create");
    await assertWithinOwnPermissions(actorId, input.permissionCodes);
    await assertNamesFree(input.code, input.name, null);
    let roleId: string;
    try {
      roleId = await repository.create(input);
    } catch (error) {
      if (isUniqueConstraintError(error)) await assertNamesFree(input.code, input.name, null);
      throw error;
    }
    const role = await repository.findById(roleId);
    if (!role) throw roleNotFound();
    await audit("ROLE_CREATED", roleId, context, {
      afterData: { code: role.code, name: role.name, permissionCodes: role.permissionCodes },
    });
    return role;
  };

  const updateRole = async (
    actorId: string,
    roleId: string,
    input: Readonly<{
      name?: string | undefined;
      description?: string | null | undefined;
      permissionCodes?: readonly PermissionCode[] | undefined;
    }>,
    context: AuditContext,
  ) => {
    await assertOrganizationScope(actorId, "roles-permissions.update");
    const before = await loadEditable(roleId);
    if (input.permissionCodes) {
      // Only newly added permissions need to be held; removing is always allowed.
      const added = input.permissionCodes.filter((code) => !before.permissionCodes.includes(code));
      await assertWithinOwnPermissions(actorId, added);
    }
    if (input.name !== undefined) await assertNamesFree(null, input.name, roleId);

    try {
      await repository.update(
        roleId,
        {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.description === undefined ? {} : { description: input.description }),
        },
        input.permissionCodes ?? null,
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) await assertNamesFree(null, input.name ?? null, roleId);
      throw error;
    }
    const after = await repository.findById(roleId);
    if (!after) throw roleNotFound();
    await audit("ROLE_UPDATED", roleId, context, {
      beforeData: { name: before.name },
      afterData: {
        name: after.name,
        addedPermissions: after.permissionCodes.filter(
          (code) => !before.permissionCodes.includes(code),
        ),
        removedPermissions: before.permissionCodes.filter(
          (code) => !after.permissionCodes.includes(code),
        ),
        affectedGrants: after.userCount,
      },
    });
    return after;
  };

  const deleteRole = async (actorId: string, roleId: string, context: AuditContext) => {
    await assertOrganizationScope(actorId, "roles-permissions.update");
    const role = await loadEditable(roleId);
    if (role.userCount > 0) throw roleInUse(role.userCount);
    // Granted to someone between the check and the delete: nothing is removed.
    if (!(await repository.delete(roleId))) throw roleInUse(1);
    await audit("ROLE_DELETED", roleId, context, {
      beforeData: { code: role.code, name: role.name, permissionCodes: role.permissionCodes },
    });
  };

  return {
    createRole,
    deleteRole,
    listPermissionGroups: permissionGroups,
    listRoles: () => repository.findMany(),
    updateRole,
  };
};

const roleService = createRoleService();

export type { RoleServiceOptions };
export { createRoleService, prismaRoleRepository, roleService };
