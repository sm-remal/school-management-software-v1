import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { toDateText } from "../../utility/fieldSchemas";
import { holidayReasons, weekdayOf } from "../holidays/holiday.calendar";
import type { HolidayRule } from "../holidays/holiday.interface";
import { prismaHolidayRepository } from "../holidays/holiday.service";
import type {
  ClassRoutineAuditContext,
  ClassRoutineRecord,
  DayOfWeek,
  RoutineTeacher,
  SubstituteRecord,
  SubstituteRepository,
  TeacherAbsence,
} from "./class-routine.interface";
import { prismaClassRoutineRepository, routineSelect } from "./class-routine.service";
import type { SmsHooks } from "../sms/sms.interface";
import { noSmsHooks, smsHooks } from "../sms/sms.notify";

// Substitute routine (task 6.3): one-day cover for a regular routine entry.
// A substitute is a ClassRoutine row with substituteDate set; teacherEmployeeId
// is the substitute and substituteForEmployeeId the regular teacher. Unique
// indexes (integrity_hardening) allow one substitute per section/period/date
// and per teacher/period/date. See docs/SUBSTITUTE_ROUTINE.md.

const teacherSelect = { id: true, employeeNo: true, fullName: true } as const;

const substituteSelect = {
  id: true,
  branchId: true,
  sectionId: true,
  periodId: true,
  substituteDate: true,
  teacher: { select: teacherSelect },
  substituteFor: { select: teacherSelect },
} as const;

type SubstituteRow = Omit<SubstituteRecord, "substituteDate"> & { substituteDate: Date | null };

const toSubstitute = (row: SubstituteRow): SubstituteRecord => ({
  ...row,
  // Rows are always read with substituteDate set (see the where clauses).
  substituteDate: row.substituteDate as Date,
});

const prismaSubstituteRepository: SubstituteRepository = {
  async findDayRoutines(branchId, dayOfWeek, date) {
    return prisma.classRoutine.findMany({
      where: {
        branchId,
        dayOfWeek,
        substituteDate: null,
        section: { status: "ACTIVE" },
        academicYear: { status: "ACTIVE", startDate: { lte: date }, endDate: { gte: date } },
      },
      select: routineSelect,
    });
  },
  async findSubstitutes(branchId, date) {
    const rows = await prisma.classRoutine.findMany({
      where: { branchId, substituteDate: date },
      select: substituteSelect,
    });
    return rows.map(toSubstitute);
  },
  async findSubstitute(substituteId) {
    const row = await prisma.classRoutine.findUnique({
      where: { id: substituteId },
      select: substituteSelect,
    });
    return row && row.substituteDate !== null ? toSubstitute(row) : null;
  },
  async findAbsences(branchId, date) {
    const [leaves, records] = await Promise.all([
      prisma.leaveRequest.findMany({
        where: { branchId, status: "APPROVED", fromDate: { lte: date }, toDate: { gte: date } },
        select: { employeeId: true, leaveType: { select: { name: true } } },
      }),
      prisma.employeeAttendance.findMany({
        where: { branchId, date, status: { in: ["ABSENT", "LEAVE"] } },
        select: { employeeId: true, status: true },
      }),
    ]);
    const absences = new Map<string, TeacherAbsence>();
    for (const record of records) {
      absences.set(record.employeeId, {
        employeeId: record.employeeId,
        reason: record.status === "ABSENT" ? "ABSENT" : "ON_LEAVE",
        leaveType: null,
      });
    }
    // An approved leave request names the leave type, so it wins.
    for (const leave of leaves) {
      absences.set(leave.employeeId, {
        employeeId: leave.employeeId,
        reason: "ON_LEAVE",
        leaveType: leave.leaveType.name,
      });
    }
    return [...absences.values()];
  },
  async findActiveTeachers(branchId) {
    return prisma.employee.findMany({
      where: { branchId, employeeType: "TEACHER", status: "ACTIVE" },
      select: teacherSelect,
      orderBy: { fullName: "asc" },
    });
  },
  async findRoutineContext(routineId) {
    const row = await prisma.classRoutine.findUnique({
      where: { id: routineId },
      select: {
        ...routineSelect,
        substituteDate: true,
        section: { select: { ...routineSelect.section.select, status: true } },
        academicYear: {
          select: { id: true, name: true, status: true, startDate: true, endDate: true },
        },
      },
    });
    if (!row || row.substituteDate !== null) return null;
    const { substituteDate: _date, section, academicYear, ...rest } = row;
    const { status: sectionStatus, ...sectionFields } = section;
    const { status: yearStatus, startDate, endDate, ...yearFields } = academicYear;
    return {
      routine: { ...rest, section: sectionFields, academicYear: yearFields },
      sectionStatus,
      yearStatus,
      yearStart: startDate,
      yearEnd: endDate,
    };
  },
  findEmployee: (employeeId) => prismaClassRoutineRepository.findEmployee(employeeId),
  async create(data) {
    return toSubstitute(
      await prisma.classRoutine.create({
        data: { ...data, isSubstitute: true },
        select: substituteSelect,
      }),
    );
  },
  async delete(substituteId) {
    await prisma.classRoutine.delete({ where: { id: substituteId } });
  },
};

