import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type {
  AcademicYearRef,
  AuditContext,
  CreateSemesterInput,
  SemesterRecord,
  SemesterRepository,
  SemesterRow,
  SemesterUpdateData,
  UpdateSemesterInput,
} from "./exam.interface";

// Semesters (Phase 7.1): terms inside an academic year that group exams,
// for example "1st Semester" -> "2nd Tutorial". See docs/EXAMS.md.

const STANDARD_SEMESTERS = [
  { sequence: 1, name: "1st Semester" },
  { sequence: 2, name: "2nd Semester" },
  { sequence: 3, name: "Final Semester" },
] as const;

const semesterSelect = {
  id: true,
  branchId: true,
  academicYearId: true,
  name: true,
  sequence: true,
  startDate: true,
  endDate: true,
  _count: { select: { exams: true } },
} as const;

type SemesterQueryRow = Omit<SemesterRow, "examCount"> & { _count: { exams: number } };

const toRow = ({ _count, ...row }: SemesterQueryRow): SemesterRow => ({
  ...row,
  examCount: _count.exams,
});

const academicYearSelect = {
  id: true,
  branchId: true,
  name: true,
  status: true,
  startDate: true,
  endDate: true,
} as const;

const prismaSemesterRepository: SemesterRepository = {
  async findAcademicYear(academicYearId) {
    return prisma.academicYear.findUnique({
      where: { id: academicYearId },
      select: academicYearSelect,
    });
  },
  async findMany(academicYearId) {
    const rows = await prisma.semester.findMany({
      where: { academicYearId },
      select: semesterSelect,
      orderBy: { sequence: "asc" },
    });
    return rows.map(toRow);
  },
  async findById(semesterId) {
    const row = await prisma.semester.findUnique({
      where: { id: semesterId },
      select: semesterSelect,
    });
    return row ? toRow(row) : null;
  },
  async findExamDates(semesterId) {
    return prisma.exam.findMany({
      where: { semesterId },
      select: { startDate: true, endDate: true },
    });
  },
  async create(data) {
    return toRow(await prisma.semester.create({ data, select: semesterSelect }));
  },
  async update(semesterId, data) {
    return toRow(
      await prisma.semester.update({ where: { id: semesterId }, data, select: semesterSelect }),
    );
  },
  async delete(semesterId) {
    await prisma.semester.delete({ where: { id: semesterId } });
  },
};

const dateKey = (date: Date | null): string | null =>
  date ? date.toISOString().slice(0, 10) : null;

const toRecord = (row: SemesterRow): SemesterRecord => ({
  ...row,
  startDate: dateKey(row.startDate),
  endDate: dateKey(row.endDate),
});

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
const isForeignKeyError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003";

const yearNotFound = () =>
  new AppError(404, "The requested academic year was not found", {
    code: "ACADEMIC_YEAR_NOT_FOUND",
  });
const yearInactive = () =>
  new AppError(422, "Semesters can only be added to an active academic year", {
    code: "ACADEMIC_YEAR_INACTIVE",
  });
const notFound = () =>
  new AppError(404, "The requested semester was not found", { code: "SEMESTER_NOT_FOUND" });
const duplicate = () =>
  new AppError(409, "A semester with this name or number already exists in this academic year", {
    code: "SEMESTER_EXISTS",
  });
const invalidRange = () =>
  new AppError(400, "The end date must be on or after the start date", {
    code: "SEMESTER_DATE_RANGE_INVALID",
  });
const outsideYear = (year: AcademicYearRef) =>
  new AppError(
    422,
    `Semester dates must fall inside the academic year ${year.name} (${dateKey(year.startDate)} to ${dateKey(year.endDate)})`,
    { code: "SEMESTER_OUTSIDE_YEAR" },
  );
const overlap = (other: SemesterRow) =>
  new AppError(409, `These dates overlap ${other.name}`, {
    code: "SEMESTER_DATES_OVERLAP",
    details: { semesterId: other.id, name: other.name },
  });
const examsOutside = () =>
  new AppError(
    409,
    "Some exams in this semester fall outside the new dates; change those exams first",
    { code: "SEMESTER_EXAMS_OUTSIDE" },
  );
const inUse = () =>
  new AppError(409, "This semester has exams; delete or move those exams first", {
    code: "SEMESTER_IN_USE",
  });

const snapshot = (row: SemesterRow) => ({
  academicYearId: row.academicYearId,
  name: row.name,
  sequence: row.sequence,
  startDate: dateKey(row.startDate),
  endDate: dateKey(row.endDate),
});

type SemesterServiceOptions = Readonly<{
  repository?: SemesterRepository;
  audit?: AuditServiceOptions;
}>;

