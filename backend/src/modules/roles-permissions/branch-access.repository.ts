import { prisma } from "../../lib/prisma";
import type { PermissionCode } from "./permission-catalogue";

type AllBranchScope = Readonly<{
  kind: "all";
  branchIds: readonly [];
}>;

type AssignedBranchScope = Readonly<{
  kind: "assigned";
  branchIds: readonly string[];
}>;

type BranchScope = AllBranchScope | AssignedBranchScope;

type BranchAccessRepository = Readonly<{
  findBranchScope(userId: string, permission: PermissionCode): Promise<BranchScope>;
}>;

const prismaBranchAccessRepository: BranchAccessRepository = {
  async findBranchScope(userId, permission) {
    const roleLinks = await prisma.userRole.findMany({
      where: {
        userId,
        role: {
          permissions: {
            some: {
              permission: { code: permission },
            },
          },
        },
      },
      select: { branchId: true },
    });

    if (roleLinks.some((roleLink) => roleLink.branchId === null)) {
      return { kind: "all", branchIds: [] };
    }

    const roleBranchIds = roleLinks.flatMap((roleLink) =>
      roleLink.branchId === null ? [] : [roleLink.branchId],
    );

    if (roleBranchIds.length === 0) {
      return { kind: "assigned", branchIds: [] };
    }

    // Branch-scoped grants only cover ACTIVE branches: deactivating a branch
    // immediately removes it from every branch-scoped user's access. Global
    // (organization-wide) grants above intentionally keep access so a System
    // Admin can still view and reactivate an inactive branch.
    const assignments = await prisma.userBranch.findMany({
      where: {
        userId,
        branchId: { in: roleBranchIds },
        branch: { status: "ACTIVE" },
      },
      select: { branchId: true },
    });

    return {
      kind: "assigned",
      branchIds: [...new Set(assignments.map((assignment) => assignment.branchId))],
    };
  },
};

// The same rules as findBranchScope for several permissions in two queries,
// for read-only screens (the dashboard) that combine many modules.
const findBranchScopes = async (
  userId: string,
  permissions: readonly PermissionCode[],
): Promise<ReadonlyMap<PermissionCode, BranchScope>> => {
  const roleLinks = await prisma.userRole.findMany({
    where: {
      userId,
      role: { permissions: { some: { permission: { code: { in: [...permissions] } } } } },
    },
    select: {
      branchId: true,
      role: {
        select: {
          permissions: {
            where: { permission: { code: { in: [...permissions] } } },
            select: { permission: { select: { code: true } } },
          },
        },
      },
    },
  });
  const branchIds = [
    ...new Set(roleLinks.flatMap((link) => (link.branchId === null ? [] : [link.branchId]))),
  ];
  const activeAssigned = new Set(
    branchIds.length === 0
      ? []
      : (
          await prisma.userBranch.findMany({
            where: { userId, branchId: { in: branchIds }, branch: { status: "ACTIVE" } },
            select: { branchId: true },
          })
        ).map((assignment) => assignment.branchId),
  );

  return new Map(
    permissions.map((permission): [PermissionCode, BranchScope] => {
      const links = roleLinks.filter((link) =>
        link.role.permissions.some((entry) => entry.permission.code === permission),
      );
      if (links.some((link) => link.branchId === null)) {
        return [permission, { kind: "all", branchIds: [] }];
      }
      return [
        permission,
        {
          kind: "assigned",
          branchIds: [
            ...new Set(
              links.flatMap((link) =>
                link.branchId !== null && activeAssigned.has(link.branchId) ? [link.branchId] : [],
              ),
            ),
          ],
        },
      ];
    }),
  );
};

export { findBranchScopes, prismaBranchAccessRepository };
export type { BranchAccessRepository, BranchScope };
