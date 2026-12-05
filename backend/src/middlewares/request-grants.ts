import type { Response } from "express";
import { prisma } from "../lib/prisma";
import type { BranchScope } from "../modules/roles-permissions/branch-access.repository";
import {
  isPermissionCode,
  type PermissionCode,
} from "../modules/roles-permissions/permission-catalogue";

// Everything one request needs to authorize: the user's role grants with their
// permission codes, and the user's ACTIVE branch assignments. Loaded once per
// request in a single query (performance review 13.5) instead of one query in
// `authorize` and one or two in `requireBranchAccess`. The rules are the same
// as prismaPermissionRepository and prismaBranchAccessRepository.

type UserGrants = Readonly<{
  codes: ReadonlySet<PermissionCode>;
  scopeFor(permission: PermissionCode): BranchScope;
}>;

type GrantLink = Readonly<{ branchId: string | null; codes: readonly string[] }>;

// Pure: builds the grants from role links and active branch assignments.
const grantsFrom = (
  links: readonly GrantLink[],
  activeBranchIds: ReadonlySet<string>,
): UserGrants => {
  const codes = new Set<PermissionCode>();
  for (const link of links) {
    for (const code of link.codes) if (isPermissionCode(code)) codes.add(code);
  }
  return {
    codes,
    scopeFor(permission) {
      const withPermission = links.filter((link) => link.codes.includes(permission));
      if (withPermission.some((link) => link.branchId === null)) {
        return { kind: "all", branchIds: [] };
      }
      // Branch-scoped grants only cover branches the user is assigned to and
      // that are ACTIVE (same rule as findBranchScope).
      const branchIds = new Set(
        withPermission.flatMap((link) =>
          link.branchId !== null && activeBranchIds.has(link.branchId) ? [link.branchId] : [],
        ),
      );
      return { kind: "assigned", branchIds: [...branchIds] };
    },
  };
};

const loadUserGrants = async (userId: string): Promise<UserGrants> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      roleLinks: {
        select: {
          branchId: true,
          role: { select: { permissions: { select: { permission: { select: { code: true } } } } } },
        },
      },
      branchLinks: { where: { branch: { status: "ACTIVE" } }, select: { branchId: true } },
    },
  });
  return grantsFrom(
    (user?.roleLinks ?? []).map((link) => ({
      branchId: link.branchId,
      codes: link.role.permissions.map((entry) => entry.permission.code),
    })),
    new Set((user?.branchLinks ?? []).map((link) => link.branchId)),
  );
};

// The request's grants, loaded at most once. `authenticate` starts loading
// them alongside the session check so later middleware usually waits for
// nothing.
const requestGrants = (response: Response, userId: string): Promise<UserGrants> => {
  const cached = response.locals.userGrants;
  if (cached && cached.userId === userId) return cached.promise;
  const promise = loadUserGrants(userId);
  response.locals.userGrants = { userId, promise };
  return promise;
};

export { grantsFrom, loadUserGrants, requestGrants };
export type { GrantLink, UserGrants };
