import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { toDateText } from "../../utility/fieldSchemas";
import {
  assertPayrollMonthsOpen,
  type LockedPayrollMonths,
  noPayrollLocks,
  prismaLockedPayrollMonths,
} from "../../utility/payrollLock";
import {
  type Audience,
  type HolidayReason,
  type HolidayRule,
  holidayReasons,
} from "../holidays/holiday.calendar";
import { prismaHolidayRepository } from "../holidays/holiday.service";
import type { AccessScope } from "../users/user.interface";
import { prismaAccessScope } from "../users/user.repository";
import type {
  ApprovedLeave,
  AuditContext,
  EmployeeType,
  RosterEmployee,
  SaveInput,
  SaveRow,
  ShiftTimes,
  StaffAttendanceRepository,
  StaffRecord,
} from "./staff-attendance.interface";

// Daily staff (employee) attendance for a branch. See docs/STAFF_ATTENDANCE.md.

const prismaStaffAttendanceRepository: StaffAttendanceRepository = {
  async branchExists(branchId) {
    return (await prisma.branch.count({ where: { id: branchId } })) > 0;
  },
  async findRoster(branchId, from, to) {
    const employees = await prisma.employee.findMany({
      where: {
        branchId,
        AND: [
          { OR: [{ joiningDate: null }, { joiningDate: { lte: to } }] },
          { OR: [{ leavingDate: null }, { leavingDate: { gte: from } }] },
          {
            OR: [{ status: "ACTIVE" }, { attendances: { some: { date: { gte: from, lte: to } } } }],
          },
        ],
      },
      select: {
        id: true,
        employeeNo: true,
        fullName: true,
        employeeType: true,
        joiningDate: true,
        leavingDate: true,
        designation: { select: { name: true } },
        department: { select: { name: true } },
        shift: {
          select: { id: true, name: true, startTime: true, endTime: true, lateAfter: true },
        },
      },
    });
    return employees
      .map((employee) => ({
        employeeId: employee.id,
        employeeNo: employee.employeeNo,
        fullName: employee.fullName,
        employeeType: employee.employeeType,
        designation: employee.designation?.name ?? null,
        department: employee.department?.name ?? null,
        joiningDate: employee.joiningDate,
        leavingDate: employee.leavingDate,
        shift: employee.shift,
      }))
      .sort(
        (left, right) =>
          // Teachers first, then staff; by name inside each group.
          left.employeeType.localeCompare(right.employeeType) * -1 ||
          left.fullName.localeCompare(right.fullName),
      );
  },
  async findRecords(branchId, from, to) {
    const rows = await prisma.employeeAttendance.findMany({
      where: { branchId, date: { gte: from, lte: to } },
      select: {
        employeeId: true,
        date: true,
        status: true,
        checkIn: true,
        checkOut: true,
        lateMinutes: true,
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
  async findApprovedLeaves(branchId, from, to) {
    const rows = await prisma.leaveRequest.findMany({
      where: { branchId, status: "APPROVED", fromDate: { lte: to }, toDate: { gte: from } },
      select: {
        id: true,
        employeeId: true,
        fromDate: true,
        toDate: true,
        leaveType: { select: { name: true, isPaid: true } },
      },
    });
    return rows.map((row) => ({
      requestId: row.id,
      employeeId: row.employeeId,
      fromDate: row.fromDate,
      toDate: row.toDate,
      leaveType: row.leaveType.name,
      isPaid: row.leaveType.isPaid,
    }));
  },
  // One INSERT … ON CONFLICT for the whole sheet instead of one upsert per
  // employee (performance review 13.5). Every value is a bound parameter.
  async saveSheet(branchId, date, rows, recordedById) {
    if (rows.length === 0) return;
    const day = date.toISOString().slice(0, 10);
    const values = Prisma.join(
      rows.map(
        (row) => Prisma.sql`(gen_random_uuid(), ${branchId}::uuid, ${row.employeeId}::uuid,
          ${row.shiftId}::uuid, ${day}::date, ${row.status}::"AttendanceStatus",
          ${row.checkIn?.toISOString() ?? null}::timestamp(3),
          ${row.checkOut?.toISOString() ?? null}::timestamp(3), ${row.lateMinutes}::int,
          ${row.remarks}::text, ${row.holidayOverride}, ${recordedById}::uuid)`,
      ),
    );
    await prisma.$executeRaw`
      INSERT INTO "EmployeeAttendance"
        ("id", "branchId", "employeeId", "shiftId", "date", "status", "checkIn", "checkOut",
         "lateMinutes", "remarks", "holidayOverride", "recordedById")
      VALUES ${values}
      ON CONFLICT ("employeeId", "date") DO UPDATE SET
        "shiftId" = EXCLUDED."shiftId",
        "status" = EXCLUDED."status",
        "checkIn" = EXCLUDED."checkIn",
        "checkOut" = EXCLUDED."checkOut",
        "lateMinutes" = EXCLUDED."lateMinutes",
        "remarks" = EXCLUDED."remarks",
        "holidayOverride" = EXCLUDED."holidayOverride",
        "recordedById" = EXCLUDED."recordedById"`;
  },
};

const branchNotFound = () =>
  new AppError(404, "The requested branch was not found", { code: "BRANCH_NOT_FOUND" });
const futureDate = () =>
  new AppError(422, "Attendance cannot be recorded for a future date", {
    code: "ATTENDANCE_FUTURE_DATE",
  });
const futureMonth = () =>
  new AppError(422, "The month has not started yet", { code: "ATTENDANCE_FUTURE_MONTH" });
const notOnRoster = (employeeIds: readonly string[]) =>
  new AppError(422, "Some employees are not working in this branch on this date", {
    code: "STAFF_ATTENDANCE_EMPLOYEE_NOT_ON_ROSTER",
    details: { employeeIds },
  });
const onHoliday = (reasons: readonly HolidayReason[]) =>
  new AppError(409, "This date is a holiday; confirm to record attendance anyway", {
    code: "ATTENDANCE_ON_HOLIDAY",
    details: { reasons },
  });
const updateForbidden = () =>
  new AppError(
    403,
    "Changing attendance that was already recorded needs the staff attendance update permission",
    { code: "ATTENDANCE_UPDATE_FORBIDDEN" },
  );

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000; // Asia/Dhaka is UTC+6 all year.
const DAY_MS = 24 * 60 * 60 * 1000;

const dhakaToday = (): Date =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}T00:00:00.000Z`,
  );

// "HH:mm" on a calendar day (Dhaka) ↔ stored instant.
const clockToInstant = (date: Date, clock: string): Date =>
  new Date(date.getTime() + minutesOf(clock) * 60_000 - DHAKA_OFFSET_MS);
const instantToClock = (instant: Date | null): string | null =>
  instant ? new Date(instant.getTime() + DHAKA_OFFSET_MS).toISOString().slice(11, 16) : null;
const minutesOf = (clock: string): number => {
  const [hours, minutes] = clock.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
};

// Minutes after the shift's late threshold (lateAfter, else start time).
// Null when there is no check-in or the shift has no times.
const lateMinutesFor = (shift: ShiftTimes | null, checkIn: string | null): number | null => {
  const threshold = shift?.lateAfter ?? shift?.startTime ?? null;
  if (!checkIn || !threshold) return null;
  return Math.max(0, minutesOf(checkIn) - minutesOf(threshold));
};

const audienceOf = (type: EmployeeType): Exclude<Audience, "students"> =>
  type === "TEACHER" ? "teachers" : "staff";

const employedOn = (employee: RosterEmployee, date: Date): boolean =>
  (employee.joiningDate === null || employee.joiningDate <= date) &&
  (employee.leavingDate === null || employee.leavingDate >= date);

const countBy = (statuses: readonly string[]) => ({
  present: statuses.filter((status) => status === "PRESENT").length,
  absent: statuses.filter((status) => status === "ABSENT").length,
  late: statuses.filter((status) => status === "LATE").length,
  leave: statuses.filter((status) => status === "LEAVE").length,
});

type StaffAttendanceServiceOptions = Readonly<{
  repository?: StaffAttendanceRepository;
  access?: AccessScope;
  holidayRules?: (from: Date, to: Date) => Promise<readonly HolidayRule[]>;
  today?: () => Date;
  audit?: AuditServiceOptions;
  // Months whose payroll is submitted or approved (payroll step 5).
  payrollLocks?: LockedPayrollMonths;
}>;

const createStaffAttendanceService = (options: StaffAttendanceServiceOptions = {}) => {
  const repository = options.repository ?? prismaStaffAttendanceRepository;
  const payrollLocks =
    options.payrollLocks ?? (options.repository ? noPayrollLocks : prismaLockedPayrollMonths);
  const access = options.access ?? prismaAccessScope;
  const holidayRules =
    options.holidayRules ??
    ((from: Date, to: Date) => prismaHolidayRepository.findActiveCandidates(from, to));
  const today = options.today ?? dhakaToday;

  const assertBranch = async (branchId: string) => {
    if (!(await repository.branchExists(branchId))) throw branchNotFound();
  };

  // Holiday reasons for both audiences on one date.
  const reasonsOn = async (date: Date) => {
    const rules = await holidayRules(date, date);
    return {
      teachers: holidayReasons(date, rules, "teachers"),
      staff: holidayReasons(date, rules, "staff"),
    };
  };

  const getSheet = async (branchId: string, date: Date) => {
    await assertBranch(branchId);
    const [roster, records, holiday, leaves] = await Promise.all([
      repository.findRoster(branchId, date, date),
      repository.findRecords(branchId, date, date),
      reasonsOn(date),
      repository.findApprovedLeaves(branchId, date, date),
    ]);
    const leaveOf = new Map(leaves.map((leave) => [leave.employeeId, leave]));
    const byEmployee = new Map(records.map((record) => [record.employeeId, record]));
    const employees = roster.map((employee) => {
      const record = byEmployee.get(employee.employeeId);
      const reasons = holiday[audienceOf(employee.employeeType)];
      return {
        employeeId: employee.employeeId,
        employeeNo: employee.employeeNo,
        fullName: employee.fullName,
        employeeType: employee.employeeType,
        designation: employee.designation,
        department: employee.department,
        shift: employee.shift,
        isHoliday: reasons.length > 0,
        approvedLeave: leaveOf.has(employee.employeeId)
          ? {
              requestId: (leaveOf.get(employee.employeeId) as ApprovedLeave).requestId,
              leaveType: (leaveOf.get(employee.employeeId) as ApprovedLeave).leaveType,
              isPaid: (leaveOf.get(employee.employeeId) as ApprovedLeave).isPaid,
            }
          : null,
        record: record
          ? {
              status: record.status,
              checkIn: instantToClock(record.checkIn),
              checkOut: instantToClock(record.checkOut),
              lateMinutes: record.lateMinutes,
              remarks: record.remarks,
              holidayOverride: record.holidayOverride,
              recordedByName: record.recordedByName,
              recordedAt: record.createdAt,
            }
          : null,
      };
    });
    const recorded = employees.flatMap((employee) =>
      employee.record ? [employee.record.status] : [],
    );
    return {
      date: toDateText(date),
      holiday: {
        isHoliday: holiday.teachers.length > 0 || holiday.staff.length > 0,
        teachers: holiday.teachers,
        staff: holiday.staff,
      },
      isFuture: date > today(),
      employees,
      summary: {
        ...countBy(recorded),
        unmarked: employees.length - recorded.length,
        total: employees.length,
      },
    };
  };

  const saveSheet = async (
    actorId: string,
    branchId: string,
    input: SaveInput,
    context: AuditContext,
  ) => {
    if (input.date > today()) throw futureDate();
    await assertBranch(branchId);
    await assertPayrollMonthsOpen(
      payrollLocks,
      branchId,
      input.date,
      input.date,
      "staff attendance",
    );

    const roster = new Map(
      (await repository.findRoster(branchId, input.date, input.date))
        .filter((employee) => employedOn(employee, input.date))
        .map((employee) => [employee.employeeId, employee]),
    );
    const outsiders = input.entries
      .filter((entry) => !roster.has(entry.employeeId))
      .map((entry) => entry.employeeId);
    if (outsiders.length > 0) throw notOnRoster(outsiders);

    const holiday = await reasonsOn(input.date);
    const reasonsFor = (employeeId: string) =>
      holiday[audienceOf((roster.get(employeeId) as RosterEmployee).employeeType)];
    const holidayReasonsHit = [
      ...new Map(
        input.entries
          .flatMap((entry) => reasonsFor(entry.employeeId))
          .map((reason) => [JSON.stringify(reason), reason]),
      ).values(),
    ];
    if (holidayReasonsHit.length > 0 && !input.confirmHoliday) throw onHoliday(holidayReasonsHit);

    const rows: SaveRow[] = input.entries.map((entry) => {
      const employee = roster.get(entry.employeeId) as RosterEmployee;
      // Times only make sense for someone who came in.
      const attended = entry.status === "PRESENT" || entry.status === "LATE";
      const checkIn = attended ? entry.checkIn : null;
      const checkOut = attended ? entry.checkOut : null;
      return {
        employeeId: entry.employeeId,
        shiftId: employee.shift?.id ?? null,
        status: entry.status,
        checkIn: checkIn ? clockToInstant(input.date, checkIn) : null,
        checkOut: checkOut ? clockToInstant(input.date, checkOut) : null,
        lateMinutes: lateMinutesFor(employee.shift, checkIn),
        remarks: entry.remarks,
        holidayOverride: reasonsFor(entry.employeeId).length > 0,
      };
    });

    // Changing what was already recorded is a correction, which needs its own permission.
    const existing = new Map(
      (await repository.findRecords(branchId, input.date, input.date)).map((record) => [
        record.employeeId,
        record,
      ]),
    );
    const changed = rows.filter((row) => {
      const before = existing.get(row.employeeId);
      return (
        before !== undefined &&
        (before.status !== row.status ||
          (before.remarks ?? null) !== row.remarks ||
          (before.checkIn?.getTime() ?? null) !== (row.checkIn?.getTime() ?? null) ||
          (before.checkOut?.getTime() ?? null) !== (row.checkOut?.getTime() ?? null))
      );
    });
    if (changed.length > 0) {
      const scope = await access.scopeFor(actorId, "staff-attendance.update");
      if (scope.kind !== "all" && !scope.branchIds.includes(branchId)) throw updateForbidden();
    }

    await repository.saveSheet(branchId, input.date, rows, actorId);

    await recordAuditEvent(
      {
        ...context,
        action: changed.length > 0 ? "STAFF_ATTENDANCE_CORRECTED" : "STAFF_ATTENDANCE_RECORDED",
        module: "staff-attendance",
        branchId,
        entityType: "Branch",
        entityId: branchId,
        afterData: {
          date: toDateText(input.date),
          ...countBy(rows.map((row) => row.status)),
          newRecords: rows.filter((row) => !existing.has(row.employeeId)).length,
          changedRecords: changed.length,
          changedEmployeeIds: changed.map((row) => row.employeeId),
          holidayOverride: rows.some((row) => row.holidayOverride),
        },
      },
      options.audit,
    );
    return getSheet(branchId, input.date);
  };

  // Payroll-ready month summary: per employee counts up to today.
  const getMonthlySummary = async (branchId: string, month: string) => {
    await assertBranch(branchId);
    const first = new Date(`${month}-01T00:00:00.000Z`);
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
    const now = today();
    if (first > now) throw futureMonth();
    const until = last < now ? last : now;

    const [roster, records, rules, leaves] = await Promise.all([
      repository.findRoster(branchId, first, until),
      repository.findRecords(branchId, first, until),
      holidayRules(first, until),
      repository.findApprovedLeaves(branchId, first, until),
    ]);

    const days: Date[] = [];
    for (let time = first.getTime(); time <= until.getTime(); time += DAY_MS) {
      days.push(new Date(time));
    }
    const holidayDays = {
      teachers: new Set(
        days
          .filter((day) => holidayReasons(day, rules, "teachers").length > 0)
          .map((day) => day.getTime()),
      ),
      staff: new Set(
        days
          .filter((day) => holidayReasons(day, rules, "staff").length > 0)
          .map((day) => day.getTime()),
      ),
    };

    const recordsByEmployee = new Map<string, StaffRecord[]>();
    for (const record of records) {
      const list = recordsByEmployee.get(record.employeeId) ?? [];
      list.push(record);
      recordsByEmployee.set(record.employeeId, list);
    }

    const employees = roster.map((employee) => {
      const holidays = holidayDays[audienceOf(employee.employeeType)];
      const own = recordsByEmployee.get(employee.employeeId) ?? [];
      const recordedDays = new Set(own.map((record) => record.date.getTime()));
      const workingDays = days.filter(
        (day) => employedOn(employee, day) && !holidays.has(day.getTime()),
      );
      const ownLeaves = leaves.filter((leave) => leave.employeeId === employee.employeeId);
      const leaveOn = (day: Date) =>
        ownLeaves.find((leave) => leave.fromDate <= day && day <= leave.toDate);
      const unrecorded = workingDays.filter((day) => !recordedDays.has(day.getTime()));
      return {
        employeeId: employee.employeeId,
        employeeNo: employee.employeeNo,
        fullName: employee.fullName,
        employeeType: employee.employeeType,
        designation: employee.designation,
        workingDays: workingDays.length,
        ...countBy(own.map((record) => record.status)),
        // Working days with no record that are covered by approved leave.
        onApprovedLeave: unrecorded.filter((day) => leaveOn(day)).length,
        // Working days with no record and no approved leave.
        unmarked: unrecorded.filter((day) => !leaveOn(day)).length,
        // Working days inside approved unpaid leave (for payroll).
        unpaidLeaveDays: workingDays.filter((day) => leaveOn(day)?.isPaid === false).length,
        // Of those, the days also marked Absent, so payroll counts them once.
        absentOnUnpaidLeave: own.filter(
          (record) =>
            record.status === "ABSENT" &&
            workingDays.some((day) => day.getTime() === record.date.getTime()) &&
            leaveOn(record.date)?.isPaid === false,
        ).length,
        holidayWorked: own.filter((record) => record.holidayOverride).length,
        lateMinutes: own.reduce((total, record) => total + (record.lateMinutes ?? 0), 0),
      };
    });

    return {
      month,
      from: toDateText(first),
      to: toDateText(until),
      workingDays: {
        teachers: days.length - holidayDays.teachers.size,
        staff: days.length - holidayDays.staff.size,
      },
      employees,
    };
  };

  return { getMonthlySummary, getSheet, saveSheet };
};

const staffAttendanceService = createStaffAttendanceService();

export type { StaffAttendanceServiceOptions };
export {
  clockToInstant,
  createStaffAttendanceService,
  instantToClock,
  lateMinutesFor,
  prismaStaffAttendanceRepository,
  staffAttendanceService,
};
