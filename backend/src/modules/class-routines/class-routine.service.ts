import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { WEEKLY_HOLIDAYS } from "../holidays/holiday.calendar";
import type {
  ClassRoutineAuditContext,
  ClassRoutineListFilters,
  ClassRoutineRecord,
  ClassRoutineRepository,
  ClassRoutineUpdateData,
  CreateClassRoutineInput,
  RoutineConflict,
  RoutineSection,
  RoutineSlot,
  UpdateClassRoutineInput,
} from "./class-routine.interface";
import { type DayOfWeek, daysOfWeek } from "./class-routine.interface";

const select = {
  id: true,
  branchId: true,
  academicYearId: true,
  classId: true,
  sectionId: true,
  subjectId: true,
  periodId: true,
  dayOfWeek: true,
  teacherEmployeeId: true,
  room: true,
  subject: { select: { id: true, name: true, code: true } },
  period: {
    select: { id: true, name: true, periodNo: true, startTime: true, endTime: true },
  },
  teacher: { select: { id: true, employeeNo: true, fullName: true, status: true } },
  section: { select: { id: true, name: true, class: { select: { id: true, name: true } } } },
  academicYear: { select: { id: true, name: true } },
} as const;

const conflictSelect = {
  id: true,
  section: { select: { name: true, class: { select: { name: true } } } },
} as const;

const toConflict = (
  row: { id: string; section: { name: string; class: { name: string } } } | null,
): RoutineConflict | null =>
  row ? { id: row.id, className: row.section.class.name, sectionName: row.section.name } : null;

// Only the regular weekly routine is managed here; date-specific substitute
// entries (substituteDate set) belong to the later substitute-routine task.
const regularSlotWhere = (slot: RoutineSlot) => ({
  academicYearId: slot.academicYearId,
  dayOfWeek: slot.dayOfWeek,
  periodId: slot.periodId,
  substituteDate: null,
  ...(slot.excludeRoutineId ? { id: { not: slot.excludeRoutineId } } : {}),
});

const prismaClassRoutineRepository: ClassRoutineRepository = {
  async findMany(branchId, filters) {
    return prisma.classRoutine.findMany({
      where: {
        branchId,
        substituteDate: null,
        ...(filters.sectionId ? { sectionId: filters.sectionId } : {}),
        ...(filters.employeeId ? { teacherEmployeeId: filters.employeeId } : {}),
        ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
      },
      select,
      orderBy: [{ dayOfWeek: "asc" }, { period: { periodNo: "asc" } }],
    });
  },
  async findById(routineId) {
    const item = await prisma.classRoutine.findUnique({
      where: { id: routineId },
      select: { ...select, substituteDate: true },
    });
    if (!item || item.substituteDate !== null) {
      return null;
    }
    const { substituteDate: _substituteDate, ...record } = item;
    return record;
  },
  async findSection(sectionId) {
    const section = await prisma.section.findUnique({
      where: { id: sectionId },
      select: {
        branchId: true,
        classId: true,
        academicYearId: true,
        status: true,
        academicYear: { select: { status: true } },
      },
    });
    return section
      ? {
          branchId: section.branchId,
          classId: section.classId,
          academicYearId: section.academicYearId,
          status: section.status,
          academicYearStatus: section.academicYear.status,
        }
      : null;
  },
  async findPeriod(periodId) {
    return prisma.period.findUnique({
      where: { id: periodId },
      select: { branchId: true, isBreak: true },
    });
  },
  async findSubject(subjectId) {
    return prisma.subject.findUnique({
      where: { id: subjectId },
      select: { branchId: true, status: true },
    });
  },
  async isSubjectOfferedInClass(classId, subjectId, academicYearId) {
    const link = await prisma.classSubject.findUnique({
      where: { classId_subjectId_academicYearId: { classId, subjectId, academicYearId } },
      select: { id: true },
    });
    return link !== null;
  },
  async findEmployee(employeeId) {
    return prisma.employee.findUnique({
      where: { id: employeeId },
      select: { branchId: true, status: true, employeeType: true },
    });
  },
  async findSectionSlot(sectionId, slot) {
    return toConflict(
      await prisma.classRoutine.findFirst({
        where: { sectionId, ...regularSlotWhere(slot) },
        select: conflictSelect,
      }),
    );
  },
  async findTeacherSlot(employeeId, slot) {
    return toConflict(
      await prisma.classRoutine.findFirst({
        where: { teacherEmployeeId: employeeId, ...regularSlotWhere(slot) },
        select: conflictSelect,
      }),
    );
  },
  async create(data) {
    return prisma.classRoutine.create({ data, select });
  },
  async update(routineId, data) {
    return prisma.classRoutine.update({ where: { id: routineId }, data, select });
  },
  async delete(routineId) {
    await prisma.classRoutine.delete({ where: { id: routineId } });
  },
};

type InvalidField = Readonly<{
  field: "sectionId" | "periodId" | "subjectId" | "teacherEmployeeId";
  reason: string;
}>;

const notFound = () =>
  new AppError(404, "The requested routine entry was not found", {
    code: "CLASS_ROUTINE_NOT_FOUND",
  });
