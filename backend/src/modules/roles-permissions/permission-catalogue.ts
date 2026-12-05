const permissionModules = [
  "users",
  "roles-permissions",
  "branches",
  "academic-setup",
  "employees",
  "admissions",
  "students",
  "calendar",
  "attendance",
  "staff-attendance",
  "leave",
  "student-leave",
  "academic-content",
  "notices",
  "exams",
  "marks",
  "results",
  "fees",
  "payroll",
  "accounting",
  "communication",
  "system-settings",
  "audit-logs",
  "dashboard",
] as const;

const permissionActions = [
  "read",
  "create",
  "update",
  "deactivate",
  "assign",
  "revoke",
  "approve",
  "publish",
] as const;

type PermissionModule = (typeof permissionModules)[number];
type PermissionAction = (typeof permissionActions)[number];

type PermissionDefinition<
  TModule extends PermissionModule = PermissionModule,
  TAction extends PermissionAction = PermissionAction,
> = Readonly<{
  code: `${TModule}.${TAction}`;
  module: TModule;
  action: TAction;
  description: string;
}>;

const definePermission = <
  const TModule extends PermissionModule,
  const TAction extends PermissionAction,
>(
  module: TModule,
  action: TAction,
  description: string,
): PermissionDefinition<TModule, TAction> =>
  Object.freeze({
    code: `${module}.${action}`,
    module,
    action,
    description,
  });

