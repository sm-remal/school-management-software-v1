type UserStatus = "ACTIVE" | "INVITED" | "SUSPENDED" | "DISABLED";

type UserBranchLink = Readonly<{ id: string; code: string; name: string; isDefault: boolean }>;

type UserRoleGrant = Readonly<{
  id: string;
  roleId: string;
  roleCode: string;
  roleName: string;
  branchId: string | null;
  branchName: string | null;
}>;

type ManagedUser = Readonly<{
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  createdAt: string;
  branches: readonly UserBranchLink[];
  roles: readonly UserRoleGrant[];
  employee: Readonly<{ id: string; employeeNo: string; fullName: string; branchId: string }> | null;
}>;

type RoleOption = Readonly<{
  id: string;
  code: string;
  name: string;
  description: string | null;
  permissionCodes: readonly string[];
}>;

type LinkableEmployee = Readonly<{
  id: string;
  employeeNo: string;
  fullName: string;
  employeeType: string;
}>;

type UserListParams = Readonly<{
  page: number;
  pageSize: number;
  search?: string;
  status?: UserStatus;
  branchId?: string;
}>;

type CreateUserInput = Readonly<{
  name: string;
  email: string | null;
  phone: string | null;
  branchIds: readonly string[];
  defaultBranchId: string;
  employeeId: string | null;
}>;

type UpdateUserInput = Readonly<{ name: string; email: string | null; phone: string | null }>;

const statusLabels: Readonly<Record<UserStatus, string>> = {
  ACTIVE: "Active",
  INVITED: "Invited",
  SUSPENDED: "Suspended",
  DISABLED: "Disabled",
};

export { statusLabels };
export type {
  CreateUserInput,
  LinkableEmployee,
  ManagedUser,
  RoleOption,
  UpdateUserInput,
  UserBranchLink,
  UserListParams,
  UserRoleGrant,
  UserStatus,
};