const invalidContext = (fields: readonly InvalidField[]) =>
  new AppError(422, "The section, period, subject, or teacher cannot be used for this routine", {
    code: "CLASS_ROUTINE_CONTEXT_INVALID",
    details: { fields },
  });
const weeklyHoliday = (day: string) =>
  new AppError(
    422,
    `${day.charAt(0)}${day.slice(1).toLowerCase()} is the weekly holiday; no classes can be scheduled`,
    {
      code: "CLASS_ROUTINE_WEEKLY_HOLIDAY",
    },
  );

// Days that appear in the routine: every day except the weekly holiday.
const workingDays = (): DayOfWeek[] => daysOfWeek.filter((day) => !WEEKLY_HOLIDAYS.includes(day));

const sectionSlotTaken = () =>
  new AppError(409, "This section already has a class in this period on this day", {
    code: "CLASS_ROUTINE_SECTION_SLOT_TAKEN",
  });
const teacherBusy = (conflict: RoutineConflict) =>
  new AppError(
    409,
    `This teacher already teaches ${conflict.className} (${conflict.sectionName}) in this period on this day`,
    {
      code: "CLASS_ROUTINE_TEACHER_BUSY",
      details: { className: conflict.className, sectionName: conflict.sectionName },
    },
  );
const slotConflict = () =>
  new AppError(409, "This period is already taken for the section or teacher", {
    code: "CLASS_ROUTINE_SLOT_CONFLICT",
  });

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const snapshot = (item: ClassRoutineRecord) => ({
  academicYear: item.academicYear.name,
  class: item.section.class.name,
  section: item.section.name,
  dayOfWeek: item.dayOfWeek,
  periodNo: item.period.periodNo,
  subjectCode: item.subject.code,
  teacherEmployeeNo: item.teacher?.employeeNo ?? null,
  room: item.room,
});

type ClassRoutineServiceOptions = Readonly<{
  repository?: ClassRoutineRepository;
  audit?: AuditServiceOptions;
}>;

