import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  AlertCounts,
  DashboardBranch,
  DashboardRepository,
  StaffDay,
  StudentDay,
} from "../../../src/modules/dashboard/dashboard.interface";
import { createDashboardService } from "../../../src/modules/dashboard/dashboard.service";
import type { HolidayRule } from "../../../src/modules/holidays/holiday.calendar";
import type { BranchScope } from "../../../src/modules/roles-permissions/branch-access.repository";
import type { PermissionCode } from "../../../src/modules/roles-permissions/permission-catalogue";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const actorId = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const mugda = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const mirpur = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const missing = "7cd3a1b2-1111-4c2d-8e3f-0a1b2c3d4e5f";

const branches: readonly DashboardBranch[] = [
  { id: mugda, code: "MUGDA", name: "Mugda Campus", isHeadOffice: true, status: "ACTIVE" },
  { id: mirpur, code: "MIRPUR", name: "Mirpur Campus", isHeadOffice: false, status: "ACTIVE" },
];

const pick = <T>(ids: readonly string[], values: Record<string, T>) =>
  new Map(ids.flatMap((id) => (values[id] === undefined ? [] : [[id, values[id] as T] as const])));

const studentDays: Record<string, StudentDay> = {
  [mugda]: {
    enrolled: 10,
    sections: 2,
    sectionsMarked: 1,
    present: 4,
    late: 1,
    absent: 1,
    leave: 0,
  },
  [mirpur]: {
    enrolled: 5,
    sections: 1,
    sectionsMarked: 1,
    present: 3,
    late: 0,
    absent: 1,
    leave: 1,
  },
};

const staffDays: Record<string, StaffDay> = {
  [mugda]: { total: 6, unmarked: 1, present: 3, late: 1, absent: 1, leave: 0 },
  [mirpur]: { total: 4, unmarked: 0, present: 2, late: 0, absent: 2, leave: 0 },
};

const alertCounts: Record<string, AlertCounts> = {
  [mugda]: { students: 2, absentStreak: 1, lowAttendance: 2 },
  [mirpur]: { students: 1, absentStreak: 1, lowAttendance: 0 },
};

const repository = (calls: string[] = []): DashboardRepository => ({
  findBranch: async (branchId) => branches.find((branch) => branch.id === branchId) ?? null,
  activeBranches: async () => branches,
  activeStudents: async (ids) => {
    calls.push(`students:${ids.join(",")}`);
    return pick(ids, { [mugda]: 120, [mirpur]: 80 });
  },
  activeEmployees: async (ids) =>
    pick(ids, { [mugda]: { teachers: 8, staff: 3 }, [mirpur]: { teachers: 5, staff: 2 } }),
  academicCounts: async (ids) =>
    pick(ids, { [mugda]: { classes: 10, sections: 14 }, [mirpur]: { classes: 6, sections: 6 } }),
  studentAttendance: async (ids) => pick(ids, studentDays),
  pendingAdmissions: async (ids) => pick(ids, { [mugda]: 2, [mirpur]: 1 }),
  pendingStaffLeave: async (ids) => pick(ids, { [mugda]: 1 }),
  pendingStudentLeave: async (ids) => pick(ids, { [mirpur]: 4 }),
  feeFigures: async (ids) =>
    pick(ids, {
      [mugda]: {
        todayAmount: 1500.5,
        todayReceipts: 3,
        monthAmount: 42000,
        due: 9000.25,
        dueStudents: 6,
        overdue: 4000,
      },
      [mirpur]: {
        todayAmount: 500,
        todayReceipts: 1,
        monthAmount: 10000,
        due: 1000,
        dueStudents: 2,
        overdue: 0,
      },
    }),
  examFigures: async (ids) =>
    pick(ids, {
      [mugda]: {
        ongoing: 1,
        resultPending: 2,
        marksPending: 1,
        upcoming: [
          {
            examId: "x2",
            branchId: mugda,
            name: "Tutorial",
            className: "Class 4",
            startDate: "2026-11-25",
          },
        ],
      },
      [mirpur]: {
        ongoing: 0,
        resultPending: 1,
        marksPending: 0,
        upcoming: [
          {
            examId: "x1",
            branchId: mirpur,
            name: "Half-yearly",
            className: "Class 6",
            startDate: "2026-11-22",
          },
        ],
      },
    }),
  payrollFigures: async (ids) =>
    pick(ids, {
      [mugda]: {
        periodYear: 2026,
        periodMonth: 11,
        status: "APPROVED",
        totalNet: 250000,
        employeeCount: 11,
        paid: 4,
      },
    }),
  accountFigures: async (ids) =>
    pick(ids, {
      [mugda]: {
        fiscalYear: "2026",
        cash: 49900,
        bank: 125000.5,
        monthIncome: 30000,
        monthExpense: 100,
        draftVouchers: 2,
      },
      [mirpur]: {
        fiscalYear: null,
        cash: null,
        bank: null,
        monthIncome: null,
        monthExpense: null,
        draftVouchers: 1,
      },
    }),
});

