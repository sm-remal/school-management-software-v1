type DashboardNavigationItem = Readonly<{
  href: string;
  label: string;
  requiredPermissions?: readonly string[];
  requiredGlobalPermissions?: readonly string[];
  // Self-service pages: shown only when the user is linked to an employee.
  requiresEmployee?: boolean;
}>;

type DashboardNavigationGroup = Readonly<{
  label: string;
  items: readonly DashboardNavigationItem[];
}>;

// Keep this aligned with the README's suggested navigation hierarchy. A group
// is only rendered after it has at least one approved, implemented route that
// the signed-in user is allowed to access.
const dashboardNavigationGroups: readonly DashboardNavigationGroup[] = [
  {
    label: "Home",
    items: [
      {
        href: "/dashboard",
        label: "Dashboard",
      },
      {
        href: "/notices",
        label: "Notice board",
        requiredPermissions: ["notices.read"],
      },
    ],
  },
  {
    label: "My work",
    items: [
      { href: "/my-leave", label: "My leave", requiresEmployee: true },
      { href: "/my-routine", label: "My routine", requiresEmployee: true },
    ],
  },
  {
    label: "Academics",
    items: [
      {
        href: "/academic-years",
        label: "Academic years",
        requiredPermissions: ["academic-setup.read"],
      },
      { href: "/classes", label: "Classes", requiredPermissions: ["academic-setup.read"] },
      {
        href: "/sections",
        label: "Sections",
        requiredPermissions: ["academic-setup.read"],
      },
      {
        href: "/subjects",
        label: "Subjects",
        requiredPermissions: ["academic-setup.read"],
      },
      {
        href: "/class-subjects",
        label: "Class subject assignments",
        requiredPermissions: ["academic-setup.read"],
      },
      {
        href: "/teacher-assignments",
        label: "Teacher assignments",
        requiredPermissions: ["academic-setup.read"],
      },
      {
        href: "/holidays",
        label: "Holiday calendar",
        requiredPermissions: ["calendar.read"],
      },
      {
        href: "/periods",
        label: "Periods",
        requiredPermissions: ["academic-setup.read"],
      },
      {
        href: "/class-routines",
        label: "Class routine",
        requiredPermissions: ["academic-setup.read"],
      },
      {
        href: "/class-routines/substitutes",
        label: "Substitutes",
        requiredPermissions: ["academic-setup.read"],
      },
      {
        href: "/syllabus",
        label: "Syllabus",
        requiredPermissions: ["academic-content.read"],
      },
      {
        href: "/class-notes",
        label: "Class notes",
        requiredPermissions: ["academic-content.read"],
      },
      {
        href: "/shifts",
        label: "Shifts",
        requiredPermissions: ["academic-setup.read"],
      },
      {
        href: "/group-streams",
        label: "Groups / Streams",
        requiredPermissions: ["academic-setup.read"],
        requiredGlobalPermissions: ["academic-setup.read"],
      },
      {
        href: "/mediums",
        label: "Mediums",
        requiredPermissions: ["academic-setup.read"],
        requiredGlobalPermissions: ["academic-setup.read"],
      },
    ],
  },
  {
    label: "Exams",
    items: [
      {
        href: "/exams",
        label: "Exam setup",
        requiredPermissions: ["exams.read"],
      },
      {
        href: "/marks",
        label: "Marks entry",
        requiredPermissions: ["marks.read"],
      },
      {
        href: "/conduct",
        label: "Conduct grades",
        requiredPermissions: ["marks.read"],
      },
      {
        href: "/results",
        label: "Results",
        requiredPermissions: ["results.read"],
      },
      {
        href: "/annual-results",
        label: "Annual results",
        requiredPermissions: ["results.read"],
      },
    ],
  },
  {
    label: "Students",
    items: [
      {
        href: "/admissions",
        label: "Admissions",
        requiredPermissions: ["admissions.read"],
      },
      {
        href: "/students",
        label: "Students",
        requiredPermissions: ["students.read"],
      },
      {
        href: "/transfers",
        label: "Transfers & TC",
        requiredPermissions: ["students.read"],
      },
      {
        href: "/certificates",
        label: "Certificates",
        requiredPermissions: ["students.read"],
      },
      {
        href: "/id-cards",
        label: "ID cards",
        requiredPermissions: ["students.read"],
      },
      {
        href: "/student-subjects",
        label: "Subject choice",
        requiredPermissions: ["students.read"],
      },
      {
        href: "/promotions",
        label: "Year-end promotion",
        requiredPermissions: ["students.update"],
      },
      {
        href: "/attendance",
        label: "Attendance",
        requiredPermissions: ["attendance.read"],
      },
      {
        href: "/attendance/reports",
        label: "Attendance reports",
        requiredPermissions: ["attendance.read"],
      },
      {
        href: "/student-leave",
        label: "Student leave",
        requiredPermissions: ["student-leave.read"],
      },
    ],
  },
  {
    label: "Fees",
    items: [
      {
        href: "/fees",
        label: "Fee setup",
        requiredPermissions: ["fees.read"],
      },
      {
        href: "/fee-discounts",
        label: "Discounts",
        requiredPermissions: ["fees.read"],
      },
      {
        href: "/fee-bills",
        label: "Bills",
        requiredPermissions: ["fees.read"],
      },
      {
        href: "/fee-collection",
        label: "Collection",
        requiredPermissions: ["fees.read"],
      },
      {
        href: "/fee-reports",
        label: "Reports",
        requiredPermissions: ["fees.read"],
      },
    ],
  },
  {
    label: "Payroll",
    items: [
      {
        href: "/salary-setup",
        label: "Salary setup",
        requiredPermissions: ["payroll.read"],
      },
      {
        href: "/employee-salaries",
        label: "Employee salaries",
        requiredPermissions: ["payroll.read"],
      },
      {
        href: "/salary-advances",
        label: "Advances",
        requiredPermissions: ["payroll.read"],
      },
      {
        href: "/payroll-runs",
        label: "Monthly payroll",
        requiredPermissions: ["payroll.read"],
      },
      {
        href: "/salary-payments",
        label: "Salary payments",
        requiredPermissions: ["payroll.read"],
      },
      {
        href: "/payslips",
        label: "Payslips",
        requiredPermissions: ["payroll.read"],
      },
      {
        href: "/payroll-reports",
        label: "Reports",
        requiredPermissions: ["payroll.read"],
      },
    ],
  },
  {
    label: "Accounts",
    items: [
      {
        href: "/accounts",
        label: "Chart of accounts",
        requiredPermissions: ["accounting.read"],
      },
      {
        href: "/vouchers",
        label: "Vouchers",
        requiredPermissions: ["accounting.read"],
      },
      {
        href: "/accounting-reports",
        label: "Reports",
        requiredPermissions: ["accounting.read"],
      },
    ],
  },
  {
    label: "Communication",
    items: [
      {
        href: "/sms-settings",
        label: "SMS settings",
        requiredPermissions: ["communication.read"],
      },
      {
        href: "/sms-log",
        label: "SMS log",
        requiredPermissions: ["communication.read"],
      },
      {
        href: "/sms-bulk",
        label: "Bulk SMS",
        requiredPermissions: ["communication.read"],
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        href: "/departments",
        label: "Departments",
        requiredPermissions: ["employees.read"],
      },
      {
        href: "/designations",
        label: "Designations",
        requiredPermissions: ["employees.read"],
      },
      {
        href: "/employees",
        label: "Employees",
        requiredPermissions: ["employees.read"],
      },
      {
        href: "/staff-attendance",
        label: "Staff attendance",
        requiredPermissions: ["staff-attendance.read"],
      },
      {
        href: "/leave",
        label: "Leave",
        requiredPermissions: ["leave.read"],
      },
      {
        href: "/users",
        label: "Users",
        requiredPermissions: ["users.read"],
      },
      {
        href: "/roles",
        label: "Roles",
        requiredPermissions: ["roles-permissions.read"],
      },
      {
        href: "/branches",
        label: "Branch management",
        requiredPermissions: ["branches.read"],
      },
      {
        href: "/organization",
        label: "Organization",
        requiredPermissions: ["system-settings.read"],
      },
      {
        href: "/audit-logs",
        label: "Audit log",
        requiredPermissions: ["audit-logs.read"],
      },
    ],
  },
];

