type RoleRecord = Readonly<{
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissionCodes: readonly string[];
  // Number of user role grants (one user can hold a role in several branches).
  userCount: number;
}>;

type PermissionGroup = Readonly<{
  module: string;
  permissions: readonly Readonly<{ code: string; action: string; description: string }>[];
}>;

type CreateRoleInput = Readonly<{
  code: string;
  name: string;
  description: string | null;
  permissionCodes: readonly string[];
}>;

type UpdateRoleInput = Readonly<{
  name: string;
  description: string | null;
  permissionCodes: readonly string[];
}>;

// Column order of the permission matrix.
const actionOrder = ["read", "create", "update", "deactivate", "approve", "publish", "assign", "revoke"] as const;

const moduleLabels: Readonly<Record<string, string>> = {
  users: "Users",
  "roles-permissions": "Roles & permissions",
  branches: "Branches",
  "academic-setup": "Academic setup",
  employees: "Employees",
  admissions: "Admissions",
  students: "Students",
  "system-settings": "System settings",
  "audit-logs": "Audit logs",
  dashboard: "Dashboard",
  notices: "Notices",
  exams: "Exams",
  marks: "Marks",
  results: "Results",
};

export { actionOrder, moduleLabels };
export type { CreateRoleInput, PermissionGroup, RoleRecord, UpdateRoleInput };