const createSemesterService = (options: SemesterServiceOptions = {}) => {
  const repository = options.repository ?? prismaSemesterRepository;

  const audit = (
    action: string,
    row: SemesterRow,
    context: AuditContext,
    data: { beforeData?: ReturnType<typeof snapshot>; afterData?: ReturnType<typeof snapshot> },
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "exams",
        branchId: row.branchId,
        entityType: "Semester",
        entityId: row.id,
        ...data,
      },
      options.audit,
    );

  const getYear = async (academicYearId: string, branchId: string): Promise<AcademicYearRef> => {
    const year = await repository.findAcademicYear(academicYearId);
    if (!year || year.branchId !== branchId) {
      throw yearNotFound();
    }
    return year;
  };

  const getForBranch = async (semesterId: string, branchId: string): Promise<SemesterRow> => {
    const row = await repository.findById(semesterId);
    if (!row || row.branchId !== branchId) {
      throw notFound();
    }
    return row;
  };

  // Dates are optional. When given they must sit inside the academic year and
  // must not overlap another semester of the same year.
  const checkDates = async (
    year: AcademicYearRef,
    startDate: Date | null,
    endDate: Date | null,
    exceptId?: string,
  ): Promise<void> => {
    if (startDate && endDate && startDate > endDate) {
      throw invalidRange();
    }
    for (const date of [startDate, endDate]) {
      if (date && (date < year.startDate || date > year.endDate)) {
        throw outsideYear(year);
      }
    }
    if (!startDate || !endDate) {
      return;
    }
    const siblings = await repository.findMany(year.id);
    const clash = siblings.find(
      (other) =>
        other.id !== exceptId &&
        other.startDate !== null &&
        other.endDate !== null &&
        other.startDate <= endDate &&
        startDate <= other.endDate,
    );
    if (clash) {
      throw overlap(clash);
    }
  };

  const listSemesters = async (
    branchId: string,
    academicYearId: string,
  ): Promise<readonly SemesterRecord[]> => {
    await getYear(academicYearId, branchId);
    return (await repository.findMany(academicYearId)).map(toRecord);
  };

  const createSemester = async (
    branchId: string,
    input: CreateSemesterInput,
    context: AuditContext,
  ): Promise<SemesterRecord> => {
    const year = await getYear(input.academicYearId, branchId);
    if (year.status !== "ACTIVE") {
      throw yearInactive();
    }
    const startDate = input.startDate ?? null;
    const endDate = input.endDate ?? null;
    await checkDates(year, startDate, endDate);

    let row: SemesterRow;
    try {
      row = await repository.create({
        branchId,
        academicYearId: year.id,
        name: input.name,
        sequence: input.sequence,
        startDate,
        endDate,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw duplicate();
      }
      throw error;
    }
    await audit("SEMESTER_CREATED", row, context, { afterData: snapshot(row) });
    return toRecord(row);
  };

  // Adds 1st Semester, 2nd Semester and Final Semester, skipping any whose
  // name or number is already used in that year.
  const createStandardSemesters = async (
    branchId: string,
    academicYearId: string,
    context: AuditContext,
  ): Promise<readonly SemesterRecord[]> => {
    const year = await getYear(academicYearId, branchId);
    if (year.status !== "ACTIVE") {
      throw yearInactive();
    }
    const existing = await repository.findMany(year.id);
    const taken = (item: (typeof STANDARD_SEMESTERS)[number]) =>
      existing.some(
        (row) =>
          row.sequence === item.sequence || row.name.toLowerCase() === item.name.toLowerCase(),
      );
    for (const item of STANDARD_SEMESTERS) {
      if (taken(item)) {
        continue;
      }
      try {
        const row = await repository.create({
          branchId,
          academicYearId: year.id,
          name: item.name,
          sequence: item.sequence,
          startDate: null,
          endDate: null,
        });
        await audit("SEMESTER_CREATED", row, context, { afterData: snapshot(row) });
      } catch (error) {
        // Another request added it at the same time; nothing to do.
        if (!isUniqueConstraintError(error)) {
          throw error;
        }
      }
    }
    return (await repository.findMany(year.id)).map(toRecord);
  };

  const updateSemester = async (
    semesterId: string,
    branchId: string,
    input: UpdateSemesterInput,
    context: AuditContext,
  ): Promise<SemesterRecord> => {
    const before = await getForBranch(semesterId, branchId);
    const year = await getYear(before.academicYearId, branchId);
    const startDate = input.startDate === undefined ? before.startDate : input.startDate;
    const endDate = input.endDate === undefined ? before.endDate : input.endDate;
    await checkDates(year, startDate, endDate, semesterId);

    if (startDate || endDate) {
      const exams = await repository.findExamDates(semesterId);
      const outside = exams.some(
        (exam) =>
          (startDate && exam.startDate && exam.startDate < startDate) ||
          (endDate && exam.endDate && exam.endDate > endDate),
      );
      if (outside) {
        throw examsOutside();
      }
    }

    const changes: SemesterUpdateData = {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.sequence === undefined ? {} : { sequence: input.sequence }),
      ...(input.startDate === undefined ? {} : { startDate: input.startDate }),
      ...(input.endDate === undefined ? {} : { endDate: input.endDate }),
    };

    let row: SemesterRow;
    try {
      row = await repository.update(semesterId, changes);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw duplicate();
      }
      throw error;
    }
    await audit("SEMESTER_UPDATED", row, context, {
      beforeData: snapshot(before),
      afterData: snapshot(row),
    });
    return toRecord(row);
  };

  const deleteSemester = async (
    semesterId: string,
    branchId: string,
    context: AuditContext,
  ): Promise<void> => {
    const before = await getForBranch(semesterId, branchId);
    if (before.examCount > 0) {
      throw inUse();
    }
    try {
      await repository.delete(semesterId);
    } catch (error) {
      if (isForeignKeyError(error)) {
        throw inUse();
      }
      throw error;
    }
    await audit("SEMESTER_DELETED", before, context, { beforeData: snapshot(before) });
  };

  return {
    createSemester,
    createStandardSemesters,
    deleteSemester,
    listSemesters,
    updateSemester,
  };
};

const semesterService = createSemesterService();

export type { SemesterServiceOptions };
export { createSemesterService, prismaSemesterRepository, STANDARD_SEMESTERS, semesterService };
