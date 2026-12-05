import { prisma } from "../../lib/prisma";
import { yearRosterStatus, yearRosterStudentStatus } from "../../utility/enrollmentRoster";
import { AppError } from "../../utility/AppError";
import { toDateText } from "../../utility/fieldSchemas";
import { type HolidayRule, holidayReasons } from "../holidays/holiday.calendar";
import { prismaHolidayRepository } from "../holidays/holiday.service";
import type {
  AttendanceReportRepository,
  ReportDay,
  ReportEnrollment,
  StudentSummary,
} from "./attendance.interface";
import { prismaAttendanceRepository } from "./attendance.service";
import {
  dateKey,
  datesBetween,
  percentageOf,
  summarizeStudent,
} from "./attendance-report.calculations";

// Read-only attendance reports built from saved records, approved student
// leave and the holiday calendar. See docs/ATTENDANCE.md, "Reports".

const enrollmentSelect = {
  rollNumber: true,
  startDate: true,
  endDate: true,
  sectionId: true,
  class: { select: { name: true } },
  section: { select: { name: true } },
  student: { select: { id: true, studentNumber: true, fullName: true, phone: true } },
} as const;

type EnrollmentRow = Readonly<{
  rollNumber: string | null;
  startDate: Date;
  endDate: Date | null;
  sectionId: string | null;
  class: { name: string };
  section: { name: string } | null;
  student: { id: string; studentNumber: string; fullName: string; phone: string | null };
}>;

const toEnrollment = (row: EnrollmentRow): ReportEnrollment => ({
  studentId: row.student.id,
  studentNumber: row.student.studentNumber,
  fullName: row.student.fullName,
  phone: row.student.phone,
  rollNumber: row.rollNumber,
  startDate: row.startDate,
  endDate: row.endDate,
  className: row.class.name,
  sectionId: row.sectionId,
  sectionName: row.section?.name ?? null,
});

const prismaAttendanceReportRepository: AttendanceReportRepository = {
  findSection: (sectionId) => prismaAttendanceRepository.findSection(sectionId),
  async sectionEnrollments(sectionId, from, to) {
    const rows = await prisma.enrollment.findMany({
      where: {
        sectionId,
        startDate: { lte: to },
        OR: [{ endDate: null }, { endDate: { gte: from } }],
      },
      select: enrollmentSelect,
    });
    return rows.map(toEnrollment);
  },
  async branchEnrollments(branchId, date, filters) {
    const rows = await prisma.enrollment.findMany({
      where: {
        branchId,
        status: yearRosterStatus,
        sectionId: filters.sectionId ?? { not: null },
        ...(filters.classId ? { classId: filters.classId } : {}),
        startDate: { lte: date },
        OR: [{ endDate: null }, { endDate: { gte: date } }],
        student: { status: yearRosterStudentStatus },
      },
      select: enrollmentSelect,
    });
    return rows.map(toEnrollment);
  },
  records: (studentIds, from, to) =>
    prisma.studentAttendance.findMany({
      where: { studentId: { in: [...studentIds] }, date: { gte: from, lte: to } },
      select: { studentId: true, date: true, status: true },
    }),
  approvedLeaves: (studentIds, from, to) =>
    prisma.studentLeave.findMany({
      where: {
        studentId: { in: [...studentIds] },
        status: "APPROVED",
        fromDate: { lte: to },
        toDate: { gte: from },
      },
      select: { studentId: true, fromDate: true, toDate: true },
    }),
  findStudent: (studentId) =>
    prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, branchId: true, studentNumber: true, fullName: true },
    }),
  async studentEnrollments(studentId) {
    const rows = await prisma.enrollment.findMany({
      where: { studentId },
      orderBy: { startDate: "desc" },
      select: {
        ...enrollmentSelect,
        academicYear: { select: { id: true, name: true, startDate: true, endDate: true } },
      },
    });
    return rows.map((row) => ({ ...toEnrollment(row), year: row.academicYear }));
  },
};

