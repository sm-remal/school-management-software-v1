import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type {
  AcademicYearRef,
  AuditContext,
  CreateExamInput,
  ExamCreateData,
  ExamFilters,
  ExamRecord,
  ExamRepository,
  ExamRow,
  ExamStatus,
  ExamTypeRow,
  ExamUpdateData,
  ManualExamStatus,
  SemesterRef,
  UpdateExamInput,
} from "./exam.interface";

// Exams (Phase 7.1). One exam covers every section of one class. Creating an
// exam for several classes at once makes one exam per class.
// See docs/EXAMS.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const examSelect = {
  id: true,
  branchId: true,
  academicYearId: true,
  semesterId: true,
  classId: true,
  examTypeId: true,
  name: true,
  startDate: true,
  endDate: true,
  status: true,
  createdAt: true,
  academicYear: { select: { id: true, name: true } },
  semester: { select: { id: true, name: true, sequence: true } },
  class: { select: { id: true, name: true, displayOrder: true } },
  examType: { select: { id: true, name: true, code: true } },
  _count: { select: { subjects: true } },
} as const;

type ExamQueryRow = Omit<ExamRow, "subjectCount"> & { _count: { subjects: number } };

const toRow = ({ _count, ...row }: ExamQueryRow): ExamRow => ({
  ...row,
  subjectCount: _count.subjects,
});

const prismaExamRepository: ExamRepository = {
  async findAcademicYear(academicYearId) {
    return prisma.academicYear.findUnique({
      where: { id: academicYearId },
      select: {
        id: true,
        branchId: true,
        name: true,
        status: true,
        startDate: true,
        endDate: true,
      },
    });
  },
  async findSemester(semesterId) {
    return prisma.semester.findUnique({
      where: { id: semesterId },
      select: {
        id: true,
        branchId: true,
        academicYearId: true,
        name: true,
        startDate: true,
        endDate: true,
      },
    });
  },
  async findExamType(examTypeId) {
    return prisma.examType.findUnique({
      where: { id: examTypeId },
      select: { id: true, branchId: true, name: true, code: true, status: true },
    });
  },
  async findClasses(classIds) {
    return prisma.class.findMany({
      where: { id: { in: [...classIds] } },
      select: { id: true, branchId: true, name: true, status: true },
    });
  },
  async findNameClashes(academicYearId, classIds, name, exceptExamId) {
    const rows = await prisma.exam.findMany({
      where: {
        academicYearId,
        classId: { in: [...classIds] },
        name: { equals: name, mode: "insensitive" },
        ...(exceptExamId ? { id: { not: exceptExamId } } : {}),
      },
      select: { class: { select: { name: true } } },
    });
    return rows.map((row) => row.class.name);
  },
  async findMany(branchId, filters) {
    const rows = await prisma.exam.findMany({
      where: {
        branchId,
        academicYearId: filters.academicYearId,
        ...(filters.semesterId ? { semesterId: filters.semesterId } : {}),
        ...(filters.classId ? { classId: filters.classId } : {}),
        ...(filters.status ? { status: filters.status } : {}),
      },
      select: examSelect,
    });
    return rows.map(toRow);
  },
  async findById(examId) {
    const row = await prisma.exam.findUnique({ where: { id: examId }, select: examSelect });
    return row ? toRow(row) : null;
  },
  async countDependents(examId) {
    const [marks, results, admitCards, seatPlans] = await Promise.all([
      prisma.studentMark.count({ where: { examId } }),
      prisma.studentResult.count({ where: { examId } }),
      prisma.admitCard.count({ where: { examId } }),
      prisma.seatPlan.count({ where: { examId } }),
    ]);
    return marks + results + admitCards + seatPlans;
  },
  async findSubjectDates(examId) {
    const rows = await prisma.examSubject.findMany({
      where: { examId },
      select: { examDate: true, subject: { select: { name: true } } },
    });
    return rows.map((row) => ({ name: row.subject.name, examDate: row.examDate }));
  },
  async createMany(data) {
    const rows = await prisma.$transaction(async (tx) => {
      const created = [];
      for (const item of data) {
        created.push(await tx.exam.create({ data: item, select: examSelect }));
      }
      return created;
    }, transactionOptions);
    return rows.map(toRow);
  },
  async update(examId, data) {
    return toRow(await prisma.exam.update({ where: { id: examId }, data, select: examSelect }));
  },
  async delete(examId) {
    await prisma.exam.delete({ where: { id: examId } });
  },
};

