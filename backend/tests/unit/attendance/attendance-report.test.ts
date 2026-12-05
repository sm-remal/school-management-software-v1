import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  AttendanceReportRepository,
  ReportEnrollment,
  SectionContext,
} from "../../../src/modules/attendance/attendance.interface";
import {
  percentageOf,
  summarizeStudent,
} from "../../../src/modules/attendance/attendance-report.calculations";
import { createAttendanceReportService } from "../../../src/modules/attendance/attendance-report.service";
import type { HolidayRule } from "../../../src/modules/holidays/holiday.calendar";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const otherBranch = "33776e6d-4d5d-4347-a94e-7f261b451ece";

describe("attendance arithmetic", () => {
  const days = [
    "2026-11-01",
    "2026-11-02",
    "2026-11-03",
    "2026-11-04",
    "2026-11-05",
    "2026-11-06",
  ].map((date) => ({
    date,
    isSchoolDay: date !== "2026-11-06", // Friday
  }));

  it("counts statuses, skips holidays, and leaves leave and unmarked days out of the percentage", () => {
    const summary = summarizeStudent(days, {
      enrolledFrom: "2026-01-01",
      enrolledTo: null,
      records: new Map([
        ["2026-11-01", "PRESENT"],
        ["2026-11-02", "LATE"],
        ["2026-11-03", "ABSENT"],
        ["2026-11-06", "PRESENT"], // make-up class on Friday: shown, not counted
      ]),
      leaveDates: new Set(["2026-11-04"]),
    });
    assert.deepEqual(summary.marks, [
      "PRESENT",
      "LATE",
      "ABSENT",
      "APPROVED_LEAVE",
      "UNMARKED",
      "PRESENT",
    ]);
    assert.equal(summary.schoolDays, 5);
    assert.equal(summary.present, 1);
    assert.equal(summary.leave, 1);
    assert.equal(summary.unmarked, 1);
    // (1 present + 1 late) / (2 + 1 absent) = 66.7%
    assert.equal(summary.percentage, 66.7);
  });

  it("tracks absence streaks: unmarked days are skipped, leave ends a streak", () => {
    const streakDays = ["d1", "d2", "d3", "d4", "d5", "d6"].map((date) => ({
      date,
      isSchoolDay: true,
    }));
    const summary = summarizeStudent(streakDays, {
      enrolledFrom: "d0",
      enrolledTo: null,
      records: new Map([
        ["d1", "ABSENT"],
        ["d2", "ABSENT"],
        ["d3", "LEAVE"],
        ["d4", "ABSENT"],
        // d5 unmarked
        ["d6", "ABSENT"],
      ]),
      leaveDates: new Set(),
    });
    assert.equal(summary.longestAbsentStreak, 2);
    assert.equal(summary.currentAbsentStreak, 2);
  });

  it("ignores days outside the enrollment", () => {
    const summary = summarizeStudent(days, {
      enrolledFrom: "2026-11-03",
      enrolledTo: "2026-11-04",
      records: new Map([["2026-11-03", "PRESENT"]]),
      leaveDates: new Set(),
    });
    assert.equal(summary.schoolDays, 2);
    assert.equal(summary.marks[0], "NOT_ENROLLED");
    assert.equal(summary.percentage, 100);
  });

  it("gives no percentage when nothing is marked", () => {
    assert.equal(percentageOf(0, 0, 0), null);
  });
});

const section: SectionContext = {
  id: "sec-a",
  branchId: mugdaId,
  name: "A",
  status: "ACTIVE",
  className: "Class 12",
  academicYear: {
    name: "2026",
    status: "ACTIVE",
    startDate: day("2026-01-01"),
    endDate: day("2026-12-31"),
  },
};

const enrollment = (overrides: Partial<ReportEnrollment>): ReportEnrollment => ({
  studentId: "st-1",
  studentNumber: "MUGDA-26-0001",
  fullName: "Hossain Ahmed",
  phone: null,
  rollNumber: "1",
  startDate: day("2026-01-01"),
  endDate: null,
  className: "Class 12",
  sectionId: "sec-a",
  sectionName: "A",
  ...overrides,
});

// Exam break for students on 2026-11-11.
const examBreak: HolidayRule = {
  id: "h1",
  title: "Exam break",
  startDate: day("2026-11-11"),
  endDate: day("2026-11-11"),
  isRecurring: false,
  appliesToStudents: true,
  appliesToTeachers: false,
  appliesToStaff: false,
};