const all: BranchScope = { kind: "all", branchIds: [] };
const only = (...branchIds: string[]): BranchScope => ({ kind: "assigned", branchIds });

const service = (
  scopes: Partial<Record<PermissionCode, BranchScope>>,
  overrides: Readonly<{
    granted?: PermissionCode[];
    rules?: readonly HolidayRule[];
    today?: string;
    calls?: string[];
    noticeTargets?: unknown[];
  }> = {},
) =>
  createDashboardService({
    repository: repository(overrides.calls),
    scopesFor: async (_actorId, permissions) =>
      new Map(
        permissions.map((permission) => [
          permission,
          (overrides.granted?.includes(permission) ? all : undefined) ??
            scopes[permission] ??
            only(),
        ]),
      ),
    holidayRules: async () => overrides.rules ?? [],
    staffDay: async (branchId) => staffDays[branchId] as StaffDay,
    absenceAlerts: async (branchId) => alertCounts[branchId] as AlertCounts,
    recentNotices: async (target, limit) => {
      overrides.noticeTargets?.push(target);
      return [
        {
          id: "n1",
          branch: null,
          type: "EXAM" as const,
          title: `Exam routine (${limit})`,
          isPinned: true,
          isUrgent: false,
          publishOn: "2026-11-18",
          hasFile: true,
        },
      ];
    },
    today: () => day(overrides.today ?? "2026-11-19"),
  });

const everything: Partial<Record<PermissionCode, BranchScope>> = {
  "students.read": all,
  "employees.read": all,
  "academic-setup.read": all,
  "attendance.read": all,
  "staff-attendance.read": all,
  "admissions.approve": all,
  "leave.approve": all,
  "student-leave.approve": all,
};

const holiday = (overrides: Partial<HolidayRule>): HolidayRule => ({
  id: "h1",
  title: "Victory Day",
  startDate: day("2026-12-16"),
  endDate: day("2026-12-16"),
  isRecurring: false,
  appliesToStudents: true,
  appliesToTeachers: true,
  appliesToStaff: true,
  ...overrides,
});

