import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { HolidayRule } from "../../../src/modules/holidays/holiday.calendar";
import type { BranchScope } from "../../../src/modules/roles-permissions/branch-access.repository";
import type {
  ApprovedLeave,
  RosterEmployee,
  StaffAttendanceRepository,
  StaffRecord,
} from "../../../src/modules/staff-attendance/staff-attendance.interface";
import {
  clockToInstant,
  createStaffAttendanceService,
  instantToClock,
  lateMinutesFor,
} from "../../../src/modules/staff-attendance/staff-attendance.service";
import type { AccessScope } from "../../../src/modules/users/user.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const actorId = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const teacherId = "6bc29ab7-c0bb-4d6f-9dd7-ef637c819077";
const staffId = "2d8e5c73-8c77-4f2b-9f93-ab2f3e4d5c33";
const context = { actorId, requestId: "r1", ipAddress: "127.0.0.1", userAgent: "Vitest" };

const morning = {
  id: "shift-1",
  name: "Morning",
  startTime: "08:00",
  endTime: "14:00",
  lateAfter: "08:15",
};

const roster: RosterEmployee[] = [
  {
    employeeId: teacherId,
    employeeNo: "T-001",
    fullName: "Abdur Rahman",
    employeeType: "TEACHER",
    designation: "Assistant Teacher",
    department: null,
    joiningDate: day("2025-01-01"),
    leavingDate: null,
    shift: morning,
  },
  {
    employeeId: staffId,
    employeeNo: "S-001",
    fullName: "Karim",
    employeeType: "STAFF",
    designation: "Office Assistant",
    department: null,
    joiningDate: day("2026-11-10"),
    leavingDate: null,
    shift: null,
  },
];

// Teachers-only exam break on 2026-11-11 (staff still work).
const teacherBreak: HolidayRule = {
  id: "h1",
  title: "Exam break",
  startDate: day("2026-11-11"),
  endDate: day("2026-11-11"),
  isRecurring: false,
  appliesToStudents: true,
  appliesToTeachers: true,
  appliesToStaff: false,
};

const record = (overrides: Partial<StaffRecord>): StaffRecord => ({
  employeeId: teacherId,
  date: day("2026-11-16"),
  status: "PRESENT",
  checkIn: null,
  checkOut: null,
  lateMinutes: null,
  remarks: null,
  holidayOverride: false,
  recordedByName: "Clerk",
  createdAt: day("2026-11-16"),
  ...overrides,
});

type Fixture = Readonly<{
  existing?: readonly StaffRecord[];
  rules?: readonly HolidayRule[];
  updateScope?: BranchScope;
  leaves?: readonly ApprovedLeave[];
}>;