const error = (status: number, code: string, message: string, details?: object) =>
  new AppError(status, message, { code, ...(details ? { details } : {}) });

const notFound = () =>
  error(404, "CLASS_ROUTINE_NOT_FOUND", "The requested routine entry was not found");
const substituteNotFound = () =>
  error(404, "SUBSTITUTE_NOT_FOUND", "The requested substitute entry was not found");

const isUniqueConstraintError = (value: unknown): boolean =>
  value instanceof Prisma.PrismaClientKnownRequestError && value.code === "P2002";

const dhakaToday = (): Date =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}T00:00:00.000Z`,
  );

const holidayNames = (reasons: ReturnType<typeof holidayReasons>) =>
  reasons.map((reason) => (reason.type === "WEEKLY" ? "Weekly holiday" : reason.title));

const slotLabel = (routine: ClassRoutineRecord) =>
  `${routine.section.class.name} (${routine.section.name})`;

type SubstituteServiceOptions = Readonly<{
  repository?: SubstituteRepository;
  sms?: SmsHooks;
  holidayRules?: (date: Date) => Promise<readonly HolidayRule[]>;
  today?: () => Date;
  audit?: AuditServiceOptions;
}>;

const createSubstituteService = (options: SubstituteServiceOptions = {}) => {
  const repository = options.repository ?? prismaSubstituteRepository;
  // Automatic SMS (docs/SMS.md); none when a test repository is injected.
  const sms = options.sms ?? (options.repository ? noSmsHooks : smsHooks);
  const holidayRules =
    options.holidayRules ?? ((date: Date) => prismaHolidayRepository.findActiveCandidates(date));
  const today = options.today ?? dhakaToday;

  // Classes do not run on a students' holiday (weekly or calendar).
  const holidaysOn = async (date: Date) =>
    holidayNames(holidayReasons(date, await holidayRules(date), "students"));

  // Everything about a date that the checks and the day view need.
  const loadDay = async (branchId: string, date: Date) => {
    const dayOfWeek = weekdayOf(date) as DayOfWeek;
    const [routines, substitutes, absences, holidays] = await Promise.all([
      repository.findDayRoutines(branchId, dayOfWeek, date),
      repository.findSubstitutes(branchId, date),
      repository.findAbsences(branchId, date),
      holidaysOn(date),
    ]);
    const absenceOf = new Map(absences.map((absence) => [absence.employeeId, absence]));
    const substituteAt = (sectionId: string, periodId: string) =>
      substitutes.find((entry) => entry.sectionId === sectionId && entry.periodId === periodId);
    return { dayOfWeek, routines, substitutes, absenceOf, holidays, substituteAt };
  };

  type Day = Awaited<ReturnType<typeof loadDay>>;

  // What a teacher is already doing in a period on the date: a regular class
  // (unless someone else covers it) or another substitute.
  const busyWith = (day: Day, teacherId: string, periodId: string): string | null => {
    const regular = day.routines.find(
      (routine) =>
        routine.teacherEmployeeId === teacherId &&
        routine.periodId === periodId &&
        day.substituteAt(routine.sectionId, periodId) === undefined,
    );
    if (regular) return slotLabel(regular);
    const cover = day.substitutes.find(
      (entry) => entry.teacher?.id === teacherId && entry.periodId === periodId,
    );
    if (cover) {
      const covered = day.routines.find(
        (routine) => routine.sectionId === cover.sectionId && routine.periodId === periodId,
      );
      return covered ? `${slotLabel(covered)} as a substitute` : "another class as a substitute";
    }
    return null;
  };

  const getDay = async (branchId: string, date: Date) => {
    const day = await loadDay(branchId, date);
    const isHoliday = day.holidays.length > 0;
    const slots = isHoliday
      ? []
      : [...day.routines]
          .sort(
            (left, right) =>
              left.period.periodNo - right.period.periodNo ||
              left.section.class.name.localeCompare(right.section.class.name) ||
              left.section.name.localeCompare(right.section.name),
          )
          .map((routine) => {
            const absence = routine.teacherEmployeeId
              ? (day.absenceOf.get(routine.teacherEmployeeId) ?? null)
              : null;
            const substitute = day.substituteAt(routine.sectionId, routine.periodId) ?? null;
            return {
              routineId: routine.id,
              period: routine.period,
              class: routine.section.class,
              section: { id: routine.section.id, name: routine.section.name },
              subject: routine.subject,
              room: routine.room,
              teacher: routine.teacher
                ? {
                    id: routine.teacher.id,
                    employeeNo: routine.teacher.employeeNo,
                    fullName: routine.teacher.fullName,
                  }
                : null,
              teacherAbsence: absence
                ? { reason: absence.reason, leaveType: absence.leaveType }
                : null,
              substitute: substitute ? { id: substitute.id, teacher: substitute.teacher } : null,
              // Needs cover: the teacher is away (or none is set) and nobody covers it.
              needsCover: substitute === null && (absence !== null || routine.teacher === null),
            };
          });

    // Teachers away today who have at least one class.
    const awayTeachers = new Map<string, RoutineTeacher & TeacherAbsence>();
    for (const slot of slots) {
      if (slot.teacher && slot.teacherAbsence) {
        awayTeachers.set(slot.teacher.id, {
          ...slot.teacher,
          employeeId: slot.teacher.id,
          ...slot.teacherAbsence,
        });
      }
    }

    return {
      date: toDateText(date),
      dayOfWeek: day.dayOfWeek,
      isHoliday,
      holidays: day.holidays,
      canAssign: !isHoliday && date >= today(),
      absentTeachers: [...awayTeachers.values()].map((teacher) => ({
        teacher: { id: teacher.id, employeeNo: teacher.employeeNo, fullName: teacher.fullName },
        reason: teacher.reason,
        leaveType: teacher.leaveType,
      })),
      summary: {
        classes: slots.length,
        needsCover: slots.filter((slot) => slot.needsCover).length,
        covered: slots.filter((slot) => slot.substitute !== null).length,
      },
      slots,
    };
  };

  const loadRoutine = async (branchId: string, routineId: string) => {
    const context = await repository.findRoutineContext(routineId);
    if (!context || context.routine.branchId !== branchId) throw notFound();
    return context;
  };

  // Active teachers who can take the class: not away, not the regular
  // teacher, and free in that period. Busy teachers are listed with the reason.
  const availableTeachers = async (branchId: string, date: Date, routineId: string) => {
    const { routine } = await loadRoutine(branchId, routineId);
    const [day, teachers] = await Promise.all([
      loadDay(branchId, date),
      repository.findActiveTeachers(branchId),
    ]);
    const periodsOf = (teacherId: string) =>
      day.routines.filter((entry) => entry.teacherEmployeeId === teacherId).length +
      day.substitutes.filter((entry) => entry.teacher?.id === teacherId).length;
    return teachers
      .filter((teacher) => teacher.id !== routine.teacherEmployeeId)
      .map((teacher) => {
        const absence = day.absenceOf.get(teacher.id);
        const busy = busyWith(day, teacher.id, routine.periodId);
        return {
          teacher,
          available: !absence && !busy,
          reason: absence ? (absence.reason === "ABSENT" ? "Absent" : "On leave") : busy,
          classesThatDay: periodsOf(teacher.id),
        };
      })
      .sort(
        (left, right) =>
          Number(right.available) - Number(left.available) ||
          left.classesThatDay - right.classesThatDay ||
          left.teacher.fullName.localeCompare(right.teacher.fullName),
      );
  };

  const audit = (
    action: string,
    branchId: string,
    entityId: string,
    context: ClassRoutineAuditContext,
    data: Readonly<{ beforeData?: object; afterData?: object }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "academic-setup",
        branchId,
        entityType: "ClassRoutine",
        entityId,
        ...(data.beforeData ? { beforeData: { ...data.beforeData } } : {}),
        ...(data.afterData ? { afterData: { ...data.afterData } } : {}),
      },
      options.audit,
    );

  const assign = async (
    branchId: string,
    input: Readonly<{ routineId: string; date: Date; teacherEmployeeId: string }>,
    context: ClassRoutineAuditContext,
  ) => {
    const { date, teacherEmployeeId } = input;
    if (date < today()) {
      throw error(422, "SUBSTITUTE_DATE_PAST", "Substitutes can be set for today or a later date");
    }
    const { routine, sectionStatus, yearStatus, yearStart, yearEnd } = await loadRoutine(
      branchId,
      input.routineId,
    );
    if (weekdayOf(date) !== routine.dayOfWeek) {
      throw error(
        422,
        "SUBSTITUTE_DAY_MISMATCH",
        `This class is on ${routine.dayOfWeek.toLowerCase()}s; pick a date on that day`,
      );
    }
    if (sectionStatus !== "ACTIVE" || yearStatus !== "ACTIVE") {
      throw error(422, "SUBSTITUTE_ROUTINE_INACTIVE", "The section or academic year is not active");
    }
    if (date < yearStart || date > yearEnd) {
      throw error(422, "SUBSTITUTE_OUTSIDE_YEAR", "The date is outside the class's academic year");
    }
    const holidays = await holidaysOn(date);
    if (holidays.length > 0) {
      throw error(422, "SUBSTITUTE_ON_HOLIDAY", `No classes on ${holidays.join(", ")}`, {
        holidays,
      });
    }
    if (teacherEmployeeId === routine.teacherEmployeeId) {
      throw error(
        422,
        "SUBSTITUTE_SAME_TEACHER",
        "The substitute must be someone other than the class's regular teacher",
      );
    }
    const employee = await repository.findEmployee(teacherEmployeeId);
    if (!employee || employee.branchId !== branchId) {
      throw error(422, "SUBSTITUTE_TEACHER_INVALID", "The substitute teacher was not found", {
        reason: "NOT_FOUND",
      });
    }
    if (employee.employeeType !== "TEACHER" || employee.status !== "ACTIVE") {
      throw error(
        422,
        "SUBSTITUTE_TEACHER_INVALID",
        "The substitute must be an active teacher of this branch",
        { reason: employee.employeeType !== "TEACHER" ? "NOT_A_TEACHER" : "INACTIVE" },
      );
    }

    const day = await loadDay(branchId, date);
    if (day.substituteAt(routine.sectionId, routine.periodId)) {
      throw error(
        409,
        "SUBSTITUTE_ALREADY_ASSIGNED",
        "This class already has a substitute on this date; remove it first",
      );
    }
    const absence = day.absenceOf.get(teacherEmployeeId);
    if (absence) {
      throw error(
        409,
        "SUBSTITUTE_TEACHER_AWAY",
        `This teacher is ${absence.reason === "ABSENT" ? "absent" : "on leave"} on this date`,
      );
    }
    const busy = busyWith(day, teacherEmployeeId, routine.periodId);
    if (busy) {
      throw error(409, "SUBSTITUTE_TEACHER_BUSY", `This teacher already teaches ${busy} then`, {
        busyWith: busy,
      });
    }

    let created: SubstituteRecord;
    try {
      created = await repository.create({
        branchId,
        academicYearId: routine.academicYearId,
        classId: routine.classId,
        sectionId: routine.sectionId,
        subjectId: routine.subjectId,
        periodId: routine.periodId,
        dayOfWeek: routine.dayOfWeek,
        room: routine.room,
        teacherEmployeeId,
        substituteForEmployeeId: routine.teacherEmployeeId,
        substituteDate: date,
      });
    } catch (caught) {
      // Someone else covered the class, or booked the teacher, at the same time.
      if (isUniqueConstraintError(caught)) {
        throw error(
          409,
          "SUBSTITUTE_CONFLICT",
          "The class or the teacher was just taken for this period",
        );
      }
      throw caught;
    }

    sms.substitute(created.id, context.actorId);
    await audit("CLASS_ROUTINE_SUBSTITUTE_ASSIGNED", branchId, created.id, context, {
      afterData: {
        date: toDateText(date),
        class: routine.section.class.name,
        section: routine.section.name,
        periodNo: routine.period.periodNo,
        subjectCode: routine.subject.code,
        substitute: created.teacher?.employeeNo ?? null,
        substituteFor: routine.teacher?.employeeNo ?? null,
        reason: routine.teacherEmployeeId
          ? (day.absenceOf.get(routine.teacherEmployeeId)?.reason ?? "MANUAL")
          : "NO_TEACHER",
      },
    });
    return {
      id: created.id,
      date: toDateText(created.substituteDate),
      routineId: routine.id,
      teacher: created.teacher,
      substituteFor: created.substituteFor,
    };
  };

  // Past substitutes are kept as the record of who taught.
  const remove = async (
    branchId: string,
    substituteId: string,
    context: ClassRoutineAuditContext,
  ) => {
    const entry = await repository.findSubstitute(substituteId);
    if (!entry || entry.branchId !== branchId) throw substituteNotFound();
    if (entry.substituteDate < today()) {
      throw error(409, "SUBSTITUTE_PAST", "A substitute for a past date cannot be removed");
    }
    await repository.delete(substituteId);
    await audit("CLASS_ROUTINE_SUBSTITUTE_REMOVED", branchId, substituteId, context, {
      beforeData: {
        date: toDateText(entry.substituteDate),
        substitute: entry.teacher?.employeeNo ?? null,
        substituteFor: entry.substituteFor?.employeeNo ?? null,
      },
    });
  };

  return { assign, availableTeachers, getDay, remove };
};

const substituteService = createSubstituteService();

export type { SubstituteServiceOptions };
export { createSubstituteService, prismaSubstituteRepository, substituteService };