describe("dashboard summary", () => {
  it("builds every card for one branch from that branch's data only", async () => {
    const result = await service(everything).summary(actorId, { kind: "branch", branchId: mugda });

    assert.equal(result.date, "2026-11-19");
    assert.equal(result.scope.kind, "branch");
    assert.equal(result.branches, null);
    assert.deepEqual(result.cards.students, { active: 120 });
    assert.deepEqual(result.cards.employees, { teachers: 8, staff: 3, total: 11 });
    assert.deepEqual(result.cards.academics, { classes: 10, sections: 14 });
    assert.deepEqual(result.cards.studentAttendance, {
      isHoliday: false,
      holidays: [],
      enrolled: 10,
      present: 4,
      late: 1,
      absent: 1,
      leave: 0,
      unmarked: 4,
      percentage: 83.3,
      sections: 2,
      sectionsMarked: 1,
    });
    assert.deepEqual(result.cards.staffAttendance, {
      isHoliday: false,
      holidays: [],
      total: 6,
      present: 3,
      late: 1,
      absent: 1,
      leave: 0,
      unmarked: 1,
      percentage: 80,
    });
    assert.deepEqual(result.cards.pendingApprovals, {
      admissions: 2,
      staffLeave: 1,
      studentLeave: 0,
      total: 3,
    });
    assert.deepEqual(result.cards.absenceAlerts, {
      minStreak: 3,
      belowPercent: 75,
      students: 2,
      absentStreak: 1,
      lowAttendance: 2,
    });
  });

  it("hides each card the viewer has no permission for", async () => {
    const result = await service({
      "attendance.read": only(mugda),
      "student-leave.approve": only(mugda),
    }).summary(actorId, { kind: "branch", branchId: mugda });

    assert.equal(result.cards.students, null);
    assert.equal(result.cards.employees, null);
    assert.equal(result.cards.academics, null);
    assert.equal(result.cards.staffAttendance, null);
    assert.equal(result.cards.upcomingHolidays, null);
    assert.notEqual(result.cards.studentAttendance, null);
    assert.deepEqual(result.cards.pendingApprovals, {
      admissions: null,
      staffLeave: null,
      studentLeave: 0,
      total: 0,
    });
  });

  it("does not use a permission held only for another branch", async () => {
    const calls: string[] = [];
    const result = await service(
      { "students.read": only(mirpur), "attendance.read": only(mirpur) },
      { calls },
    ).summary(actorId, { kind: "branch", branchId: mugda });

    assert.equal(result.cards.students, null);
    assert.equal(result.cards.studentAttendance, null);
    assert.equal(result.cards.absenceAlerts, null);
    assert.equal(result.cards.pendingApprovals, null);
    assert.deepEqual(calls, []);
  });

  it("adds branches up for the organization-wide view and compares them", async () => {
    const result = await service(everything).summary(actorId, { kind: "all" });

    assert.deepEqual(result.scope, { kind: "all", branchCount: 2 });
    assert.deepEqual(result.cards.students, { active: 200 });
    assert.deepEqual(result.cards.employees, { teachers: 13, staff: 5, total: 18 });
    assert.equal(result.cards.studentAttendance?.enrolled, 15);
    assert.equal(result.cards.studentAttendance?.percentage, 80);
    assert.equal(result.cards.staffAttendance?.total, 10);
    assert.equal(result.cards.pendingApprovals?.total, 8);
    assert.equal(result.cards.absenceAlerts?.students, 3);

    assert.equal(result.branches?.length, 2);
    const [first, second] = result.branches ?? [];
    assert.equal(first?.branch.code, "MUGDA");
    assert.equal(first?.students, 120);
    assert.equal(first?.pendingApprovals, 3);
    assert.equal(second?.studentAttendance?.percentage, 75);
    assert.equal(second?.pendingApprovals, 5);
    assert.equal(second?.absenceAlerts, 1);
  });

  it("leaves a comparison cell empty where a card permission does not cover the branch", async () => {
    const result = await service({ ...everything, "students.read": only(mugda) }).summary(actorId, {
      kind: "all",
    });

    assert.deepEqual(result.cards.students, { active: 120 });
    assert.equal(result.branches?.[0]?.students, 120);
    assert.equal(result.branches?.[1]?.students, null);
  });

  it("adds the fee, exam and payroll cards per permission", async () => {
    const { cards, branches: rows } = await service(
      {},
      {
        granted: ["fees.read", "exams.read", "payroll.read"],
      },
    ).summary("actor", { kind: "all" });
    assert.deepEqual(cards.fees, {
      todayAmount: 2000.5,
      todayReceipts: 4,
      monthAmount: 52000,
      due: 10000.25,
      dueStudents: 8,
      overdue: 4000,
    });
    assert.equal(cards.exams?.ongoing, 1);
    assert.equal(cards.exams?.resultPending, 3);
    assert.equal(cards.exams?.marksPending, 1);
    assert.deepEqual(
      cards.exams?.upcoming.map((exam) => [exam.name, exam.branchName]),
      [
        ["Half-yearly", "Mirpur Campus"],
        ["Tutorial", "Mugda Campus"],
      ],
    );
    assert.deepEqual(
      cards.payroll?.branches.map((entry) => [entry.branchName, entry.run?.status ?? null]),
      [
        ["Mugda Campus", "APPROVED"],
        ["Mirpur Campus", null],
      ],
    );
    assert.deepEqual(
      rows?.map((row) => [row.feesToday, row.feesDue, row.payrollStatus]),
      [
        [1500.5, 9000.25, "APPROVED"],
        [500, 1000, "NONE"],
      ],
    );

    const branchOnly = await service({ "fees.read": only(mirpur) }).summary("actor", {
      kind: "branch",
      branchId: mugda,
    });
    assert.equal(branchOnly.cards.fees, null);
    assert.equal(branchOnly.cards.exams, null);
    assert.equal(branchOnly.cards.payroll, null);
  });

  it("adds the accounts card per branch with totals, and two comparison columns", async () => {
    const { cards, branches: rows } = await service({}, { granted: ["accounting.read"] }).summary(
      "actor",
      {
        kind: "all",
      },
    );
    assert.deepEqual(cards.accounts?.totals, {
      cash: 49900,
      bank: 125000.5,
      monthIncome: 30000,
      monthExpense: 100,
      draftVouchers: 3,
    });
    assert.deepEqual(
      cards.accounts?.branches.map((entry) => [entry.branchName, entry.fiscalYear, entry.cash]),
      [
        ["Mugda Campus", "2026", 49900],
        ["Mirpur Campus", null, null],
      ],
    );
    assert.deepEqual(
      rows?.map((row) => [row.cashAndBank, row.draftVouchers]),
      [
        [174900.5, 2],
        [null, 1],
      ],
    );
    const without = await service({ "fees.read": all }).summary("actor", {
      kind: "branch",
      branchId: mugda,
    });
    assert.equal(without.cards.accounts, null);
  });

  it("rejects an unknown branch", async () => {
    await assert.rejects(
      service(everything).summary(actorId, { kind: "branch", branchId: missing }),
      (error: { statusCode?: number; code?: string }) =>
        error.statusCode === 404 && error.code === "BRANCH_NOT_FOUND",
    );
  });

  it("marks today as a holiday per audience", async () => {
    const result = await service(everything, {
      today: "2026-12-16",
      rules: [
        holiday({ appliesToStudents: true, appliesToTeachers: false, appliesToStaff: false }),
      ],
    }).summary(actorId, { kind: "branch", branchId: mugda });

    assert.equal(result.cards.studentAttendance?.isHoliday, true);
    assert.deepEqual(result.cards.studentAttendance?.holidays, ["Victory Day"]);
    assert.equal(result.cards.staffAttendance?.isHoliday, false);
  });

  it("counts Friday as a weekly holiday for today", async () => {
    const result = await service(everything, { today: "2026-11-20" }).summary(actorId, {
      kind: "branch",
      branchId: mugda,
    });

    assert.deepEqual(result.cards.studentAttendance?.holidays, ["Weekly holiday"]);
    assert.equal(result.cards.staffAttendance?.isHoliday, true);
  });

  it("lists upcoming holidays for the next 30 days without weekly Fridays", async () => {
    const result = await service(everything, {
      granted: ["calendar.read"],
      today: "2026-12-01",
      rules: [
        holiday({
          id: "victory",
          title: "Victory Day",
          isRecurring: true,
          startDate: day("2025-12-16"),
          endDate: day("2025-12-16"),
        }),
        holiday({
          id: "winter",
          title: "Winter vacation",
          startDate: day("2026-12-25"),
          endDate: day("2027-01-10"),
          appliesToTeachers: false,
          appliesToStaff: false,
        }),
        holiday({
          id: "later",
          title: "Later",
          startDate: day("2027-02-21"),
          endDate: day("2027-02-21"),
        }),
      ],
    }).summary(actorId, { kind: "branch", branchId: mugda });

    assert.equal(result.cards.upcomingHolidays?.from, "2026-12-01");
    assert.equal(result.cards.upcomingHolidays?.to, "2026-12-31");
    assert.deepEqual(
      result.cards.upcomingHolidays?.items.map((item) => [
        item.title,
        item.startDate,
        item.endDate,
        item.days,
        item.appliesToStaff,
      ]),
      [
        ["Victory Day", "2026-12-16", "2026-12-16", 1, true],
        ["Winter vacation", "2026-12-25", "2026-12-31", 7, false],
      ],
    );
  });

  it("shows recent notices for the branches the viewer may read", async () => {
    const targets: unknown[] = [];
    const branchView = await service(
      { "notices.read": only(mugda) },
      { noticeTargets: targets },
    ).summary(actorId, { kind: "branch", branchId: mugda });
    assert.equal(branchView.cards.notices?.items[0]?.title, "Exam routine (5)");

    // All-branches view: an organization-wide reader sees every branch.
    await service({ "notices.read": all }, { noticeTargets: targets }).summary(actorId, {
      kind: "all",
    });
    // A reader of one branch sees that branch (plus all-branch notices).
    await service({ "notices.read": only(mirpur) }, { noticeTargets: targets }).summary(actorId, {
      kind: "all",
    });
    assert.deepEqual(targets, [[mugda], "all", [mirpur]]);

    const hidden = await service(
      { "notices.read": only(mirpur) },
      { noticeTargets: targets },
    ).summary(actorId, { kind: "branch", branchId: mugda });
    assert.equal(hidden.cards.notices, null);
    assert.equal(targets.length, 3);
  });
});
