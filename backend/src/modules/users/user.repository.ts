import type { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { prismaBranchAccessRepository } from "../roles-permissions/branch-access.repository";
import type { AccessScope, UserRecord, UserRepository } from "./user.interface";

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const userSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  status: true,
  mustChangePassword: true,
  lastLoginAt: true,
  lockedUntil: true,
  createdAt: true,
  branchLinks: {
    select: { isDefault: true, branch: { select: { id: true, code: true, name: true } } },
    orderBy: { branch: { name: "asc" as const } },
  },
  roleLinks: {
    select: {
      id: true,
      branchId: true,
      role: { select: { id: true, code: true, name: true } },
      branch: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" as const },
  },
  employee: { select: { id: true, employeeNo: true, fullName: true, branchId: true } },
} as const;

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

const toRecord = (row: UserRow): UserRecord => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  status: row.status,
  mustChangePassword: row.mustChangePassword,
  lastLoginAt: row.lastLoginAt,
  lockedUntil: row.lockedUntil,
  createdAt: row.createdAt,
  branches: row.branchLinks.map((link) => ({ ...link.branch, isDefault: link.isDefault })),
  roles: row.roleLinks.map((link) => ({
    id: link.id,
    roleId: link.role.id,
    roleCode: link.role.code,
    roleName: link.role.name,
    branchId: link.branchId,
    branchName: link.branch?.name ?? null,
  })),
  employee: row.employee,
});