const dashboardNavigation: readonly DashboardNavigationItem[] = dashboardNavigationGroups.flatMap((group) => group.items);

const filterDashboardNavigation = (
  navigation: readonly DashboardNavigationItem[],
  grantedPermissions: readonly string[] | undefined,
  globalPermissionCodes: readonly string[] | undefined = [],
  hasEmployee = false,
): readonly DashboardNavigationItem[] =>
  navigation.filter((item) => {
    if (item.requiresEmployee && !hasEmployee) {
      return false;
    }
    if (!item.requiredPermissions || item.requiredPermissions.length === 0) {
      return true;
    }

    return item.requiredPermissions.every((permission) => grantedPermissions?.includes(permission)) &&
      (!item.requiredGlobalPermissions || item.requiredGlobalPermissions.every((permission) => globalPermissionCodes.includes(permission)));
  });

const getVisibleDashboardNavigation = (grantedPermissions: readonly string[] | undefined) =>
  filterDashboardNavigation(dashboardNavigation, grantedPermissions);

const getVisibleDashboardNavigationGroups = (
  grantedPermissions: readonly string[] | undefined,
  globalPermissionCodes: readonly string[] | undefined = [],
  hasEmployee = false,
): readonly DashboardNavigationGroup[] =>
  dashboardNavigationGroups
    .map((group) => ({
      ...group,
      items: filterDashboardNavigation(group.items, grantedPermissions, globalPermissionCodes, hasEmployee),
    }))
    .filter((group) => group.items.length > 0);

export {
  dashboardNavigation,
  dashboardNavigationGroups,
  filterDashboardNavigation,
  getVisibleDashboardNavigation,
  getVisibleDashboardNavigationGroups,
};
export type { DashboardNavigationGroup, DashboardNavigationItem };
