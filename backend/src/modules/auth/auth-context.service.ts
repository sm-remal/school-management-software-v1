import { prisma } from "../../lib/prisma";
import { isPermissionCode, type PermissionCode } from "../roles-permissions/permission-catalogue";
import { responseMessages } from "../../utility/responseMessages";
import { AppError } from "../../utility/AppError";
import type { CurrentUserAuthorizationContext } from "./auth.interface";

type CurrentUserAuthorizationContextRepository = Readonly<{
  findByUserId(userId: string): Promise<CurrentUserAuthorizationContext | null>;
}>;

const prismaCurrentUserAuthorizationContextRepository: CurrentUserAuthorizationContextRepository = {
  async findByUserId(userId) {
    const user = await prisma.user.findFirst({
      where: { id: userId, status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        mustChangePassword: true,
        branchLinks: {
          where: { branch: { status: "ACTIVE" } },
          select: {
            isDefault: true,
            branch: { select: { id: true, code: true, name: true } },
          },
        },
        roleLinks: {
          select: {
            branchId: true,
            role: {
              select: {
                permissions: {
                  select: { permission: { select: { code: true } } },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      return null;
    }

    const permissionCodes = new Set<PermissionCode>();
    const globalPermissionCodes = new Set<PermissionCode>();
    for (const roleLink of user.roleLinks) {
      for (const rolePermission of roleLink.role.permissions) {
        const { code } = rolePermission.permission;
        if (isPermissionCode(code)) {
          permissionCodes.add(code);
          if (roleLink.branchId === null) {
            globalPermissionCodes.add(code);
          }
        }
      }
    }

    return {
      user: {
        id: user.id,
        name: user.name,
        mustChangePassword: user.mustChangePassword,
      },
      permissionCodes: [...permissionCodes].sort(),
      globalPermissionCodes: [...globalPermissionCodes].sort(),
      assignedBranches: user.branchLinks
        .map(({ branch, isDefault }) => ({ ...branch, isDefault }))
        .sort((left, right) => {
          if (left.isDefault !== right.isDefault) {
            return left.isDefault ? -1 : 1;
          }

          return left.name.localeCompare(right.name);
        }),
    };
  },
};

const currentUserContextUnavailableError = (): AppError =>
  new AppError(401, responseMessages.sessionInvalid, { code: "SESSION_INVALID" });

const getCurrentUserAuthorizationContext = async (
  userId: string,
  options: Readonly<{ repository?: CurrentUserAuthorizationContextRepository }> = {},
): Promise<CurrentUserAuthorizationContext> => {
  const repository = options.repository ?? prismaCurrentUserAuthorizationContextRepository;
  const context = await repository.findByUserId(userId);

  if (!context) {
    throw currentUserContextUnavailableError();
  }

  return context;
};

export { getCurrentUserAuthorizationContext, prismaCurrentUserAuthorizationContextRepository };
export type { CurrentUserAuthorizationContextRepository };