const dateKey = (date: Date | null): string | null =>
  date ? date.toISOString().slice(0, 10) : null;

const toRecord = (row: ExamRow): ExamRecord => ({
  ...row,
  startDate: dateKey(row.startDate),
  endDate: dateKey(row.endDate),
  class: { id: row.class.id, name: row.class.name },
});

// Semester order (year-level exams last), then class order, then date and name.
const examOrder = (left: ExamRow, right: ExamRow): number =>
  (left.semester?.sequence ?? Number.MAX_SAFE_INTEGER) -
    (right.semester?.sequence ?? Number.MAX_SAFE_INTEGER) ||
  left.class.displayOrder - right.class.displayOrder ||
  left.class.name.localeCompare(right.class.name) ||
  (dateKey(left.startDate) ?? "9999").localeCompare(dateKey(right.startDate) ?? "9999") ||
  left.name.localeCompare(right.name);

// Manual status changes allowed in step 7.1. ONGOING, COMPLETED and PUBLISHED
// are reached through marks entry and results (later steps).
const allowedTransitions: Readonly<Record<ExamStatus, readonly ManualExamStatus[]>> = {
  DRAFT: ["SCHEDULED", "CANCELLED"],
  SCHEDULED: ["DRAFT", "CANCELLED"],
  CANCELLED: ["DRAFT"],
  ONGOING: [],
  COMPLETED: [],
  PUBLISHED: [],
};
const editableStatuses: readonly ExamStatus[] = ["DRAFT", "SCHEDULED"];
const deletableStatuses: readonly ExamStatus[] = ["DRAFT", "CANCELLED"];

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
const isForeignKeyError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003";

type FieldProblem = Readonly<{
  field: "semesterId" | "examTypeId" | "classIds";
  reason: "NOT_FOUND" | "INACTIVE" | "OTHER_YEAR";
  id?: string;
}>;

const yearNotFound = () =>
  new AppError(404, "The requested academic year was not found", {
    code: "ACADEMIC_YEAR_NOT_FOUND",
  });
const yearInactive = () =>
  new AppError(422, "Exams can only be created in an active academic year", {
    code: "ACADEMIC_YEAR_INACTIVE",
  });
const notFound = () =>
  new AppError(404, "The requested exam was not found", { code: "EXAM_NOT_FOUND" });
const contextInvalid = (fields: readonly FieldProblem[]) =>
  new AppError(422, "Some exam details are not valid for this branch and academic year", {
    code: "EXAM_CONTEXT_INVALID",
    details: { fields },
  });
const invalidRange = () =>
  new AppError(400, "The end date must be on or after the start date", {
    code: "EXAM_DATE_RANGE_INVALID",
  });
const outsideYear = (year: AcademicYearRef) =>
  new AppError(
    422,
    `Exam dates must fall inside the academic year ${year.name} (${dateKey(year.startDate)} to ${dateKey(year.endDate)})`,
    { code: "EXAM_OUTSIDE_YEAR" },
  );
const outsideSemester = (semester: SemesterRef) =>
  new AppError(
    422,
    `Exam dates must fall inside ${semester.name} (${dateKey(semester.startDate) ?? "…"} to ${dateKey(semester.endDate) ?? "…"})`,
    { code: "EXAM_OUTSIDE_SEMESTER" },
  );
