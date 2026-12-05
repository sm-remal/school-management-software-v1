import { prisma } from "../../lib/prisma";
import { isPermissionCode, type PermissionCode } from "./permission-catalogue";

type PermissionRepository = Readonly<{
  findGrantedPermissionCodes(userId: string): Promise<readonly PermissionCode[]>;
}>;

const prismaPermissionRepository: PermissionRepository = {
  async findGrantedPermissionCodes(userId) {
    const roleLinks = await prisma.userRole.findMany({
      where: { userId },
      select: {
        role: {
          select: {
            permissions: {
              select: {
                permission: {
                  select: { code: true },
                },
              },
            },
          },
        },
      },
    });

    const grantedPermissions = new Set<PermissionCode>();

    for (const roleLink of roleLinks) {
      for (const rolePermission of roleLink.role.permissions) {
        const { code } = rolePermission.permission;

        if (isPermissionCode(code)) {
          grantedPermissions.add(code);
        }
      }
    }

    return [...grantedPermissions];
  },
};

export { prismaPermissionRepository };
export type { PermissionRepository };
