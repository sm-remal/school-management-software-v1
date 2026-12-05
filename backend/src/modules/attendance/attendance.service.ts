import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { yearRosterStatus, yearRosterStudentStatus } from "../../utility/enrollmentRoster";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { toDateText } from "../../utility/fieldSchemas";
import type { HolidayReason } from "../holidays/holiday.calendar";
import { holidayService } from "../holidays/holiday.service";
import type { AccessScope } from "../users/user.interface";
import { prismaAccessScope } from "../users/user.repository";
import type {
  AttendanceRepository,
  AttendanceStatus,
  AuditContext,
  RosterEntry,
  SaveEntry,
  SectionContext,
} from "./attendance.interface";
import type { SmsHooks } from "../sms/sms.interface";
import { noSmsHooks, smsHooks } from "../sms/sms.notify";

const prismaAttendanceRepository: AttendanceRepository = {
  async findSection(sectionId) {
    const section = await prisma.section.findUnique({
      where: { id: sectionId },
      select: {
        id: true,
        branchId: true,
        name: true,
        status: true,
        class: { select: { name: true } },
        academicYear: { select: { name: true, status: true, startDate: true, endDate: true } },
      },
    });
    return section
      ? {
          id: section.id,
          branchId: section.branchId,
          name: section.name,
          status: section.status,
          className: section.class.name,
          academicYear: section.academicYear,
        }
      : null;
  },
  async findRoster(sectionId, date) {
    const enrollments = await prisma.enrollment.findMany({
      where: {
        sectionId,
        status: yearRosterStatus,
        startDate: { lte: date },
        OR: [{ endDate: null }, { endDate: { gte: date } }],
        student: { status: yearRosterStudentStatus },
      },
      select: {
        id: true,
        rollNumber: true,
        student: { select: { id: true, studentNumber: true, fullName: true } },
      },
    });
    return enrollments
      .map((enrollment) => ({
        studentId: enrollment.student.id,
        enrollmentId: enrollment.id,
        studentNumber: enrollment.student.studentNumber,
        fullName: enrollment.student.fullName,
        rollNumber: enrollment.rollNumber,
      }))
      .sort((left, right) => {
        // Numeric roll order (2 before 10); students without a roll go last by name.
        const a = left.rollNumber === null ? Number.POSITIVE_INFINITY : Number(left.rollNumber);
        const b = right.rollNumber === null ? Number.POSITIVE_INFINITY : Number(right.rollNumber);
        if (a !== b && !Number.isNaN(a) && !Number.isNaN(b)) return a - b;
        return (
          (left.rollNumber ?? "~").localeCompare(right.rollNumber ?? "~") ||
          left.fullName.localeCompare(right.fullName)
        );
      });
  },
  async findRecords(studentIds, date) {
    const rows = await prisma.studentAttendance.findMany({
      where: { studentId: { in: [...studentIds] }, date },
      select: {
        studentId: true,
        status: true,
        remarks: true,
        holidayOverride: true,
        createdAt: true,
        recordedBy: { select: { name: true } },
      },
    });
    return rows.map(({ recordedBy, ...row }) => ({
      ...row,
      recordedByName: recordedBy?.name ?? null,
    }));
  },
  async findApprovedLeaves(studentIds, date) {
    const rows = await prisma.studentLeave.findMany({
      where: {
        studentId: { in: [...studentIds] },
        status: "APPROVED",
        fromDate: { lte: date },
        toDate: { gte: date },
      },
      select: { id: true, studentId: true, reason: true },
    });
    return rows.map((row) => ({ requestId: row.id, studentId: row.studentId, reason: row.reason }));
  },
  // One INSERT … ON CONFLICT for the whole section instead of one upsert per
  // student (performance review 13.5: ~260 ms per round trip in development).
  // Every value is a bound parameter; row triggers still run for each row.
  async saveSheet(branchId, date, entries, recordedById, holidayOverride) {
    if (entries.length === 0) return;
    const day = date.toISOString().slice(0, 10);
    const values = Prisma.join(
      entries.map(
        (entry) => Prisma.sql`(gen_random_uuid(), ${branchId}::uuid, ${entry.studentId}::uuid,
          ${entry.enrollmentId}::uuid, ${day}::date, ${entry.status}::"AttendanceStatus",
          ${holidayOverride}, ${entry.remarks}::text, ${recordedById}::uuid)`,
      ),
    );
    await prisma.$executeRaw`
      INSERT INTO "StudentAttendance"
        ("id", "branchId", "studentId", "enrollmentId", "date", "status", "holidayOverride", "remarks", "recordedById")
      VALUES ${values}
      ON CONFLICT ("studentId", "date") DO UPDATE SET
        "enrollmentId" = EXCLUDED."enrollmentId",
        "status" = EXCLUDED."status",
        "remarks" = EXCLUDED."remarks",
        "holidayOverride" = EXCLUDED."holidayOverride",
        "recordedById" = EXCLUDED."recordedById"`;
  },
};