const alreadyExists = (classNames: readonly string[]) =>
  new AppError(
    409,
    classNames.length > 0
      ? `An exam with this name already exists for ${classNames.join(", ")}`
      : "An exam with this name already exists for this class",
    { code: "EXAM_ALREADY_EXISTS", details: { classNames } },
  );
const notEditable = (status: ExamStatus) =>
  new AppError(409, `A ${status.toLowerCase()} exam cannot be edited`, {
    code: "EXAM_NOT_EDITABLE",
    details: { status },
  });
const datesRequired = () =>
  new AppError(422, "Set the start and end dates before scheduling the exam", {
    code: "EXAM_DATES_REQUIRED",
  });
const subjectsRequired = () =>
  new AppError(422, "Add the exam subjects before scheduling the exam", {
    code: "EXAM_SUBJECTS_REQUIRED",
  });
const subjectDatesRequired = (subjects: readonly string[]) =>
  new AppError(422, `Set the exam date for ${subjects.join(", ")} before scheduling the exam`, {
    code: "EXAM_SUBJECT_DATES_REQUIRED",
    details: { subjects },
  });
const subjectDatesOutside = (subjects: readonly string[]) =>
  new AppError(
    409,
    `The exam dates must still cover the routine of ${subjects.join(", ")}; change those subject dates first`,
    { code: "EXAM_SUBJECT_DATES_OUTSIDE", details: { subjects } },
  );
const invalidTransition = (from: ExamStatus, to: ManualExamStatus) =>
  new AppError(409, `An exam cannot move from ${from} to ${to}`, {
    code: "EXAM_STATUS_CHANGE_INVALID",
    details: { from, to },
  });
const notDeletable = (status: ExamStatus) =>
  new AppError(409, "Only draft or cancelled exams can be deleted", {
    code: "EXAM_NOT_DELETABLE",
    details: { status },
  });
const inUse = () =>
  new AppError(409, "This exam already has marks, results or admit cards and cannot be deleted", {
    code: "EXAM_IN_USE",
  });

const snapshot = (row: ExamRow) => ({
  academicYear: row.academicYear.name,
  semester: row.semester?.name ?? null,
  class: row.class.name,
  examType: row.examType.code,
  name: row.name,
  startDate: dateKey(row.startDate),
  endDate: dateKey(row.endDate),
  status: row.status,
});

type ExamServiceOptions = Readonly<{
  repository?: ExamRepository;
  audit?: AuditServiceOptions;
}>;