const createClassRoutineService = (options: ClassRoutineServiceOptions = {}) => {
  const repository = options.repository ?? prismaClassRoutineRepository;

  const getForBranch = async (routineId: string, branchId: string): Promise<ClassRoutineRecord> => {
    const item = await repository.findById(routineId);
    if (!item || item.branchId !== branchId) {
      throw notFound();
    }
    return item;
  };

  // References from another branch are reported the same as missing ones so
  // that IDs from other branches are not confirmed.
  const checkSubject = async (
    invalid: InvalidField[],
    branchId: string,
    subjectId: string,
    section: Pick<RoutineSection, "classId" | "academicYearId"> | null,
  ) => {
    const subject = await repository.findSubject(subjectId);
    if (!subject || subject.branchId !== branchId) {
      invalid.push({ field: "subjectId", reason: "NOT_FOUND" });
    } else if (subject.status !== "ACTIVE") {
      invalid.push({ field: "subjectId", reason: "INACTIVE" });
    } else if (
      section &&
      !(await repository.isSubjectOfferedInClass(
        section.classId,
        subjectId,
        section.academicYearId,
      ))
    ) {
      invalid.push({ field: "subjectId", reason: "NOT_ASSIGNED_TO_CLASS" });
    }
  };

  const checkTeacher = async (invalid: InvalidField[], branchId: string, employeeId: string) => {
    const employee = await repository.findEmployee(employeeId);
    if (!employee || employee.branchId !== branchId) {
      invalid.push({ field: "teacherEmployeeId", reason: "NOT_FOUND" });
    } else if (employee.employeeType !== "TEACHER") {
      invalid.push({ field: "teacherEmployeeId", reason: "NOT_A_TEACHER" });
    } else if (employee.status !== "ACTIVE") {
      invalid.push({ field: "teacherEmployeeId", reason: "INACTIVE" });
    }
  };

  const checkSectionUsable = (
    invalid: InvalidField[],
    branchId: string,
    section: RoutineSection | null,
  ): section is RoutineSection => {
    if (!section || section.branchId !== branchId) {
      invalid.push({ field: "sectionId", reason: "NOT_FOUND" });
      return false;
    }
    if (section.status !== "ACTIVE" || section.academicYearStatus !== "ACTIVE") {
      invalid.push({ field: "sectionId", reason: "INACTIVE" });
    }
    return true;
  };

  const ensureTeacherFree = async (employeeId: string, slot: RoutineSlot) => {
    const conflict = await repository.findTeacherSlot(employeeId, slot);
    if (conflict) {
      throw teacherBusy(conflict);
    }
  };

  const audit = (
    action: string,
    item: ClassRoutineRecord,
    context: ClassRoutineAuditContext,
    data: {
      beforeData?: ReturnType<typeof snapshot>;
      afterData?: ReturnType<typeof snapshot>;
    },
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "academic-setup",
        branchId: item.branchId,
        entityType: "ClassRoutine",
        entityId: item.id,
        ...data,
      },
      options.audit,
    );

  const createRoutine = async (
    input: CreateClassRoutineInput,
    context: ClassRoutineAuditContext,
  ): Promise<ClassRoutineRecord> => {
    // No classes on the weekly holiday (client decision: every Friday).
    if (WEEKLY_HOLIDAYS.includes(input.dayOfWeek)) {
      throw weeklyHoliday(input.dayOfWeek);
    }
    const invalid: InvalidField[] = [];
    const [section, period] = await Promise.all([
      repository.findSection(input.sectionId),
      repository.findPeriod(input.periodId),
    ]);
    const sectionFound = checkSectionUsable(invalid, input.branchId, section);

    if (!period || period.branchId !== input.branchId) {
      invalid.push({ field: "periodId", reason: "NOT_FOUND" });
    } else if (period.isBreak) {
      invalid.push({ field: "periodId", reason: "IS_BREAK" });
    }

    await checkSubject(invalid, input.branchId, input.subjectId, sectionFound ? section : null);
    const teacherEmployeeId = input.teacherEmployeeId ?? null;
    if (teacherEmployeeId) {
      await checkTeacher(invalid, input.branchId, teacherEmployeeId);
    }

    if (invalid.length > 0 || !section) {
      throw invalidContext(invalid);
    }

    const slot: RoutineSlot = {
      academicYearId: section.academicYearId,
      dayOfWeek: input.dayOfWeek,
      periodId: input.periodId,
    };
    if (await repository.findSectionSlot(input.sectionId, slot)) {
      throw sectionSlotTaken();
    }
    if (teacherEmployeeId) {
      await ensureTeacherFree(teacherEmployeeId, slot);
    }

    let item: ClassRoutineRecord;
    try {
      item = await repository.create({
        branchId: input.branchId,
        academicYearId: section.academicYearId,
        classId: section.classId,
        sectionId: input.sectionId,
        subjectId: input.subjectId,
        periodId: input.periodId,
        dayOfWeek: input.dayOfWeek,
        teacherEmployeeId,
        room: input.room ?? null,
      });
    } catch (error) {
      // A concurrent request took the slot after the checks above.
      if (isUniqueConstraintError(error)) {
        throw slotConflict();
      }
      throw error;
    }

    await audit("CLASS_ROUTINE_CREATED", item, context, { afterData: snapshot(item) });
    return item;
  };

  const updateRoutine = async (
    routineId: string,
    branchId: string,
    input: UpdateClassRoutineInput,
    context: ClassRoutineAuditContext,
  ): Promise<ClassRoutineRecord> => {
    const before = await getForBranch(routineId, branchId);

    const invalid: InvalidField[] = [];
    checkSectionUsable(invalid, branchId, await repository.findSection(before.sectionId));

    // Unchanged links are not re-validated, so an entry whose subject or
    // teacher was later deactivated can still have its room edited.
    const subjectChanged = input.subjectId !== undefined && input.subjectId !== before.subjectId;
    const teacherChanged =
      input.teacherEmployeeId !== undefined && input.teacherEmployeeId !== before.teacherEmployeeId;

    if (subjectChanged && input.subjectId) {
      await checkSubject(invalid, branchId, input.subjectId, before);
    }
    if (teacherChanged && input.teacherEmployeeId) {
      await checkTeacher(invalid, branchId, input.teacherEmployeeId);
    }
    if (invalid.length > 0) {
      throw invalidContext(invalid);
    }

    if (teacherChanged && input.teacherEmployeeId) {
      await ensureTeacherFree(input.teacherEmployeeId, {
        academicYearId: before.academicYearId,
        dayOfWeek: before.dayOfWeek,
        periodId: before.periodId,
        excludeRoutineId: routineId,
      });
    }

    const changes: ClassRoutineUpdateData = {
      ...(subjectChanged && input.subjectId ? { subjectId: input.subjectId } : {}),
      ...(teacherChanged ? { teacherEmployeeId: input.teacherEmployeeId ?? null } : {}),
      ...(input.room === undefined ? {} : { room: input.room }),
    };

    let item: ClassRoutineRecord;
    try {
      item = await repository.update(routineId, changes);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw slotConflict();
      }
      throw error;
    }

    await audit("CLASS_ROUTINE_UPDATED", item, context, {
      beforeData: snapshot(before),
      afterData: snapshot(item),
    });
    return item;
  };

  // A routine entry is a timetable slot, not a business record; deleting it
  // keeps the history in the audit log.
  const deleteRoutine = async (
    routineId: string,
    branchId: string,
    context: ClassRoutineAuditContext,
  ): Promise<void> => {
    const before = await getForBranch(routineId, branchId);
    await repository.delete(routineId);
    await audit("CLASS_ROUTINE_DELETED", before, context, { beforeData: snapshot(before) });
  };

  return {
    createRoutine,
    deleteRoutine,
    getForBranch,
    listRoutines: (branchId: string, filters: ClassRoutineListFilters) =>
      repository.findMany(branchId, filters),
    updateRoutine,
    workingDays,
  };
};

const classRoutineService = createClassRoutineService();

export type { ClassRoutineServiceOptions };
export {
  classRoutineService,
  createClassRoutineService,
  prismaClassRoutineRepository,
  select as routineSelect,
};