const sectionNotFound = () =>
  new AppError(404, "The requested section was not found", { code: "SECTION_NOT_FOUND" });
const futureDate = () =>
  new AppError(422, "Attendance cannot be recorded for a future date", {
    code: "ATTENDANCE_FUTURE_DATE",
  });
const outsideYear = (yearName: string) =>
  new AppError(422, `The date is outside the ${yearName} academic year`, {
    code: "ATTENDANCE_OUTSIDE_YEAR",
  });
const sectionClosed = () =>
  new AppError(
    422,
    "Attendance can only be recorded for an active section in an active academic year",
    {
      code: "ATTENDANCE_SECTION_INACTIVE",
    },
  );
const notInSection = (studentIds: readonly string[]) =>
  new AppError(422, "Some students are not enrolled in this section on this date", {
    code: "ATTENDANCE_STUDENT_NOT_IN_SECTION",
    details: { studentIds },
  });
const onHoliday = (reasons: readonly HolidayReason[]) =>
  new AppError(409, "This date is a holiday; confirm to record attendance anyway", {
    code: "ATTENDANCE_ON_HOLIDAY",
    details: { reasons },
  });
const updateForbidden = () =>
  new AppError(
    403,
    "Changing attendance that was already recorded needs the attendance update permission",
    {
      code: "ATTENDANCE_UPDATE_FORBIDDEN",
    },
  );

