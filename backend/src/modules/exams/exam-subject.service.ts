import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { holidayReasons } from "../holidays/holiday.calendar";
import type { HolidayRule } from "../holidays/holiday.interface";
import { prismaHolidayRepository } from "../holidays/holiday.service";
import type {
  AddExamSubjectInput,
  AuditContext,
  ClassSubjectRef,
  ExamContext,
  ExamSubjectData,
  ExamSubjectList,
  ExamSubjectMarks,
  ExamSubjectRecord,
  ExamSubjectRepository,
  ExamSubjectRow,
  UpdateExamSubjectInput,
} from "./exam.interface";

// Exam subjects and schedule (Phase 7.2). Each subject of an exam has a
// marks split (CQ only, or CQ + MCQ; client default 100) with pass marks
// (default 33% of full marks), and a date, time and room. See docs/EXAMS.md.

const DEFAULT_FULL_MARKS = 100;
const PASS_PERCENT = 33;

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const subjectSelect = {
  id: true,
  examId: true,
  subjectId: true,
  examDate: true,
  startTime: true,
  endTime: true,
  room: true,
  cqFullMarks: true,
  mcqFullMarks: true,
  fullMarks: true,
  passMarks: true,
  subject: { select: { id: true, name: true, code: true } },
} as const;

type DecimalLike = { toString(): string } | null;
type SubjectQueryRow = Omit<
  ExamSubjectRow,
  "cqFullMarks" | "mcqFullMarks" | "fullMarks" | "passMarks"
> & {
  cqFullMarks: DecimalLike;
  mcqFullMarks: DecimalLike;
  fullMarks: DecimalLike;
  passMarks: DecimalLike;
};

const numberOrNull = (value: DecimalLike): number | null =>
  value === null ? null : Number(value.toString());

const toRow = (row: SubjectQueryRow): ExamSubjectRow => ({
  ...row,
  cqFullMarks: numberOrNull(row.cqFullMarks),
  mcqFullMarks: numberOrNull(row.mcqFullMarks),
  fullMarks: numberOrNull(row.fullMarks),
  passMarks: numberOrNull(row.passMarks),
});

const prismaExamSubjectRepository: ExamSubjectRepository = {
  async findExam(examId) {
    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      select: {
        id: true,
        branchId: true,
        academicYearId: true,
        classId: true,
        name: true,
        status: true,
        startDate: true,
        endDate: true,
        class: { select: { name: true } },
        academicYear: { select: { startDate: true, endDate: true } },
      },
    });
    if (!exam) return null;
    const { class: klass, academicYear, ...rest } = exam;
    return {
      ...rest,
      className: klass.name,
      yearStartDate: academicYear.startDate,
      yearEndDate: academicYear.endDate,
    };
  },
  async findClassSubjects(academicYearId, classId) {
    const rows = await prisma.classSubject.findMany({
      where: { academicYearId, classId },
      select: {
        subjectId: true,
        role: true,
        subject: { select: { name: true, code: true, status: true } },
      },
    });
    return rows.map((row) => ({
      subjectId: row.subjectId,
      role: row.role,
      name: row.subject.name,
      code: row.subject.code,
      status: row.subject.status,
    }));
  },
  async findMany(examId) {
    const rows = await prisma.examSubject.findMany({ where: { examId }, select: subjectSelect });
    return rows.map(toRow);
  },
  async findById(examSubjectId) {
    const row = await prisma.examSubject.findUnique({
      where: { id: examSubjectId },
      select: subjectSelect,
    });
    return row ? toRow(row) : null;
  },
  async countMarks(examId, subjectId) {
    return prisma.studentMark.count({ where: { examId, subjectId } });
  },
  async createMany(examId, rows) {
    const created = await prisma.$transaction(async (tx) => {
      const result = [];
      for (const row of rows) {
        result.push(
          await tx.examSubject.create({ data: { ...row, examId }, select: subjectSelect }),
        );
      }
      return result;
    }, transactionOptions);
    return created.map(toRow);
  },
  async update(examSubjectId, data) {
    return toRow(
      await prisma.examSubject.update({
        where: { id: examSubjectId },
        data,
        select: subjectSelect,
      }),
    );
  },
  async delete(examSubjectId) {
    await prisma.examSubject.delete({ where: { id: examSubjectId } });
  },
};

const dateKey = (date: Date | null): string | null =>
  date ? date.toISOString().slice(0, 10) : null;

const defaultPassMarks = (fullMarks: number): number => Math.ceil((fullMarks * PASS_PERCENT) / 100);

// Date first (undated last), then start time, then subject name.
const routineOrder = (left: ExamSubjectRow, right: ExamSubjectRow): number =>
  (dateKey(left.examDate) ?? "9999").localeCompare(dateKey(right.examDate) ?? "9999") ||
  (left.startTime ?? "99").localeCompare(right.startTime ?? "99") ||
  left.subject.name.localeCompare(right.subject.name);