const error = (status: number, code: string, message: string) =>
  new AppError(status, message, { code });

const dhakaToday = (): Date =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}T00:00:00.000Z`,
  );

const earliest = (...dates: Date[]) => new Date(Math.min(...dates.map((date) => date.getTime())));
const latest = (...dates: Date[]) => new Date(Math.max(...dates.map((date) => date.getTime())));

// Numeric roll order (2 before 10); students without a roll go last by name.
const byRoll = (
  left: { rollNumber: string | null; fullName: string },
  right: { rollNumber: string | null; fullName: string },
) => {
  const a = left.rollNumber === null ? Number.POSITIVE_INFINITY : Number(left.rollNumber);
  const b = right.rollNumber === null ? Number.POSITIVE_INFINITY : Number(right.rollNumber);
  if (a !== b && !Number.isNaN(a) && !Number.isNaN(b)) return a - b;
  return (
    (left.rollNumber ?? "~").localeCompare(right.rollNumber ?? "~") ||
    left.fullName.localeCompare(right.fullName)
  );
};

type AttendanceReportServiceOptions = Readonly<{
  repository?: AttendanceReportRepository;
  holidayRules?: (from: Date, to: Date) => Promise<readonly HolidayRule[]>;
  today?: () => Date;
}>;

const createAttendanceReportService = (options: AttendanceReportServiceOptions = {}) => {
  const repository = options.repository ?? prismaAttendanceReportRepository;
  const holidayRules =
    options.holidayRules ??
    ((from: Date, to: Date) => prismaHolidayRepository.findActiveCandidates(from, to));
  const today = options.today ?? dhakaToday;

  // Calendar for the range: school day or holiday (with the holiday names).
  const calendar = async (from: Date, to: Date) => {
    const rules = await holidayRules(from, to);
    return datesBetween(from, to).map((date) => {
      const reasons = holidayReasons(date, rules, "students");
      return {
        date: dateKey(date),
        weekday: date.getUTCDay(),
        isSchoolDay: reasons.length === 0,
        holiday:
          reasons.length === 0
            ? null
            : reasons
                .map((reason) => (reason.type === "WEEKLY" ? "Weekly holiday" : reason.title))
                .join(", "),
      };
    });
  };

  // Records and approved-leave dates per student for the range.
  const studentData = async (studentIds: readonly string[], from: Date, to: Date) => {
    const [records, leaves] = await Promise.all([
      repository.records(studentIds, from, to),
      repository.approvedLeaves(studentIds, from, to),
    ]);
    const recordMap = new Map<string, Map<string, string>>();
    for (const row of records) {
      const map = recordMap.get(row.studentId) ?? new Map<string, string>();
      map.set(dateKey(row.date), row.status);
      recordMap.set(row.studentId, map);
    }
    const leaveMap = new Map<string, Set<string>>();
    for (const leave of leaves) {
      const set = leaveMap.get(leave.studentId) ?? new Set<string>();
      for (const date of datesBetween(latest(leave.fromDate, from), earliest(leave.toDate, to))) {
        set.add(dateKey(date));
      }
      leaveMap.set(leave.studentId, set);
    }
    return {
      recordsOf: (studentId: string): ReadonlyMap<string, string> =>
        recordMap.get(studentId) ?? new Map(),
      leavesOf: (studentId: string): ReadonlySet<string> => leaveMap.get(studentId) ?? new Set(),
    };
  };

  const totalsOf = (summaries: readonly StudentSummary[]) => {
    const sum = (key: "present" | "late" | "absent" | "leave" | "unmarked") =>
      summaries.reduce((total, summary) => total + summary[key], 0);
    const present = sum("present");
    const late = sum("late");
    const absent = sum("absent");
    return {
      present,
      late,
      absent,
      leave: sum("leave"),
      unmarked: sum("unmarked"),
      percentage: percentageOf(present, late, absent),
    };
  };

  // One section, one month: a day-by-day grid and per-student totals.
  const monthlyReport = async (branchId: string, sectionId: string, month: string) => {
    const section = await repository.findSection(sectionId);
    if (!section || section.branchId !== branchId) {
      throw error(404, "SECTION_NOT_FOUND", "The requested section was not found");
    }
    const first = new Date(`${month}-01T00:00:00.000Z`);
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
    if (first > today())
      throw error(422, "ATTENDANCE_FUTURE_MONTH", "The month has not started yet");
    const from = latest(first, section.academicYear.startDate);
    const to = earliest(last, today(), section.academicYear.endDate);
    if (from > to) {
      throw error(
        422,
        "ATTENDANCE_OUTSIDE_YEAR",
        `The month is outside the ${section.academicYear.name} academic year`,
      );
    }

    const [days, enrollments] = await Promise.all([
      calendar(from, to),
      repository.sectionEnrollments(sectionId, from, to),
    ]);
    const data = await studentData(
      enrollments.map((enrollment) => enrollment.studentId),
      from,
      to,
    );
    const reportDays: ReportDay[] = days;
    const students = [...enrollments].sort(byRoll).map((enrollment) => {
      const summary = summarizeStudent(reportDays, {
        enrolledFrom: dateKey(enrollment.startDate),
        enrolledTo: enrollment.endDate ? dateKey(enrollment.endDate) : null,
        records: data.recordsOf(enrollment.studentId),
        leaveDates: data.leavesOf(enrollment.studentId),
      });
      return {
        studentId: enrollment.studentId,
        studentNumber: enrollment.studentNumber,
        fullName: enrollment.fullName,
        rollNumber: enrollment.rollNumber,
        ...summary,
      };
    });

    return {
      section: {
        id: section.id,
        name: section.name,
        className: section.className,
        academicYear: section.academicYear.name,
      },
      month,
      from: toDateText(from),
      to: toDateText(to),
      days,
      schoolDays: days.filter((day) => day.isSchoolDay).length,
      students,
      totals: totalsOf(students),
    };
  };

  // Students absent several school days in a row (still running), or below a
  // percentage over the last 30 days.
  const alerts = async (
    branchId: string,
    input: Readonly<{
      date?: Date | undefined;
      classId?: string | undefined;
      sectionId?: string | undefined;
      minStreak: number;
      belowPercent: number;
    }>,
  ) => {
    const end = earliest(input.date ?? today(), today());
    const start = new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000);
    const enrollments = await repository.branchEnrollments(branchId, end, {
      classId: input.classId,
      sectionId: input.sectionId,
    });
    const [days, data] = await Promise.all([
      calendar(start, end),
      studentData(
        enrollments.map((enrollment) => enrollment.studentId),
        start,
        end,
      ),
    ]);
    // Need a few marked days before a percentage means anything.
    const minimumMarked = 5;
    const flagged = enrollments
      .map((enrollment) => {
        const summary = summarizeStudent(days, {
          enrolledFrom: dateKey(enrollment.startDate),
          enrolledTo: enrollment.endDate ? dateKey(enrollment.endDate) : null,
          records: data.recordsOf(enrollment.studentId),
          leaveDates: data.leavesOf(enrollment.studentId),
        });
        const marked = summary.present + summary.late + summary.absent;
        const reasons: ("ABSENT_STREAK" | "LOW_ATTENDANCE")[] = [];
        if (summary.currentAbsentStreak >= input.minStreak) reasons.push("ABSENT_STREAK");
        if (
          summary.percentage !== null &&
          marked >= minimumMarked &&
          summary.percentage < input.belowPercent
        ) {
          reasons.push("LOW_ATTENDANCE");
        }
        return { enrollment, summary, reasons };
      })
      .filter((row) => row.reasons.length > 0)
      .sort(
        (left, right) =>
          right.summary.currentAbsentStreak - left.summary.currentAbsentStreak ||
          (left.summary.percentage ?? 100) - (right.summary.percentage ?? 100),
      );

    return {
      from: toDateText(start),
      to: toDateText(end),
      minStreak: input.minStreak,
      belowPercent: input.belowPercent,
      students: flagged.map(({ enrollment, summary, reasons }) => ({
        studentId: enrollment.studentId,
        studentNumber: enrollment.studentNumber,
        fullName: enrollment.fullName,
        phone: enrollment.phone,
        className: enrollment.className,
        sectionId: enrollment.sectionId,
        sectionName: enrollment.sectionName,
        rollNumber: enrollment.rollNumber,
        reasons,
        currentAbsentStreak: summary.currentAbsentStreak,
        percentage: summary.percentage,
        present: summary.present,
        late: summary.late,
        absent: summary.absent,
        leave: summary.leave,
      })),
    };
  };

  // One student, one academic year, month by month.
  const studentReport = async (branchId: string, studentId: string, academicYearId?: string) => {
    const student = await repository.findStudent(studentId);
    if (!student || student.branchId !== branchId) {
      throw error(404, "STUDENT_NOT_FOUND", "The requested student was not found");
    }
    const enrollments = await repository.studentEnrollments(studentId);
    const years = [
      ...new Map(enrollments.map((enrollment) => [enrollment.year.id, enrollment.year])).values(),
    ];
    const year = academicYearId
      ? years.find((candidate) => candidate.id === academicYearId)
      : years[0];
    if (!year) {
      return {
        student: {
          id: student.id,
          studentNumber: student.studentNumber,
          fullName: student.fullName,
        },
        years: years.map(({ id, name }) => ({ id, name })),
        academicYear: null,
        months: [],
        totals: null,
      };
    }
    const inYear = enrollments.filter((enrollment) => enrollment.year.id === year.id);
    // Section changes inside the year: count from the first start to the last end.
    const enrolledFrom = earliest(...inYear.map((enrollment) => enrollment.startDate));
    const enrolledTo = inYear.some((enrollment) => enrollment.endDate === null)
      ? null
      : latest(...inYear.map((enrollment) => enrollment.endDate as Date));
    const from = latest(year.startDate, enrolledFrom);
    const to = earliest(year.endDate, today(), enrolledTo ?? year.endDate);
    const current = inYear[0];

    const base = {
      student: { id: student.id, studentNumber: student.studentNumber, fullName: student.fullName },
      years: years.map(({ id, name }) => ({ id, name })),
      academicYear: { id: year.id, name: year.name },
      placement: current
        ? {
            className: current.className,
            sectionName: current.sectionName,
            rollNumber: current.rollNumber,
          }
        : null,
    };
    if (from > to) return { ...base, months: [], totals: null };

    const [days, data] = await Promise.all([
      calendar(from, to),
      studentData([studentId], from, to),
    ]);
    const input = {
      enrolledFrom: dateKey(enrolledFrom),
      enrolledTo: enrolledTo ? dateKey(enrolledTo) : null,
      records: data.recordsOf(studentId),
      leaveDates: data.leavesOf(studentId),
    };
    const byMonth = new Map<string, typeof days>();
    for (const day of days) {
      const key = day.date.slice(0, 7);
      byMonth.set(key, [...(byMonth.get(key) ?? []), day]);
    }
    const months = [...byMonth.entries()].map(([month, monthDays]) => {
      const { marks: _marks, ...summary } = summarizeStudent(monthDays, input);
      return { month, ...summary };
    });
    const { marks: _marks, ...totals } = summarizeStudent(days, input);
    return { ...base, from: toDateText(from), to: toDateText(to), months, totals };
  };

  return { alerts, monthlyReport, studentReport };
};

const attendanceReportService = createAttendanceReportService();

export type { AttendanceReportServiceOptions };
export { attendanceReportService, createAttendanceReportService, prismaAttendanceReportRepository };
