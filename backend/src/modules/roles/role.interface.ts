import type { PermissionCode } from "../roles-permissions/permission-catalogue";

// Role editor types. See docs/ROLE_MANAGEMENT.md.

type RoleRecord = Readonly<{
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissionCodes: readonly string[];
  userCount: number;
}>;

type RoleWrite = Readonly<{
  code: string;
  name: string;
  description: string | null;
  permissionCodes: readonly PermissionCode[];
}>;

type RoleRepository = Readonly<{
  findMany(): Promise<readonly RoleRecord[]>;
  findById(roleId: string): Promise<RoleRecord | null>;
  findConflicts(
    code: string | null,
    name: string | null,
    excludeRoleId: string | null,
  ): Promise<Readonly<{ code: boolean; name: boolean }>>;
  create(role: RoleWrite): Promise<string>;
  update(
    roleId: string,
    fields: Readonly<{ name?: string; description?: string | null }>,
    permissionCodes: readonly PermissionCode[] | null,
  ): Promise<void>;
  // Deletes only when no user holds the role; returns false otherwise.
  delete(roleId: string): Promise<boolean>;
}>;

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type { AuditContext, RoleRecord, RoleRepository, RoleWrite };