const createService = (overrides: Partial<AttendanceReportRepository> = {}) => {
  const repository: AttendanceReportRepository = {
    findSection: async () => section,
    sectionEnrollments: async () => [
      enrollment({ studentId: "st-10", rollNumber: "10", fullName: "Bilal" }),
      enrollment({ studentId: "st-2", rollNumber: "2", fullName: "Abdullah" }),
    ],
    branchEnrollments: async () => [
      enrollment({ studentId: "st-away", fullName: "Away", rollNumber: "3" }),
      enrollment({ studentId: "st-ok", fullName: "Regular", rollNumber: "4" }),
    ],
    records: async (studentIds) => {
      const rows: { studentId: string; date: Date; status: string }[] = [];
      if (studentIds.includes("st-2")) {
        rows.push({ studentId: "st-2", date: day("2026-11-02"), status: "PRESENT" });
        rows.push({ studentId: "st-2", date: day("2026-11-03"), status: "ABSENT" });
      }
      if (studentIds.includes("st-away")) {
        for (const date of ["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17"]) {
          rows.push({ studentId: "st-away", date: day(date), status: "ABSENT" });
        }
      }
      if (studentIds.includes("st-ok")) {
        for (const date of ["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17"]) {
          rows.push({ studentId: "st-ok", date: day(date), status: "PRESENT" });
        }
      }
      if (studentIds.includes("st-1")) {
        rows.push({ studentId: "st-1", date: day("2026-10-05"), status: "PRESENT" });
        rows.push({ studentId: "st-1", date: day("2026-11-02"), status: "ABSENT" });
      }
      return rows;
    },
    approvedLeaves: async (studentIds) =>
      studentIds.includes("st-10")
        ? [{ studentId: "st-10", fromDate: day("2026-11-01"), toDate: day("2026-11-02") }]
        : [],
    findStudent: async (studentId) => ({
      id: studentId,
      branchId: mugdaId,
      studentNumber: "MUGDA-26-0001",
      fullName: "Hossain Ahmed",
    }),
    studentEnrollments: async () => [
      {
        ...enrollment({ startDate: day("2026-10-01") }),
        year: { id: "y26", name: "2026", startDate: day("2026-01-01"), endDate: day("2026-12-31") },
      },
    ],
    ...overrides,
  };
  return createAttendanceReportService({
    repository,
    holidayRules: async () => [examBreak],
    today: () => day("2026-11-17"),
  });
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

describe("monthly section report", () => {
  it("builds a grid up to today, roll order, holidays, approved leave and totals", async () => {
    const report = await createService().monthlyReport(mugdaId, "sec-a", "2026-11");
    assert.equal(report.from, "2026-11-01");
    assert.equal(report.to, "2026-11-17");
    assert.equal(report.days.length, 17);
    // Fridays 6 and 13 plus the exam break on the 11th.
    assert.equal(report.schoolDays, 14);
    assert.equal(report.days.find((entry) => entry.date === "2026-11-11")?.holiday, "Exam break");
    assert.deepEqual(
      report.students.map((student) => student.rollNumber),
      ["2", "10"],
    );
    const bilal = report.students[1];
    assert.equal(bilal?.leave, 2);
    assert.equal(bilal?.marks[0], "APPROVED_LEAVE");
    assert.equal(report.totals.percentage, 50);
  });

  it("refuses a future month, a month outside the year, and another branch's section", async () => {
    const service = createService();
    await assert.rejects(
      () => service.monthlyReport(mugdaId, "sec-a", "2026-12"),
      hasCode("ATTENDANCE_FUTURE_MONTH"),
    );
    await assert.rejects(
      () => service.monthlyReport(mugdaId, "sec-a", "2025-11"),
      hasCode("ATTENDANCE_OUTSIDE_YEAR"),
    );
    await assert.rejects(
      () =>
        createService({
          findSection: async () => ({ ...section, branchId: otherBranch }),
        }).monthlyReport(mugdaId, "sec-a", "2026-11"),
      hasCode("SECTION_NOT_FOUND"),
    );
  });
});

describe("absence alerts", () => {
  it("flags a running absence streak and low attendance, not regular students", async () => {
    const result = await createService().alerts(mugdaId, { minStreak: 3, belowPercent: 75 });
    assert.equal(result.to, "2026-11-17");
    assert.deepEqual(
      result.students.map((student) => student.fullName),
      ["Away"],
    );
    assert.equal(result.students[0]?.currentAbsentStreak, 4);
    // 4 marked days is below the 5-day minimum, so only the streak is reported.
    assert.deepEqual(result.students[0]?.reasons, ["ABSENT_STREAK"]);
  });
});

describe("student report", () => {
  it("summarises the year by month from the enrollment start", async () => {
    const report = await createService().studentReport(mugdaId, "st-1");
    assert.equal(report.academicYear?.name, "2026");
    assert.deepEqual(
      report.months.map((month) => month.month),
      ["2026-10", "2026-11"],
    );
    assert.equal(report.totals?.present, 1);
    assert.equal(report.totals?.absent, 1);
    assert.equal(report.totals?.percentage, 50);
  });

  it("hides a student from another branch", async () => {
    await assert.rejects(
      () =>
        createService({
          findStudent: async () => ({
            id: "x",
            branchId: otherBranch,
            studentNumber: "X",
            fullName: "X",
          }),
        }).studentReport(mugdaId, "x"),
      hasCode("STUDENT_NOT_FOUND"),
    );
  });
});