const dhakaToday = (): Date =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}T00:00:00.000Z`,
  );

type AttendanceServiceOptions = Readonly<{
  repository?: AttendanceRepository;
  sms?: SmsHooks;
  access?: AccessScope;
  holidayReasons?: (date: Date) => Promise<HolidayReason[]>;
  today?: () => Date;
  audit?: AuditServiceOptions;
}>;

const countBy = (statuses: readonly string[]) => ({
  present: statuses.filter((status) => status === "PRESENT").length,
  absent: statuses.filter((status) => status === "ABSENT").length,
  late: statuses.filter((status) => status === "LATE").length,
  leave: statuses.filter((status) => status === "LEAVE").length,
});

const createAttendanceService = (options: AttendanceServiceOptions = {}) => {
  const repository = options.repository ?? prismaAttendanceRepository;
  // Automatic SMS (docs/SMS.md); none when a test repository is injected.
  const sms = options.sms ?? (options.repository ? noSmsHooks : smsHooks);
  const access = options.access ?? prismaAccessScope;
  const reasonsOn =
    options.holidayReasons ?? ((date: Date) => holidayService.reasonsOn(date, "students"));
  const today = options.today ?? dhakaToday;

  const loadSection = async (sectionId: string, branchId: string): Promise<SectionContext> => {
    const section = await repository.findSection(sectionId);
    if (!section || section.branchId !== branchId) throw sectionNotFound();
    return section;
  };

  const getSheet = async (branchId: string, sectionId: string, date: Date) => {
    const section = await loadSection(sectionId, branchId);
    const [roster, reasons] = await Promise.all([
      repository.findRoster(sectionId, date),
      reasonsOn(date),
    ]);
    const studentIds = roster.map((student) => student.studentId);
    const [records, leaves] = await Promise.all([
      repository.findRecords(studentIds, date),
      repository.findApprovedLeaves(studentIds, date),
    ]);
    const leaveOf = new Map(leaves.map((leave) => [leave.studentId, leave]));
    const byStudent = new Map(records.map((record) => [record.studentId, record]));
    const students = roster.map((student) => {
      const record = byStudent.get(student.studentId);
      const leave = leaveOf.get(student.studentId);
      return {
        ...student,
        approvedLeave: leave ? { requestId: leave.requestId, reason: leave.reason } : null,
        record: record
          ? {
              status: record.status,
              remarks: record.remarks,
              holidayOverride: record.holidayOverride,
              recordedByName: record.recordedByName,
              recordedAt: record.createdAt,
            }
          : null,
      };
    });
    return {
      date: toDateText(date),
      section: {
        id: section.id,
        name: section.name,
        className: section.className,
        academicYear: section.academicYear.name,
      },
      holiday: { isHoliday: reasons.length > 0, reasons },
      isFuture: date > today(),
      students,
      summary: {
        ...countBy(records.map((record) => record.status)),
        unmarked: students.filter((student) => student.record === null).length,
        total: students.length,
      },
    };
  };

  const saveSheet = async (
    actorId: string,
    branchId: string,
    input: Readonly<{
      sectionId: string;
      date: Date;
      confirmHoliday: boolean;
      entries: readonly Readonly<{
        studentId: string;
        status: AttendanceStatus;
        remarks: string | null;
      }>[];
    }>,
    context: AuditContext,
  ) => {
    if (input.date > today()) throw futureDate();
    const section = await loadSection(input.sectionId, branchId);
    if (section.status !== "ACTIVE" || section.academicYear.status !== "ACTIVE")
      throw sectionClosed();
    if (input.date < section.academicYear.startDate || input.date > section.academicYear.endDate) {
      throw outsideYear(section.academicYear.name);
    }

    const roster = new Map(
      (await repository.findRoster(input.sectionId, input.date)).map((student) => [
        student.studentId,
        student,
      ]),
    );
    const outsiders = input.entries
      .filter((entry) => !roster.has(entry.studentId))
      .map((entry) => entry.studentId);
    if (outsiders.length > 0) throw notInSection(outsiders);

    const reasons = await reasonsOn(input.date);
    if (reasons.length > 0 && !input.confirmHoliday) throw onHoliday(reasons);

    // Changing what was already recorded is a correction, which needs its own permission.
    const existing = new Map(
      (
        await repository.findRecords(
          input.entries.map((entry) => entry.studentId),
          input.date,
        )
      ).map((record) => [record.studentId, record]),
    );
    const changed = input.entries.filter((entry) => {
      const before = existing.get(entry.studentId);
      return (
        before && (before.status !== entry.status || (before.remarks ?? null) !== entry.remarks)
      );
    });
    if (changed.length > 0) {
      const scope = await access.scopeFor(actorId, "attendance.update");
      if (scope.kind !== "all" && !scope.branchIds.includes(branchId)) throw updateForbidden();
    }

    const entries: SaveEntry[] = input.entries.map((entry) => ({
      ...entry,
      enrollmentId: (roster.get(entry.studentId) as RosterEntry).enrollmentId,
    }));
    await repository.saveSheet(branchId, input.date, entries, actorId, reasons.length > 0);
    // Today's absences go to the guardians 30 minutes later; a student set
    // back from absent has the waiting message cancelled.
    if (input.date.getTime() === today().getTime()) {
      sms.absences({
        branchId,
        date: input.date,
        absentStudentIds: input.entries
          .filter((entry) => entry.status === "ABSENT")
          .map((entry) => entry.studentId),
        clearedStudentIds: input.entries
          .filter(
            (entry) =>
              entry.status !== "ABSENT" && existing.get(entry.studentId)?.status === "ABSENT",
          )
          .map((entry) => entry.studentId),
        actorId,
      });
    }

    await recordAuditEvent(
      {
        ...context,
        action: changed.length > 0 ? "ATTENDANCE_CORRECTED" : "ATTENDANCE_RECORDED",
        module: "attendance",
        branchId,
        entityType: "Section",
        entityId: section.id,
        afterData: {
          date: toDateText(input.date),
          class: section.className,
          section: section.name,
          ...countBy(entries.map((entry) => entry.status)),
          newRecords: entries.length - existing.size,
          changedRecords: changed.length,
          holidayOverride: reasons.length > 0,
        },
      },
      options.audit,
    );
    return getSheet(branchId, input.sectionId, input.date);
  };

  return { getSheet, saveSheet };
};

const attendanceService = createAttendanceService();

export type { AttendanceServiceOptions };
export { attendanceService, createAttendanceService, prismaAttendanceRepository };