const createService = (fixture: Fixture = {}) => {
  const saved: { rows: readonly unknown[] }[] = [];
  const events: PersistedAuditEvent[] = [];
  const repository: StaffAttendanceRepository = {
    branchExists: async (branchId) => branchId === mugdaId,
    findRoster: async (_branch, _from, to) =>
      roster.filter((employee) => !employee.joiningDate || employee.joiningDate <= to),
    findRecords: async (_branch, from, to) =>
      (fixture.existing ?? []).filter((row) => row.date >= from && row.date <= to),
    findApprovedLeaves: async () => fixture.leaves ?? [],
    saveSheet: async (_branch, _date, rows) => void saved.push({ rows }),
  };
  const access: AccessScope = {
    scopeFor: async () => fixture.updateScope ?? { kind: "assigned", branchIds: [mugdaId] },
    permissionsAt: async () => new Set(),
  };
  const service = createStaffAttendanceService({
    repository,
    access,
    holidayRules: async () => fixture.rules ?? [],
    today: () => day("2026-11-17"),
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, saved, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const entry = (employeeId: string, overrides: Record<string, unknown> = {}) => ({
  employeeId,
  status: "PRESENT" as const,
  checkIn: null as string | null,
  checkOut: null as string | null,
  remarks: null as string | null,
  ...overrides,
});

describe("staff attendance helpers", () => {
  it("converts Dhaka clock times to instants and back", () => {
    const instant = clockToInstant(day("2026-11-16"), "08:20");
    assert.equal(instant.toISOString(), "2026-11-16T02:20:00.000Z");
    assert.equal(instantToClock(instant), "08:20");
  });

  it("counts late minutes from the shift's late threshold", () => {
    assert.equal(lateMinutesFor(morning, "08:40"), 25);
    assert.equal(lateMinutesFor(morning, "08:05"), 0);
    assert.equal(lateMinutesFor({ ...morning, lateAfter: null }, "08:10"), 10);
    assert.equal(lateMinutesFor(null, "09:00"), null);
    assert.equal(lateMinutesFor(morning, null), null);
  });
});

describe("staff attendance sheet", () => {
  it("lists the roster with records, times, and per-group holiday flags", async () => {
    const { service } = createService({
      rules: [teacherBreak],
      existing: [
        record({
          date: day("2026-11-11"),
          status: "LATE",
          checkIn: clockToInstant(day("2026-11-11"), "08:30"),
          lateMinutes: 15,
        }),
      ],
    });
    const sheet = await service.getSheet(mugdaId, day("2026-11-11"));
    assert.equal(sheet.employees.length, 2);
    assert.equal(sheet.employees[0]?.record?.checkIn, "08:30");
    assert.equal(sheet.employees[0]?.isHoliday, true);
    assert.equal(sheet.employees[1]?.isHoliday, false);
    assert.equal(sheet.holiday.isHoliday, true);
    assert.equal(sheet.holiday.staff.length, 0);
    assert.deepEqual(sheet.summary, {
      present: 0,
      absent: 0,
      late: 1,
      leave: 0,
      unmarked: 1,
      total: 2,
    });
  });

  it("rejects an unknown branch", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.getSheet("11111111-2222-4333-8444-555555555555", day("2026-11-16")),
      hasCode("BRANCH_NOT_FOUND"),
    );
  });
});

describe("saving staff attendance", () => {
  it("saves new records with late minutes, drops times for absences, and audits", async () => {
    const { service, saved, events } = createService();
    await service.saveSheet(
      actorId,
      mugdaId,
      {
        date: day("2026-11-16"),
        confirmHoliday: false,
        entries: [
          entry(teacherId, { status: "LATE", checkIn: "08:40", checkOut: "14:05" }),
          entry(staffId, { status: "ABSENT", checkIn: "09:00", remarks: "Sick" }),
        ],
      },
      context,
    );
    const rows = saved[0]?.rows as {
      status: string;
      lateMinutes: number | null;
      checkIn: Date | null;
      shiftId: string | null;
    }[];
    assert.equal(rows[0]?.lateMinutes, 25);
    assert.equal(rows[0]?.shiftId, "shift-1");
    assert.equal(rows[1]?.checkIn, null);
    assert.equal(rows[1]?.lateMinutes, null);
    assert.equal(events[0]?.action, "STAFF_ATTENDANCE_RECORDED");
    assert.equal(events[0]?.entityType, "Branch");
  });

  it("refuses a future date", async () => {
    const { service } = createService();
    await assert.rejects(
      () =>
        service.saveSheet(
          actorId,
          mugdaId,
          { date: day("2026-11-18"), confirmHoliday: false, entries: [entry(teacherId)] },
          context,
        ),
      hasCode("ATTENDANCE_FUTURE_DATE"),
    );
  });

  it("refuses an employee who had not joined yet", async () => {
    const { service } = createService();
    await assert.rejects(
      () =>
        service.saveSheet(
          actorId,
          mugdaId,
          { date: day("2026-11-05"), confirmHoliday: false, entries: [entry(staffId)] },
          context,
        ),
      hasCode("STAFF_ATTENDANCE_EMPLOYEE_NOT_ON_ROSTER"),
    );
  });

  it("asks for confirmation on Friday and marks the override once confirmed", async () => {
    const { service, saved } = createService();
    const input = {
      date: day("2026-11-13"),
      confirmHoliday: false,
      entries: [entry(teacherId), entry(staffId)],
    };
    await assert.rejects(
      () => service.saveSheet(actorId, mugdaId, input, context),
      hasCode("ATTENDANCE_ON_HOLIDAY"),
    );
    assert.equal(saved.length, 0);
    await service.saveSheet(actorId, mugdaId, { ...input, confirmHoliday: true }, context);
    const rows = saved[0]?.rows as { holidayOverride: boolean }[];
    assert.deepEqual(
      rows.map((row) => row.holidayOverride),
      [true, true],
    );
  });

  it("applies a teachers-only holiday to teachers but not staff", async () => {
    const { service, saved } = createService({ rules: [teacherBreak] });
    await service.saveSheet(
      actorId,
      mugdaId,
      { date: day("2026-11-11"), confirmHoliday: false, entries: [entry(staffId)] },
      context,
    );
    assert.equal(saved.length, 1);
    await assert.rejects(
      () =>
        service.saveSheet(
          actorId,
          mugdaId,
          { date: day("2026-11-11"), confirmHoliday: false, entries: [entry(teacherId)] },
          context,
        ),
      hasCode("ATTENDANCE_ON_HOLIDAY"),
    );
  });

  it("needs staff-attendance.update to change a saved record", async () => {
    const existing = [record({ status: "PRESENT" })];
    const denied = createService({ existing, updateScope: { kind: "assigned", branchIds: [] } });
    await assert.rejects(
      () =>
        denied.service.saveSheet(
          actorId,
          mugdaId,
          {
            date: day("2026-11-16"),
            confirmHoliday: false,
            entries: [entry(teacherId, { status: "ABSENT" })],
          },
          context,
        ),
      hasCode("ATTENDANCE_UPDATE_FORBIDDEN"),
    );

    // Re-saving the same values is not a correction.
    const same = createService({ existing, updateScope: { kind: "assigned", branchIds: [] } });
    await same.service.saveSheet(
      actorId,
      mugdaId,
      { date: day("2026-11-16"), confirmHoliday: false, entries: [entry(teacherId)] },
      context,
    );
    assert.equal(same.events[0]?.action, "STAFF_ATTENDANCE_RECORDED");

    const allowed = createService({ existing });
    await allowed.service.saveSheet(
      actorId,
      mugdaId,
      {
        date: day("2026-11-16"),
        confirmHoliday: false,
        entries: [entry(teacherId, { status: "ABSENT" })],
      },
      context,
    );
    assert.equal(allowed.events[0]?.action, "STAFF_ATTENDANCE_CORRECTED");
  });
});

describe("monthly staff summary", () => {
  it("counts working days per group, statuses, unmarked days, and late minutes", async () => {
    const { service } = createService({
      rules: [teacherBreak],
      existing: [
        record({ date: day("2026-11-15"), status: "LATE", lateMinutes: 10 }),
        record({ date: day("2026-11-16"), status: "LATE", lateMinutes: 5 }),
        record({ date: day("2026-11-13"), status: "PRESENT", holidayOverride: true }),
        record({ employeeId: staffId, date: day("2026-11-16"), status: "ABSENT" }),
      ],
    });
    const summary = await service.getMonthlySummary(mugdaId, "2026-11");
    // 1–17 November: 17 days, Fridays 6 and 13 off; teachers also lose 11 November.
    assert.equal(summary.to, "2026-11-17");
    assert.deepEqual(summary.workingDays, { teachers: 14, staff: 15 });
    const teacher = summary.employees.find((employee) => employee.employeeId === teacherId);
    assert.equal(teacher?.workingDays, 14);
    assert.equal(teacher?.late, 2);
    assert.equal(teacher?.present, 1);
    assert.equal(teacher?.holidayWorked, 1);
    assert.equal(teacher?.lateMinutes, 15);
    assert.equal(teacher?.unmarked, 12);
    // Joined 10 November: working days 10, 11, 12, 14, 15, 16, 17.
    const staff = summary.employees.find((employee) => employee.employeeId === staffId);
    assert.equal(staff?.workingDays, 7);
    assert.equal(staff?.absent, 1);
    assert.equal(staff?.unmarked, 6);
  });

  it("counts approved leave instead of unmarked, and unpaid leave days for payroll", async () => {
    const { service } = createService({
      leaves: [
        {
          requestId: "lr-1",
          employeeId: staffId,
          fromDate: day("2026-11-14"),
          toDate: day("2026-11-17"),
          leaveType: "Unpaid",
          isPaid: false,
        },
      ],
      existing: [record({ employeeId: staffId, date: day("2026-11-16"), status: "LEAVE" })],
    });
    const summary = await service.getMonthlySummary(mugdaId, "2026-11");
    const staff = summary.employees.find((employee) => employee.employeeId === staffId);
    // Working days 10, 11, 12, 14, 15, 16, 17; leave covers 14–17 (16 already recorded).
    assert.equal(staff?.leave, 1);
    assert.equal(staff?.onApprovedLeave, 3);
    assert.equal(staff?.unmarked, 3);
    assert.equal(staff?.unpaidLeaveDays, 4);

    const sheet = await service.getSheet(mugdaId, day("2026-11-15"));
    const row = sheet.employees.find((employee) => employee.employeeId === staffId);
    assert.deepEqual(row?.approvedLeave, { requestId: "lr-1", leaveType: "Unpaid", isPaid: false });
  });

  it("refuses a month that has not started", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.getMonthlySummary(mugdaId, "2026-12"),
      hasCode("ATTENDANCE_FUTURE_MONTH"),
    );
  });
});
