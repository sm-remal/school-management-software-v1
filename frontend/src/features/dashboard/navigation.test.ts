import { describe, expect, it } from "vitest";
import {
  dashboardNavigation,
  filterDashboardNavigation,
  type DashboardNavigationItem,
} from "./navigation";

const navigation: readonly DashboardNavigationItem[] = [
  { href: "/dashboard", label: "Overview" },
  { href: "/students", label: "Students", requiredPermissions: ["students.read"] },
  { href: "/fees", label: "Fees", requiredPermissions: ["fees.read", "fees.collect"] },
];

describe("filterDashboardNavigation", () => {
  it("keeps public entries and hides entries without every required permission", () => {
    expect(filterDashboardNavigation(navigation, ["students.read"])).toEqual([navigation[0], navigation[1]]);
  });

  it("includes an entry only when every required permission is present", () => {
    expect(filterDashboardNavigation(navigation, ["fees.read", "fees.collect"])).toEqual([
      navigation[0],
      navigation[2],
    ]);
  });

  it("shows My work pages only to users linked to an employee", () => {
    const mine = dashboardNavigation.filter((item) => item.requiresEmployee);
    expect(mine.map((item) => item.href)).toEqual(["/my-leave", "/my-routine"]);
    expect(filterDashboardNavigation(mine, [], [], false)).toEqual([]);
    expect(filterDashboardNavigation(mine, [], [], true)).toEqual(mine);
  });

  it("shows departments only to users with staff read permission", () => {
    const departments: readonly DashboardNavigationItem[] = [
      { href: "/departments", label: "Departments", requiredPermissions: ["employees.read"] },
    ];
    expect(filterDashboardNavigation(departments, ["academic-setup.read"])).toEqual([]);
    expect(filterDashboardNavigation(departments, ["employees.read"])).toEqual(departments);
  });

  it.each(["/designations", "/employees"])("registers %s behind staff read permission", (href) => {
    const entries = dashboardNavigation.filter((item) => item.href === href);
    expect(entries).toHaveLength(1);
    expect(filterDashboardNavigation(entries, ["academic-setup.read"])).toEqual([]);
    expect(filterDashboardNavigation(entries, ["employees.read"])).toEqual(entries);
  });

  it.each([
    ["/admissions", "admissions.read"],
    ["/students", "students.read"],
    ["/users", "users.read"],
    ["/roles", "roles-permissions.read"],
    ["/holidays", "calendar.read"],
    ["/attendance", "attendance.read"],
    ["/attendance/reports", "attendance.read"],
    ["/staff-attendance", "staff-attendance.read"],
    ["/leave", "leave.read"],
    ["/student-leave", "student-leave.read"],
    ["/syllabus", "academic-content.read"],
    ["/class-notes", "academic-content.read"],
    ["/notices", "notices.read"],
    ["/exams", "exams.read"],
    ["/accounts", "accounting.read"],
    ["/vouchers", "accounting.read"],
    ["/accounting-reports", "accounting.read"],
    ["/sms-settings", "communication.read"],
    ["/sms-log", "communication.read"],
    ["/sms-bulk", "communication.read"],
  ])("registers %s behind %s", (href, permission) => {
    const entries = dashboardNavigation.filter((item) => item.href === href);
    expect(entries).toHaveLength(1);
    expect(filterDashboardNavigation(entries, ["academic-setup.read"])).toEqual([]);
    expect(filterDashboardNavigation(entries, [permission])).toEqual(entries);
  });

  it.each(["/teacher-assignments", "/periods", "/class-routines", "/class-routines/substitutes"])("registers %s behind academic setup read permission", (href) => {
    const entries = dashboardNavigation.filter((item) => item.href === href);
    expect(entries).toHaveLength(1);
    expect(filterDashboardNavigation(entries, ["employees.read"])).toEqual([]);
    expect(filterDashboardNavigation(entries, ["academic-setup.read"])).toEqual(entries);
  });
});