const toRecord = (
  row: ExamSubjectRow,
  roles: ReadonlyMap<string, ClassSubjectRef>,
): ExamSubjectRecord => ({
  ...row,
  role: roles.get(row.subjectId)?.role ?? null,
  examDate: dateKey(row.examDate),
});

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const examNotFound = () =>
  new AppError(404, "The requested exam was not found", { code: "EXAM_NOT_FOUND" });
const notFound = () =>
  new AppError(404, "The requested exam subject was not found", {
    code: "EXAM_SUBJECT_NOT_FOUND",
  });
const notEditable = (exam: ExamContext) =>
  new AppError(409, `The subjects of a ${exam.status.toLowerCase()} exam cannot be changed`, {
    code: "EXAM_NOT_EDITABLE",
    details: { status: exam.status },
  });
const notInClass = (exam: ExamContext) =>
  new AppError(
    422,
    `This subject is not assigned to ${exam.className} for the exam's academic year (see Class subject assignments)`,
    { code: "EXAM_SUBJECT_NOT_IN_CLASS" },
  );
const subjectInactive = () =>
  new AppError(422, "This subject is inactive", { code: "EXAM_SUBJECT_INACTIVE" });
const alreadyAdded = () =>
  new AppError(409, "This subject is already part of the exam", { code: "EXAM_SUBJECT_EXISTS" });
const passInvalid = (fullMarks: number) =>
  new AppError(422, `Pass marks must be between 0 and the full marks (${fullMarks})`, {
    code: "EXAM_SUBJECT_PASS_MARKS_INVALID",
  });
const hasMarks = () =>
  new AppError(
    409,
    "Marks have already been entered for this subject, so its marks cannot be changed and it cannot be removed",
    { code: "EXAM_SUBJECT_HAS_MARKS" },
  );
const dateRequired = () =>
  new AppError(422, "The exam is scheduled, so every subject needs an exam date", {
    code: "EXAM_SUBJECT_DATES_REQUIRED",
  });
const outsideExam = (exam: ExamContext) => {
  const from = dateKey(exam.startDate ?? exam.yearStartDate);
  const to = dateKey(exam.endDate ?? exam.yearEndDate);
  return new AppError(422, `The subject date must be between ${from} and ${to}`, {
    code: "EXAM_SUBJECT_DATE_OUTSIDE",
  });
};
const onHoliday = (names: readonly string[]) =>
  new AppError(422, `The date is a holiday: ${names.join(", ")}`, {
    code: "EXAM_SUBJECT_ON_HOLIDAY",
    details: { holidays: names },
  });
const timeClash = (other: ExamSubjectRow) =>
  new AppError(
    409,
    `${other.subject.name} is already scheduled at ${other.startTime}–${other.endTime} that day`,
    { code: "EXAM_SUBJECT_TIME_CLASH", details: { subjectId: other.subjectId } },
  );

const snapshot = (row: ExamSubjectRow) => ({
  subject: row.subject.code,
  examDate: dateKey(row.examDate),
  startTime: row.startTime,
  endTime: row.endTime,
  room: row.room,
  cqFullMarks: row.cqFullMarks,
  mcqFullMarks: row.mcqFullMarks,
  fullMarks: row.fullMarks,
  passMarks: row.passMarks,
});

const editableStatuses = ["DRAFT", "SCHEDULED"] as const;

type ExamSubjectServiceOptions = Readonly<{
  repository?: ExamSubjectRepository;
  holidayRules?: (date: Date) => Promise<readonly HolidayRule[]>;
  audit?: AuditServiceOptions;
}>;