const permissionCatalogue = Object.freeze([
  definePermission("users", "read", "View user accounts within the authorized scope"),
  definePermission("users", "create", "Create user accounts within the authorized scope"),
  definePermission("users", "update", "Update user accounts within the authorized scope"),
  definePermission("users", "deactivate", "Deactivate user accounts within the authorized scope"),

  definePermission("roles-permissions", "read", "View roles and permission definitions"),
  definePermission("roles-permissions", "create", "Create roles within the authorized scope"),
  definePermission("roles-permissions", "update", "Update roles within the authorized scope"),
  definePermission("roles-permissions", "assign", "Assign roles and permissions"),
  definePermission("roles-permissions", "revoke", "Revoke roles and permissions"),

  definePermission("branches", "read", "View branches within the authorized scope"),
  definePermission("branches", "create", "Create branches"),
  definePermission("branches", "update", "Update branch details"),
  definePermission("branches", "deactivate", "Deactivate branches"),
  definePermission("branches", "assign", "Assign users to branches"),
  definePermission("branches", "revoke", "Revoke user branch assignments"),

  definePermission(
    "academic-setup",
    "read",
    "View academic setup within the authorized branch scope",
  ),

  definePermission(
    "academic-setup",
    "create",
    "Create academic setup within the authorized branch scope",
  ),
  definePermission(
    "academic-setup",
    "update",
    "Update academic setup within the authorized branch scope",
  ),
  definePermission(
    "academic-setup",
    "deactivate",
    "Deactivate academic setup within the authorized branch scope",
  ),

  definePermission(
    "employees",
    "read",
    "View staff master data within the authorized branch scope",
  ),
  definePermission(
    "employees",
    "create",
    "Create staff master data within the authorized branch scope",
  ),
  definePermission(
    "employees",
    "update",
    "Update staff master data within the authorized branch scope",
  ),
  definePermission(
    "employees",
    "deactivate",
    "Deactivate staff master data within the authorized branch scope",
  ),

  definePermission(
    "admissions",
    "read",
    "View admission applications within the authorized branch scope",
  ),
  definePermission(
    "admissions",
    "create",
    "Create admission applications within the authorized branch scope",
  ),
  definePermission(
    "admissions",
    "update",
    "Update or cancel admission applications within the authorized branch scope",
  ),
  definePermission(
    "admissions",
    "approve",
    "Approve or reject admission applications within the authorized branch scope",
  ),

  definePermission("students", "read", "View student records within the authorized branch scope"),
  definePermission(
    "students",
    "create",
    "Enroll approved applicants as students within the authorized branch scope",
  ),
  definePermission(
    "students",
    "update",
    "Update student profiles, guardians, and enrollment within the authorized branch scope",
  ),
  definePermission(
    "students",
    "approve",
    "Issue transfer certificates, approve a transfer out of the branch, and accept or reject one into it",
  ),

  definePermission("calendar", "read", "View the holiday calendar"),
  definePermission("calendar", "create", "Add organization-wide holidays"),
  definePermission("calendar", "update", "Change organization-wide holidays"),
  definePermission("calendar", "deactivate", "Deactivate organization-wide holidays"),

  definePermission(
    "attendance",
    "read",
    "View student attendance within the authorized branch scope",
  ),
  definePermission(
    "attendance",
    "create",
    "Record student attendance within the authorized branch scope",
  ),
  definePermission(
    "attendance",
    "update",
    "Correct recorded student attendance within the authorized branch scope",
  ),

  definePermission(
    "staff-attendance",
    "read",
    "View staff attendance within the authorized branch scope",
  ),
  definePermission(
    "staff-attendance",
    "create",
    "Record staff attendance within the authorized branch scope",
  ),
  definePermission(
    "staff-attendance",
    "update",
    "Correct recorded staff attendance within the authorized branch scope",
  ),

  definePermission(
    "leave",
    "read",
    "View leave applications and balances within the authorized branch scope",
  ),
  definePermission(
    "leave",
    "create",
    "Submit or withdraw leave applications within the authorized branch scope",
  ),
  definePermission(
    "leave",
    "approve",
    "Approve, reject, or cancel leave within the authorized branch scope",
  ),
  definePermission("leave", "update", "Manage organization-wide leave types"),

  definePermission(
    "student-leave",
    "read",
    "View student leave within the authorized branch scope",
  ),
  definePermission(
    "student-leave",
    "create",
    "Record or withdraw student leave within the authorized branch scope",
  ),
  definePermission(
    "student-leave",
    "approve",
    "Approve, reject, or cancel student leave within the authorized branch scope",
  ),

  definePermission(
    "academic-content",
    "read",
    "View syllabi and class notes within the authorized branch scope",
  ),
  definePermission(
    "academic-content",
    "create",
    "Add syllabi and class notes for assigned classes and subjects, and edit own",
  ),
  definePermission(
    "academic-content",
    "update",
    "Edit, publish, or delete any syllabus or class note within the authorized branch scope",
  ),

  definePermission(
    "notices",
    "read",
    "View published notices for the authorized branches and organization-wide notices",
  ),
  definePermission(
    "notices",
    "create",
    "Write notice drafts within the authorized scope, and edit or delete own drafts",
  ),
  definePermission(
    "notices",
    "update",
    "Edit any notice within the authorized scope and delete drafts",
  ),
  definePermission(
    "notices",
    "publish",
    "Publish, unpublish, or archive notices within the authorized scope",
  ),

  definePermission(
    "exams",
    "read",
    "View semesters, exam types, and exams within the authorized branch scope",
  ),
  definePermission(
    "exams",
    "create",
    "Create semesters, branch exam types, and exams within the authorized branch scope",
  ),
  definePermission(
    "exams",
    "update",
    "Edit semesters and exams, schedule or cancel exams, and edit or deactivate branch exam types, within the authorized branch scope",
  ),
  definePermission(
    "exams",
    "deactivate",
    "Delete unused semesters and draft or cancelled exams within the authorized branch scope",
  ),

  // Marks entry (Phase 7.4). create/approve also need the teacher to be the
  // subject teacher / class teacher, unless they hold marks.update.
  definePermission("marks", "read", "View exam mark sheets within the authorized branch scope"),
  definePermission(
    "marks",
    "create",
    "Enter and submit marks for the subjects and sections the user teaches",
  ),
  definePermission(
    "marks",
    "approve",
    "Verify and lock, or return, submitted mark sheets of the sections where the user is class teacher",
  ),
  definePermission(
    "marks",
    "update",
    "Enter, submit, lock, or return any mark sheet within the authorized branch scope",
  ),
  definePermission("marks", "revoke", "Unlock locked mark sheets with a reason"),

  // Single-exam results (Phase 7.6).
  definePermission("results", "read", "View exam results within the authorized branch scope"),
  definePermission(
    "results",
    "create",
    "Calculate exam results from locked marks within the authorized branch scope",
  ),
  definePermission("results", "publish", "Publish exam results within the authorized branch scope"),
  definePermission("results", "revoke", "Unpublish published exam results with a reason"),
  definePermission(
    "results",
    "approve",
    "Allow a student who did not pass the annual result to be promoted, with a reason (head of institution)",
  ),

  // Student fees (Phase 8). Fee heads and the fee list are organization-wide,
  // so changing them needs organization-wide branch access.
  definePermission("fees", "read", "View fee heads, the fee list and student fee discounts"),
  definePermission("fees", "create", "Create fee heads and request student fee discounts"),
  definePermission("fees", "update", "Change fee heads and set fee rates for all branches"),
  definePermission("fees", "deactivate", "Delete unused fee heads and fee rates"),
  definePermission(
    "fees",
    "approve",
    "Approve, reject or end student fee discounts and scholarships within the authorized branch scope",
  ),

  // Payroll (Phase 10). Salary components and pay scales are
  // organization-wide, so changing them needs organization-wide branch access.
  definePermission(
    "payroll",
    "read",
    "View salary components and pay scales, and employee salaries within the authorized branch scope",
  ),
  definePermission("payroll", "create", "Create salary components and pay scales"),
  definePermission(
    "payroll",
    "update",
    "Change salary components and pay scales and set their values from a date; give employees a pay scale within the authorized branch scope",
  ),
  definePermission(
    "payroll",
    "approve",
    "Approve, return or revoke a branch's monthly payroll (Head Office; needs access to all branches)",
  ),
  definePermission(
    "payroll",
    "deactivate",
    "Delete unused salary components, pay scales and values",
  ),

  definePermission(
    "accounting",
    "read",
    "View the chart of accounts, fiscal years and opening balances within the authorized branch scope",
  ),
  definePermission(
    "accounting",
    "create",
    "Add accounts and fiscal years, and load the standard chart of accounts, within the authorized branch scope",
  ),
  definePermission(
    "accounting",
    "update",
    "Change accounts and fiscal years (close and reopen) and save opening balances within the authorized branch scope",
  ),
  definePermission(
    "accounting",
    "deactivate",
    "Make accounts inactive or active again, and delete unused accounts and fiscal years, within the authorized branch scope",
  ),
  definePermission(
    "accounting",
    "approve",
    "Post and reverse vouchers within the authorized branch scope",
  ),

  definePermission(
    "communication",
    "read",
    "View SMS templates and the SMS log within the authorized branch scope",
  ),
  definePermission(
    "communication",
    "create",
    "Send a test SMS, and retry or cancel messages, within the authorized branch scope",
  ),
  definePermission(
    "communication",
    "update",
    "Change the SMS templates and switch automatic messages on or off (needs access to all branches)",
  ),

  definePermission("system-settings", "read", "View system settings within the authorized scope"),
  definePermission(
    "system-settings",
    "update",
    "Update system settings within the authorized scope",
  ),

  definePermission("audit-logs", "read", "View audit records within the authorized scope"),
  definePermission("dashboard", "read", "View dashboard data within the authorized scope"),
] as const);

type PermissionCode = (typeof permissionCatalogue)[number]["code"];
type CataloguePermission = (typeof permissionCatalogue)[number];

const permissionByCode: ReadonlyMap<PermissionCode, CataloguePermission> = new Map(
  permissionCatalogue.map((permission) => [permission.code, permission]),
);

const isPermissionCode = (value: string): value is PermissionCode =>
  permissionByCode.has(value as PermissionCode);

const getPermissionDefinition = (code: PermissionCode): CataloguePermission => {
  const permission = permissionByCode.get(code);

  if (!permission) {
    throw new Error(`Permission is not registered: ${code}`);
  }

  return permission;
};

export type {
  CataloguePermission,
  PermissionAction,
  PermissionCode,
  PermissionDefinition,
  PermissionModule,
};
export {
  getPermissionDefinition,
  isPermissionCode,
  permissionActions,
  permissionCatalogue,
  permissionModules,
};