const prismaUserRepository: UserRepository = {
  async findMany(filters, visibleBranchIds) {
    const branchFilter: Prisma.UserWhereInput[] = [];
    if (visibleBranchIds) {
      branchFilter.push({ branchLinks: { some: { branchId: { in: [...visibleBranchIds] } } } });
    }
    if (filters.branchId) {
      branchFilter.push({ branchLinks: { some: { branchId: filters.branchId } } });
    }
    const where: Prisma.UserWhereInput = {
      AND: [
        ...branchFilter,
        ...(filters.status ? [{ status: filters.status }] : []),
        ...(filters.search
          ? [
              {
                OR: [
                  { name: { contains: filters.search, mode: "insensitive" as const } },
                  { email: { contains: filters.search, mode: "insensitive" as const } },
                  { phone: { contains: filters.search } },
                ],
              },
            ]
          : []),
      ],
    };
    // Count and page in parallel (one round trip); a list needs no transaction.
    const [total, rows] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: userSelect,
        orderBy: [{ name: "asc" }],
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
    ]);
    return { total, items: rows.map(toRecord) };
  },
  async findById(userId) {
    const row = await prisma.user.findUnique({ where: { id: userId }, select: userSelect });
    return row ? toRecord(row) : null;
  },
  async findIdentityConflicts(email, phone, excludeUserId) {
    const exclude = excludeUserId ? { id: { not: excludeUserId } } : {};
    const [byEmail, byPhone] = await Promise.all([
      email ? prisma.user.findFirst({ where: { email, ...exclude }, select: { id: true } }) : null,
      phone ? prisma.user.findFirst({ where: { phone, ...exclude }, select: { id: true } }) : null,
    ]);
    return { email: byEmail !== null, phone: byPhone !== null };
  },
  async create(data, branchIds, defaultBranchId, employeeId) {
    return prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: { ...data, status: "ACTIVE", mustChangePassword: true },
        select: { id: true },
      });
      await transaction.userBranch.createMany({
        data: branchIds.map((branchId) => ({
          userId: user.id,
          branchId,
          isDefault: branchId === defaultBranchId,
        })),
      });
      if (employeeId) {
        await transaction.employee.update({ where: { id: employeeId }, data: { userId: user.id } });
      }
      return user.id;
    }, transactionOptions);
  },
  async updateProfile(userId, data) {
    await prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.name === undefined ? {} : { name: data.name }),
        ...(data.email === undefined ? {} : { email: data.email }),
        ...(data.phone === undefined ? {} : { phone: data.phone }),
      },
    });
  },
  async setStatus(userId, status, at) {
    await prisma.$transaction(async (transaction) => {
      await transaction.user.update({ where: { id: userId }, data: { status } });
      if (status !== "ACTIVE") {
        await transaction.authSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: at },
        });
      }
    }, transactionOptions);
  },
  async setTemporaryPassword(userId, passwordHash, at) {
    await prisma.$transaction(async (transaction) => {
      await transaction.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          passwordChangedAt: at,
          mustChangePassword: true,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      await transaction.authSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: at },
      });
    }, transactionOptions);
  },
  async findBranches(branchIds) {
    return prisma.branch.findMany({
      where: { id: { in: [...branchIds] } },
      select: { id: true, status: true },
    });
  },
  async replaceBranches(userId, addBranchIds, removeBranchIds, defaultBranchId) {
    await prisma.$transaction(async (transaction) => {
      // Clear the default first: one default per user is a unique index.
      await transaction.userBranch.updateMany({ where: { userId }, data: { isDefault: false } });
      if (removeBranchIds.length > 0) {
        await transaction.userBranch.deleteMany({
          where: { userId, branchId: { in: [...removeBranchIds] } },
        });
      }
      if (addBranchIds.length > 0) {
        await transaction.userBranch.createMany({
          data: addBranchIds.map((branchId) => ({ userId, branchId, isDefault: false })),
        });
      }
      await transaction.userBranch.update({
        where: { userId_branchId: { userId, branchId: defaultBranchId } },
        data: { isDefault: true },
      });
    }, transactionOptions);
  },
  async listRoles() {
    const roles = await prisma.role.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        permissions: { select: { permission: { select: { code: true } } } },
      },
      orderBy: { name: "asc" },
    });
    return roles.map(({ permissions, ...role }) => ({
      ...role,
      permissionCodes: permissions.map((entry) => entry.permission.code).sort(),
    }));
  },
  async findRole(roleId) {
    const role = await prisma.role.findUnique({
      where: { id: roleId },
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        permissions: { select: { permission: { select: { code: true } } } },
      },
    });
    if (!role) return null;
    const { permissions, ...rest } = role;
    return { ...rest, permissionCodes: permissions.map((entry) => entry.permission.code).sort() };
  },
  async grantRole(userId, roleId, branchId) {
    await prisma.userRole.create({ data: { userId, roleId, branchId } });
  },
  async findGrant(grantId) {
    return prisma.userRole.findUnique({
      where: { id: grantId },
      select: { id: true, userId: true, roleId: true, branchId: true },
    });
  },
  async revokeGrant(grantId) {
    await prisma.userRole.delete({ where: { id: grantId } });
  },
  async findEmployee(employeeId) {
    return prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, branchId: true, userId: true, status: true },
    });
  },
  async linkEmployee(userId, employeeId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.employee.updateMany({ where: { userId }, data: { userId: null } });
      if (employeeId) {
        await transaction.employee.update({ where: { id: employeeId }, data: { userId } });
      }
    }, transactionOptions);
  },
  async listLinkableEmployees(branchId, search) {
    return prisma.employee.findMany({
      where: {
        branchId,
        userId: null,
        status: "ACTIVE",
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: "insensitive" } },
                { employeeNo: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      select: { id: true, employeeNo: true, fullName: true, employeeType: true },
      orderBy: [{ fullName: "asc" }],
      take: 50,
    });
  },
};

const prismaAccessScope: AccessScope = {
  scopeFor: (actorId, permission) =>
    prismaBranchAccessRepository.findBranchScope(actorId, permission),
  async permissionsAt(actorId, branchId) {
    const grants = await prisma.userRole.findMany({
      where: {
        userId: actorId,
        OR: [{ branchId: null }, ...(branchId ? [{ branchId }] : [])],
      },
      select: {
        role: { select: { permissions: { select: { permission: { select: { code: true } } } } } },
      },
    });
    return new Set(
      grants.flatMap((grant) => grant.role.permissions.map((entry) => entry.permission.code)),
    );
  },
};

export { prismaAccessScope, prismaUserRepository };
