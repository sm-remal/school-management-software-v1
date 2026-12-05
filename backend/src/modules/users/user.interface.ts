import type { BranchScope } from "../roles-permissions/branch-access.repository";
import type { PermissionCode } from "../roles-permissions/permission-catalogue";

type UserStatus = "ACTIVE" | "INVITED" | "SUSPENDED" | "DISABLED";

type UserBranchLink = Readonly<{ id: string; code: string; name: string; isDefault: boolean }>;

type UserRoleGrant = Readonly<{
  id: string;
  roleId: string;
  roleCode: string;
  roleName: string;
  // null = organization-wide (global) grant
  branchId: string | null;
  branchName: string | null;
}>;

type UserRecord = Readonly<{
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  lockedUntil: Date | null;
  createdAt: Date;
  branches: readonly UserBranchLink[];
  roles: readonly UserRoleGrant[];
  employee: Readonly<{ id: string; employeeNo: string; fullName: string; branchId: string }> | null;
}>;

type UserListFilters = Readonly<{
  page: number;
  pageSize: number;
  search?: string | undefined;
  status?: UserStatus | undefined;
  branchId?: string | undefined;
}>;

type RoleSummary = Readonly<{
  id: string;
  code: string;
  name: string;
  description: string | null;
  permissionCodes: readonly string[];
}>;

type CreateUserInput = Readonly<{
  name: string;
  email: string | null;
  phone: string | null;
  branchIds: readonly string[];
  defaultBranchId?: string | undefined;
  employeeId?: string | null | undefined;
}>;

type UpdateUserInput = Readonly<{
  name?: string | undefined;
  email?: string | null | undefined;
  phone?: string | null | undefined;
}>;

type NewUserData = Readonly<{
  name: string;
  email: string | null;
  phone: string | null;
  passwordHash: string;
}>;

type BranchRef = Readonly<{ id: string; status: string }>;
type EmployeeRef = Readonly<{
  id: string;
  branchId: string;
  userId: string | null;
  status: string;
}>;
type GrantRef = Readonly<{ id: string; userId: string; roleId: string; branchId: string | null }>;
type LinkableEmployee = Readonly<{
  id: string;
  employeeNo: string;
  fullName: string;
  employeeType: string;
}>;

type UserRepository = Readonly<{
  findMany(
    filters: UserListFilters,
    visibleBranchIds: readonly string[] | null,
  ): Promise<{ items: readonly UserRecord[]; total: number }>;
  findById(userId: string): Promise<UserRecord | null>;
  findIdentityConflicts(
    email: string | null,
    phone: string | null,
    excludeUserId: string | null,
  ): Promise<Readonly<{ email: boolean; phone: boolean }>>;
  create(
    data: NewUserData,
    branchIds: readonly string[],
    defaultBranchId: string,
    employeeId: string | null,
  ): Promise<string>;
  updateProfile(userId: string, data: UpdateUserInput): Promise<void>;
  // Changing away from ACTIVE also revokes every session of the user.
  setStatus(userId: string, status: UserStatus, at: Date): Promise<void>;
  // Stores a temporary password, forces a change at next sign-in, clears any
  // lockout, and revokes every session.
  setTemporaryPassword(userId: string, passwordHash: string, at: Date): Promise<void>;
  findBranches(branchIds: readonly string[]): Promise<readonly BranchRef[]>;
  replaceBranches(
    userId: string,
    addBranchIds: readonly string[],
    removeBranchIds: readonly string[],
    defaultBranchId: string,
  ): Promise<void>;
  listRoles(): Promise<readonly RoleSummary[]>;
  findRole(roleId: string): Promise<RoleSummary | null>;
  grantRole(userId: string, roleId: string, branchId: string | null): Promise<void>;
  findGrant(grantId: string): Promise<GrantRef | null>;
  revokeGrant(grantId: string): Promise<void>;
  findEmployee(employeeId: string): Promise<EmployeeRef | null>;
  linkEmployee(userId: string, employeeId: string | null): Promise<void>;
  listLinkableEmployees(branchId: string, search?: string): Promise<readonly LinkableEmployee[]>;
}>;

// How far the signed-in user's own permissions reach. Kept separate from the
// repository so the escalation rules can be tested with plain fakes.
type AccessScope = Readonly<{
  scopeFor(actorId: string, permission: PermissionCode): Promise<BranchScope>;
  // Permissions the actor holds that apply at one branch (global grants plus
  // grants for that branch), or globally when branchId is null.
  permissionsAt(actorId: string, branchId: string | null): Promise<ReadonlySet<string>>;
}>;

type UserAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type {
  AccessScope,
  BranchRef,
  CreateUserInput,
  EmployeeRef,
  GrantRef,
  LinkableEmployee,
  NewUserData,
  RoleSummary,
  UpdateUserInput,
  UserAuditContext,
  UserBranchLink,
  UserListFilters,
  UserRecord,
  UserRepository,
  UserRoleGrant,
  UserStatus,
};