const createExamService = (options: ExamServiceOptions = {}) => {
  const repository = options.repository ?? prismaExamRepository;

  const audit = (
    action: string,
    row: ExamRow,
    context: AuditContext,
    data: { beforeData?: ReturnType<typeof snapshot>; afterData?: ReturnType<typeof snapshot> },
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "exams",
        branchId: row.branchId,
        entityType: "Exam",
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

  const getForBranch = async (examId: string, branchId: string): Promise<ExamRow> => {
    const row = await repository.findById(examId);
    if (!row || row.branchId !== branchId) {
      throw notFound();
    }
    return row;
  };

  const checkSemester = async (
    semesterId: string,
    branchId: string,
    academicYearId: string,
    problems: FieldProblem[],
  ): Promise<SemesterRef | null> => {
    const semester = await repository.findSemester(semesterId);
    if (!semester || semester.branchId !== branchId) {
      problems.push({ field: "semesterId", reason: "NOT_FOUND", id: semesterId });
      return null;
    }
    if (semester.academicYearId !== academicYearId) {
      problems.push({ field: "semesterId", reason: "OTHER_YEAR", id: semesterId });
      return null;
    }
    return semester;
  };

  const checkExamType = async (
    examTypeId: string,
    branchId: string,
    problems: FieldProblem[],
  ): Promise<ExamTypeRow | null> => {
    const type = await repository.findExamType(examTypeId);
    if (!type || (type.branchId !== null && type.branchId !== branchId)) {
      problems.push({ field: "examTypeId", reason: "NOT_FOUND", id: examTypeId });
      return null;
    }
    if (type.status !== "ACTIVE") {
      problems.push({ field: "examTypeId", reason: "INACTIVE", id: examTypeId });
      return null;
    }
    return type;
  };

  // Dates are optional while the exam is a draft. When set they must be in
  // order, inside the academic year, and inside the semester's dates if any.
  const checkDates = (
    year: AcademicYearRef,
    semester: SemesterRef | null,
    startDate: Date | null,
    endDate: Date | null,
  ): void => {
    if (startDate && endDate && startDate > endDate) {
      throw invalidRange();
    }
    for (const date of [startDate, endDate]) {
      if (!date) {
        continue;
      }
      if (date < year.startDate || date > year.endDate) {
        throw outsideYear(year);
      }
      if (
        semester &&
        ((semester.startDate && date < semester.startDate) ||
          (semester.endDate && date > semester.endDate))
      ) {
        throw outsideSemester(semester);
      }
    }
  };

  const listExams = async (
    branchId: string,
    filters: ExamFilters,
  ): Promise<readonly ExamRecord[]> => {
    await getYear(filters.academicYearId, branchId);
    return [...(await repository.findMany(branchId, filters))].sort(examOrder).map(toRecord);
  };

  const getExam = async (examId: string, branchId: string): Promise<ExamRecord> =>
    toRecord(await getForBranch(examId, branchId));

  const createExams = async (
    branchId: string,
    input: CreateExamInput,
    context: AuditContext,
  ): Promise<readonly ExamRecord[]> => {
    const year = await getYear(input.academicYearId, branchId);
    if (year.status !== "ACTIVE") {
      throw yearInactive();
    }

    const problems: FieldProblem[] = [];
    const semester = input.semesterId
      ? await checkSemester(input.semesterId, branchId, year.id, problems)
      : null;
    await checkExamType(input.examTypeId, branchId, problems);

    const classIds = [...new Set(input.classIds)];
    const classes = await repository.findClasses(classIds);
    for (const classId of classIds) {
      const found = classes.find((item) => item.id === classId);
      if (!found || found.branchId !== branchId) {
        problems.push({ field: "classIds", reason: "NOT_FOUND", id: classId });
      } else if (found.status !== "ACTIVE") {
        problems.push({ field: "classIds", reason: "INACTIVE", id: classId });
      }
    }
    if (problems.length > 0) {
      throw contextInvalid(problems);
    }

    const startDate = input.startDate ?? null;
    const endDate = input.endDate ?? null;
    checkDates(year, semester, startDate, endDate);

    const clashes = await repository.findNameClashes(year.id, classIds, input.name);
    if (clashes.length > 0) {
      throw alreadyExists(clashes);
    }

    const data: ExamCreateData[] = classIds.map((classId) => ({
      branchId,
      academicYearId: year.id,
      semesterId: semester?.id ?? null,
      classId,
      examTypeId: input.examTypeId,
      name: input.name,
      startDate,
      endDate,
    }));

    let rows: readonly ExamRow[];
    try {
      rows = await repository.createMany(data);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw alreadyExists([]);
      }
      throw error;
    }
    for (const row of rows) {
      await audit("EXAM_CREATED", row, context, { afterData: snapshot(row) });
    }
    return [...rows].sort(examOrder).map(toRecord);
  };

  const updateExam = async (
    examId: string,
    branchId: string,
    input: UpdateExamInput,
    context: AuditContext,
  ): Promise<ExamRecord> => {
    const before = await getForBranch(examId, branchId);
    if (!editableStatuses.includes(before.status)) {
      throw notEditable(before.status);
    }
    const year = await getYear(before.academicYearId, branchId);

    const problems: FieldProblem[] = [];
    const semesterId = input.semesterId === undefined ? before.semesterId : input.semesterId;
    const semester = semesterId
      ? await checkSemester(semesterId, branchId, year.id, problems)
      : null;
    if (input.examTypeId !== undefined && input.examTypeId !== before.examTypeId) {
      await checkExamType(input.examTypeId, branchId, problems);
    }
    if (problems.length > 0) {
      throw contextInvalid(problems);
    }

    const startDate = input.startDate === undefined ? before.startDate : input.startDate;
    const endDate = input.endDate === undefined ? before.endDate : input.endDate;
    checkDates(year, semester, startDate, endDate);
    if (before.status === "SCHEDULED" && (!startDate || !endDate)) {
      throw datesRequired();
    }
    if (input.startDate !== undefined || input.endDate !== undefined) {
      const outside = (await repository.findSubjectDates(examId))
        .filter(
          (subject) =>
            subject.examDate !== null &&
            ((startDate && subject.examDate < startDate) ||
              (endDate && subject.examDate > endDate)),
        )
        .map((subject) => subject.name);
      if (outside.length > 0) {
        throw subjectDatesOutside(outside);
      }
    }

    if (input.name !== undefined && input.name.toLowerCase() !== before.name.toLowerCase()) {
      const clashes = await repository.findNameClashes(
        year.id,
        [before.classId],
        input.name,
        examId,
      );
      if (clashes.length > 0) {
        throw alreadyExists(clashes);
      }
    }

    const changes: ExamUpdateData = {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.semesterId === undefined ? {} : { semesterId: input.semesterId }),
      ...(input.examTypeId === undefined ? {} : { examTypeId: input.examTypeId }),
      ...(input.startDate === undefined ? {} : { startDate: input.startDate }),
      ...(input.endDate === undefined ? {} : { endDate: input.endDate }),
    };

    let row: ExamRow;
    try {
      row = await repository.update(examId, changes);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw alreadyExists([before.class.name]);
      }
      throw error;
    }
    await audit("EXAM_UPDATED", row, context, {
      beforeData: snapshot(before),
      afterData: snapshot(row),
    });
    return toRecord(row);
  };

  const changeStatus = async (
    examId: string,
    branchId: string,
    status: ManualExamStatus,
    context: AuditContext,
  ): Promise<ExamRecord> => {
    const before = await getForBranch(examId, branchId);
    if (!allowedTransitions[before.status].includes(status)) {
      throw invalidTransition(before.status, status);
    }
    if (status === "SCHEDULED") {
      if (!before.startDate || !before.endDate) {
        throw datesRequired();
      }
      // A scheduled exam has its routine ready: at least one subject, each with a date.
      const subjects = await repository.findSubjectDates(examId);
      if (subjects.length === 0) {
        throw subjectsRequired();
      }
      const undated = subjects.filter((subject) => subject.examDate === null).map((s) => s.name);
      if (undated.length > 0) {
        throw subjectDatesRequired(undated);
      }
    }
    const row = await repository.update(examId, { status });
    await audit("EXAM_STATUS_CHANGED", row, context, {
      beforeData: snapshot(before),
      afterData: snapshot(row),
    });
    return toRecord(row);
  };

  const deleteExam = async (
    examId: string,
    branchId: string,
    context: AuditContext,
  ): Promise<void> => {
    const before = await getForBranch(examId, branchId);
    if (!deletableStatuses.includes(before.status)) {
      throw notDeletable(before.status);
    }
    if ((await repository.countDependents(examId)) > 0) {
      throw inUse();
    }
    try {
      await repository.delete(examId);
    } catch (error) {
      if (isForeignKeyError(error)) {
        throw inUse();
      }
      throw error;
    }
    await audit("EXAM_DELETED", before, context, { beforeData: snapshot(before) });
  };

  return { changeStatus, createExams, deleteExam, getExam, listExams, updateExam };
};

const examService = createExamService();

export type { ExamServiceOptions };
export { allowedTransitions, createExamService, examService, prismaExamRepository };