const createExamSubjectService = (options: ExamSubjectServiceOptions = {}) => {
  const repository = options.repository ?? prismaExamSubjectRepository;
  const holidayRules =
    options.holidayRules ?? ((date: Date) => prismaHolidayRepository.findActiveCandidates(date));

  const audit = (
    action: string,
    exam: ExamContext,
    row: ExamSubjectRow,
    context: AuditContext,
    data: { beforeData?: ReturnType<typeof snapshot>; afterData?: ReturnType<typeof snapshot> },
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "exams",
        branchId: exam.branchId,
        entityType: "ExamSubject",
        entityId: row.id,
        ...data,
      },
      options.audit,
    );

  const getExam = async (examId: string, branchId: string): Promise<ExamContext> => {
    const exam = await repository.findExam(examId);
    if (!exam || exam.branchId !== branchId) {
      throw examNotFound();
    }
    return exam;
  };

  const getEditableExam = async (examId: string, branchId: string): Promise<ExamContext> => {
    const exam = await getExam(examId, branchId);
    if (!(editableStatuses as readonly string[]).includes(exam.status)) {
      throw notEditable(exam);
    }
    return exam;
  };

  const getSubject = async (exam: ExamContext, examSubjectId: string): Promise<ExamSubjectRow> => {
    const row = await repository.findById(examSubjectId);
    if (!row || row.examId !== exam.id) {
      throw notFound();
    }
    return row;
  };

  const resolveMarks = (input: ExamSubjectMarks) => {
    const cqFullMarks = input.cqFullMarks;
    const mcqFullMarks = input.mcqFullMarks ?? null;
    const fullMarks = cqFullMarks + (mcqFullMarks ?? 0);
    const passMarks = input.passMarks ?? defaultPassMarks(fullMarks);
    if (passMarks < 0 || passMarks > fullMarks) {
      throw passInvalid(fullMarks);
    }
    return { cqFullMarks, mcqFullMarks, fullMarks, passMarks };
  };

  // Date inside the exam (or the year if the exam has no dates yet), not on a
  // students' holiday, and no time overlap with another subject of this exam.
  const checkSchedule = async (
    exam: ExamContext,
    schedule: Pick<ExamSubjectData, "examDate" | "startTime" | "endTime">,
    others: readonly ExamSubjectRow[],
  ): Promise<void> => {
    const { examDate, startTime, endTime } = schedule;
    if (!examDate) {
      if (exam.status === "SCHEDULED") throw dateRequired();
      return;
    }
    const from = exam.startDate ?? exam.yearStartDate;
    const to = exam.endDate ?? exam.yearEndDate;
    if (examDate < from || examDate > to) {
      throw outsideExam(exam);
    }
    const holidays = holidayReasons(examDate, await holidayRules(examDate), "students").map(
      (reason) => (reason.type === "WEEKLY" ? "Weekly holiday" : reason.title),
    );
    if (holidays.length > 0) {
      throw onHoliday(holidays);
    }
    if (startTime && endTime) {
      const clash = others.find(
        (other) =>
          dateKey(other.examDate) === dateKey(examDate) &&
          other.startTime !== null &&
          other.endTime !== null &&
          other.startTime < endTime &&
          startTime < other.endTime,
      );
      if (clash) throw timeClash(clash);
    }
  };

  const listSubjects = async (examId: string, branchId: string): Promise<ExamSubjectList> => {
    const exam = await getExam(examId, branchId);
    const [rows, classSubjects] = await Promise.all([
      repository.findMany(exam.id),
      repository.findClassSubjects(exam.academicYearId, exam.classId),
    ]);
    const roles = new Map(classSubjects.map((item) => [item.subjectId, item]));
    const added = new Set(rows.map((row) => row.subjectId));
    return {
      exam: {
        id: exam.id,
        name: exam.name,
        status: exam.status,
        startDate: dateKey(exam.startDate),
        endDate: dateKey(exam.endDate),
        class: { id: exam.classId, name: exam.className },
      },
      subjects: [...rows].sort(routineOrder).map((row) => toRecord(row, roles)),
      notAdded: classSubjects
        .filter((item) => !added.has(item.subjectId) && item.status === "ACTIVE")
        .sort((left, right) => left.name.localeCompare(right.name))
        .map(({ subjectId, name, code, role }) => ({ subjectId, name, code, role })),
    };
  };

  const addSubject = async (
    examId: string,
    branchId: string,
    input: AddExamSubjectInput,
    context: AuditContext,
  ): Promise<ExamSubjectRecord> => {
    const exam = await getEditableExam(examId, branchId);
    const classSubjects = await repository.findClassSubjects(exam.academicYearId, exam.classId);
    const classSubject = classSubjects.find((item) => item.subjectId === input.subjectId);
    if (!classSubject) throw notInClass(exam);
    if (classSubject.status !== "ACTIVE") throw subjectInactive();

    const others = await repository.findMany(exam.id);
    if (others.some((row) => row.subjectId === input.subjectId)) throw alreadyAdded();

    const data: ExamSubjectData = {
      ...resolveMarks(input),
      examDate: input.examDate ?? null,
      startTime: input.startTime ?? null,
      endTime: input.endTime ?? null,
      room: input.room ?? null,
    };
    await checkSchedule(exam, data, others);

    let row: ExamSubjectRow;
    try {
      [row] = (await repository.createMany(exam.id, [{ ...data, subjectId: input.subjectId }])) as [
        ExamSubjectRow,
      ];
    } catch (error) {
      if (isUniqueConstraintError(error)) throw alreadyAdded();
      throw error;
    }
    await audit("EXAM_SUBJECT_ADDED", exam, row, context, { afterData: snapshot(row) });
    return toRecord(row, new Map(classSubjects.map((item) => [item.subjectId, item])));
  };

  // Adds every active class subject that is not in the exam yet, with the
  // same marks split and no schedule. The routine is filled in afterwards.
  const addAllSubjects = async (
    examId: string,
    branchId: string,
    marks: ExamSubjectMarks,
    context: AuditContext,
  ): Promise<ExamSubjectList> => {
    const exam = await getEditableExam(examId, branchId);
    if (exam.status === "SCHEDULED") throw dateRequired();
    const resolved = resolveMarks(marks);
    const [rows, classSubjects] = await Promise.all([
      repository.findMany(exam.id),
      repository.findClassSubjects(exam.academicYearId, exam.classId),
    ]);
    const added = new Set(rows.map((row) => row.subjectId));
    const missing = classSubjects.filter(
      (item) => !added.has(item.subjectId) && item.status === "ACTIVE",
    );
    if (missing.length > 0) {
      let created: readonly ExamSubjectRow[];
      try {
        created = await repository.createMany(
          exam.id,
          missing.map((item) => ({
            ...resolved,
            subjectId: item.subjectId,
            examDate: null,
            startTime: null,
            endTime: null,
            room: null,
          })),
        );
      } catch (error) {
        if (isUniqueConstraintError(error)) throw alreadyAdded();
        throw error;
      }
      for (const row of created) {
        await audit("EXAM_SUBJECT_ADDED", exam, row, context, { afterData: snapshot(row) });
      }
    }
    return listSubjects(examId, branchId);
  };

  const updateSubject = async (
    examId: string,
    branchId: string,
    examSubjectId: string,
    input: UpdateExamSubjectInput,
    context: AuditContext,
  ): Promise<ExamSubjectRecord> => {
    const exam = await getEditableExam(examId, branchId);
    const before = await getSubject(exam, examSubjectId);

    const marksChanged =
      input.cqFullMarks !== undefined ||
      input.mcqFullMarks !== undefined ||
      input.passMarks !== undefined;
    let marks = {};
    if (marksChanged) {
      if ((await repository.countMarks(exam.id, before.subjectId)) > 0) throw hasMarks();
      const cqFullMarks = input.cqFullMarks ?? before.cqFullMarks ?? DEFAULT_FULL_MARKS;
      const mcqFullMarks =
        input.mcqFullMarks === undefined ? before.mcqFullMarks : input.mcqFullMarks;
      // Pass marks follow the new full marks unless given or unchanged totals.
      const fullMarks = cqFullMarks + (mcqFullMarks ?? 0);
      const passMarks =
        input.passMarks ??
        (fullMarks === before.fullMarks && before.passMarks !== null
          ? before.passMarks
          : undefined);
      marks = resolveMarks({ cqFullMarks, mcqFullMarks, passMarks });
    }

    const schedule = {
      examDate: input.examDate === undefined ? before.examDate : input.examDate,
      startTime: input.startTime === undefined ? before.startTime : input.startTime,
      endTime: input.endTime === undefined ? before.endTime : input.endTime,
    };
    const scheduleChanged =
      input.examDate !== undefined || input.startTime !== undefined || input.endTime !== undefined;
    if (scheduleChanged) {
      const others = (await repository.findMany(exam.id)).filter((row) => row.id !== before.id);
      await checkSchedule(exam, schedule, others);
    }

    const row = await repository.update(examSubjectId, {
      ...marks,
      ...(input.examDate === undefined ? {} : { examDate: input.examDate }),
      ...(input.startTime === undefined ? {} : { startTime: input.startTime }),
      ...(input.endTime === undefined ? {} : { endTime: input.endTime }),
      ...(input.room === undefined ? {} : { room: input.room }),
    });
    await audit("EXAM_SUBJECT_UPDATED", exam, row, context, {
      beforeData: snapshot(before),
      afterData: snapshot(row),
    });
    const classSubjects = await repository.findClassSubjects(exam.academicYearId, exam.classId);
    return toRecord(row, new Map(classSubjects.map((item) => [item.subjectId, item])));
  };

  const removeSubject = async (
    examId: string,
    branchId: string,
    examSubjectId: string,
    context: AuditContext,
  ): Promise<void> => {
    const exam = await getEditableExam(examId, branchId);
    const before = await getSubject(exam, examSubjectId);
    if ((await repository.countMarks(exam.id, before.subjectId)) > 0) throw hasMarks();
    await repository.delete(examSubjectId);
    await audit("EXAM_SUBJECT_REMOVED", exam, before, context, { beforeData: snapshot(before) });
  };

  return { addAllSubjects, addSubject, listSubjects, removeSubject, updateSubject };
};

const examSubjectService = createExamSubjectService();

export type { ExamSubjectServiceOptions };
export {
  createExamSubjectService,
  DEFAULT_FULL_MARKS,
  defaultPassMarks,
  examSubjectService,
  prismaExamSubjectRepository,
};
