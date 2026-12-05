import { randomUUID } from "node:crypto";
import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { yearRosterStatus } from "../../utility/enrollmentRoster";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type { AccessScope } from "../users/user.interface";
import { prismaAccessScope } from "../users/user.repository";
import type {
  Assignment,
  AuditContext,
  HistoryEntry,
  MarkEntryInput,
  MarkRow,
  MarkSheet,
  MarksExam,
  MarksRepository,
  MarksSection,
  MarksSubject,
  MarkValues,
  MarkWrite,
  RosterStudent,
  SheetKey,
  SheetOverview,
  SheetStatus,
  SheetStudent,
  SheetSummary,
} from "./marks.interface";

// Marks entry (Phase 7.4). A mark sheet is one exam + section + subject.
// - The subject teacher (TeacherAssignment for the section and subject)
//   enters marks and submits the sheet. Needs marks.create.
// - The class teacher of the section verifies and locks the sheet, or returns
//   it with a reason. Needs marks.approve.
// - marks.update lets an exam controller do both for any sheet of the branch.
// - marks.revoke unlocks a locked sheet with a reason.
// Every change is kept in MarkHistory. See docs/MARKS.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike | null): number | null =>
  value === null ? null : Number(value.toString());
const required = (value: DecimalLike | null, fallback: number): number =>
  toNumber(value) ?? fallback;

const prismaMarksRepository: MarksRepository = {
  async findExam(examId) {
    const row = await prisma.exam.findUnique({
      where: { id: examId },
      select: {
        id: true,
        branchId: true,
        academicYearId: true,
        classId: true,
        name: true,
        status: true,
        class: { select: { name: true } },
      },
    });
    return row ? { ...row, className: row.class.name } : null;
  },
  async findSubjects(exam) {
    const [subjects, classSubjects] = await Promise.all([
      prisma.examSubject.findMany({
        where: { examId: exam.id },
        select: {
          subjectId: true,
          examDate: true,
          cqFullMarks: true,
          mcqFullMarks: true,
          fullMarks: true,
          passMarks: true,
          subject: { select: { name: true, code: true } },
        },
        orderBy: [{ examDate: "asc" }, { startTime: "asc" }],
      }),
      prisma.classSubject.findMany({
        where: { academicYearId: exam.academicYearId, classId: exam.classId },
        select: { subjectId: true, role: true },
      }),
    ]);
    const roles = new Map(classSubjects.map((row) => [row.subjectId, row.role]));
    return subjects.map((row) => ({
      subjectId: row.subjectId,
      name: row.subject.name,
      code: row.subject.code,
      role: roles.get(row.subjectId) ?? "COMPULSORY",
      examDate: row.examDate,
      cqFullMarks: required(row.cqFullMarks, 100),
      mcqFullMarks: toNumber(row.mcqFullMarks),
      fullMarks: required(row.fullMarks, 100),
      passMarks: required(row.passMarks, 33),
    }));
  },
  async findSections(exam) {
    const rows = await prisma.section.findMany({
      where: { academicYearId: exam.academicYearId, classId: exam.classId },
      select: { id: true, name: true, classTeacher: { select: { userId: true, fullName: true } } },
      orderBy: { name: "asc" },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      classTeacherUserId: row.classTeacher?.userId ?? null,
      classTeacherName: row.classTeacher?.fullName ?? null,
    }));
  },
  async findRoster(exam) {
    const rows = await prisma.enrollment.findMany({
      where: {
        academicYearId: exam.academicYearId,
        classId: exam.classId,
        status: yearRosterStatus,
      },
      select: {
        studentId: true,
        sectionId: true,
        rollNumber: true,
        student: { select: { fullName: true, studentNumber: true } },
        subjects: { select: { classSubject: { select: { subjectId: true } } } },
      },
    });
    return rows.map((row) => ({
      studentId: row.studentId,
      sectionId: row.sectionId,
      name: row.student.fullName,
      studentNumber: row.student.studentNumber,
      rollNumber: row.rollNumber,
      chosenSubjectIds: row.subjects.map((subject) => subject.classSubject.subjectId),
    }));
  },
  async findMarks(examId, subjectId) {
    const rows = await prisma.studentMark.findMany({
      where: { examId, ...(subjectId ? { subjectId } : {}) },
      select: {
        id: true,
        studentId: true,
        subjectId: true,
        cqMarks: true,
        mcqMarks: true,
        totalMarks: true,
        isAbsent: true,
        remarks: true,
        status: true,
        lockedAt: true,
        enteredBy: { select: { name: true } },
        verifiedBy: { select: { name: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      studentId: row.studentId,
      subjectId: row.subjectId,
      cqMarks: toNumber(row.cqMarks),
      mcqMarks: toNumber(row.mcqMarks),
      totalMarks: toNumber(row.totalMarks),
      isAbsent: row.isAbsent,
      remarks: row.remarks,
      status: row.status,
      lockedAt: row.lockedAt,
      enteredByName: row.enteredBy?.name ?? null,
      verifiedByName: row.verifiedBy?.name ?? null,
    }));
  },
  async findAssignments(userId, exam) {
    return prisma.teacherAssignment.findMany({
      where: {
        branchId: exam.branchId,
        academicYearId: exam.academicYearId,
        employee: { userId },
      },
      select: { sectionId: true, subjectId: true },
    });
  },
  async saveMarks(exam, subjectId, writes, history, actorId) {
    await prisma.$transaction(async (tx) => {
      const created = writes.filter((write) => write.isNew);
      if (created.length > 0) {
        await tx.studentMark.createMany({
          data: created.map((write) => ({
            id: write.id,
            branchId: exam.branchId,
            examId: exam.id,
            studentId: write.studentId,
            subjectId,
            ...write.values,
            enteredById: actorId,
          })),
        });
      }
      // Changed rows in one statement instead of one update per student
      // (performance review 13.5). Bound parameters only; the lock and
      // marks-split triggers still check every row.
      const updated = writes.filter((entry) => !entry.isNew);
      if (updated.length > 0) {
        const values = Prisma.join(
          updated.map(
            (write) => Prisma.sql`(${write.id}::uuid, ${write.values.cqMarks}::numeric,
              ${write.values.mcqMarks}::numeric, ${write.values.totalMarks}::numeric,
              ${write.values.isAbsent}::boolean, ${write.values.remarks}::text)`,
          ),
        );
        await tx.$executeRaw`
          UPDATE "StudentMark" AS m
          SET "cqMarks" = v.cq, "mcqMarks" = v.mcq, "totalMarks" = v.total,
              "isAbsent" = v.absent, "remarks" = v.remarks, "enteredById" = ${actorId}::uuid
          FROM (VALUES ${values}) AS v(id, cq, mcq, total, absent, remarks)
          WHERE m."id" = v.id`;
      }
      await tx.markHistory.createMany({
        data: history.map((entry) => ({
          branchId: exam.branchId,
          markId: entry.markId,
          action: entry.action,
          ...(entry.beforeData ? { beforeData: { ...entry.beforeData } } : {}),
          ...(entry.afterData ? { afterData: { ...entry.afterData } } : {}),
          reason: entry.reason,
          changedById: actorId,
        })),
      });
    }, transactionOptions);
  },
  async changeStatus(exam, markIds, change, history, actorId) {
    await prisma.$transaction(async (tx) => {
      await tx.studentMark.updateMany({ where: { id: { in: [...markIds] } }, data: change });
      await tx.markHistory.createMany({
        data: history.map((entry) => ({
          branchId: exam.branchId,
          markId: entry.markId,
          action: entry.action,
          reason: entry.reason,
          changedById: actorId,
        })),
      });
    }, transactionOptions);
  },
};

// ------------------------------------------------------------ pure helpers

const cents = (value: number): number => Math.round(value * 100);
const dateKey = (date: Date | null): string | null =>
  date ? date.toISOString().slice(0, 10) : null;

const isEntered = (mark: Pick<MarkRow, "isAbsent" | "cqMarks"> | undefined): boolean =>
  mark !== undefined && (mark.isAbsent || mark.cqMarks !== null);

// Roll numbers sort as numbers when they are numbers, then by name.
const byRoll = (left: RosterStudent, right: RosterStudent): number => {
  const a = left.rollNumber ?? "";
  const b = right.rollNumber ?? "";
  const numeric = /^\d+$/;
  if (numeric.test(a) && numeric.test(b) && Number(a) !== Number(b)) return Number(a) - Number(b);
  return a.localeCompare(b) || left.name.localeCompare(right.name);
};

// The students who sit a subject in a section: everyone for a compulsory
// subject, and only the students who chose it for an optional or 4th subject.
const sheetStudents = (
  roster: readonly RosterStudent[],
  sectionId: string,
  subject: MarksSubject,
): readonly RosterStudent[] =>
  roster
    .filter(
      (student) =>
        student.sectionId === sectionId &&
        (subject.role === "COMPULSORY" || student.chosenSubjectIds.includes(subject.subjectId)),
    )
    .sort(byRoll);

// The lowest status among the sheet's marks.
const sheetStatusOf = (marks: readonly MarkRow[]): SheetStatus => {
  if (marks.length === 0) return "NOT_STARTED";
  if (marks.some((mark) => mark.status === "DRAFT")) return "DRAFT";
  if (marks.some((mark) => mark.status === "SUBMITTED" || mark.status === "VERIFIED")) {
    return "SUBMITTED";
  }
  return "LOCKED";
};

const closedReasonOf = (exam: MarksExam, subject: MarksSubject, today: Date): string | null => {
  if (exam.status === "DRAFT") return "The exam is not scheduled yet.";
  if (exam.status === "CANCELLED") return "The exam is cancelled.";
  if (exam.status === "PUBLISHED") return "The results of this exam are published.";
  if (!subject.examDate) return "This subject has no exam date.";
  if (subject.examDate > today) {
    return `Marks can be entered from ${dateKey(subject.examDate)}, the day of the exam.`;
  }
  return null;
};

// Checks one entry against the marks split and returns the values to save.
const valuesFor = (
  entry: MarkEntryInput,
  subject: MarksSubject,
  remarks: string | null,
): MarkValues | string => {
  if (entry.isAbsent) {
    return { cqMarks: null, mcqMarks: null, totalMarks: null, isAbsent: true, remarks };
  }
  if (entry.cqMarks === null) {
    if (entry.mcqMarks !== null) return "Enter the CQ marks too";
    return { cqMarks: null, mcqMarks: null, totalMarks: null, isAbsent: false, remarks };
  }
  if (cents(entry.cqMarks) > cents(subject.cqFullMarks)) {
    return `CQ marks cannot be more than ${subject.cqFullMarks}`;
  }
  if (subject.mcqFullMarks === null) {
    if (entry.mcqMarks !== null) return "This subject has no MCQ part";
  } else {
    if (entry.mcqMarks === null) return "Enter the MCQ marks too";
    if (cents(entry.mcqMarks) > cents(subject.mcqFullMarks)) {
      return `MCQ marks cannot be more than ${subject.mcqFullMarks}`;
    }
  }
  const mcqMarks = entry.mcqMarks;
  return {
    cqMarks: entry.cqMarks,
    mcqMarks,
    totalMarks: (cents(entry.cqMarks) + cents(mcqMarks ?? 0)) / 100,
    isAbsent: false,
    remarks,
  };
};

const valuesOf = (mark: MarkRow): MarkValues => ({
  cqMarks: mark.cqMarks,
  mcqMarks: mark.mcqMarks,
  totalMarks: mark.totalMarks,
  isAbsent: mark.isAbsent,
  remarks: mark.remarks,
});

const sameValues = (left: MarkValues, right: MarkValues): boolean =>
  left.isAbsent === right.isAbsent &&
  left.cqMarks === right.cqMarks &&
  left.mcqMarks === right.mcqMarks &&
  left.remarks === right.remarks;

const dhakaToday = (): Date =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}T00:00:00.000Z`,
  );

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const examNotFound = () => error(404, "MARKS_EXAM_NOT_FOUND", "The requested exam was not found");
const sheetNotFound = () =>
  error(404, "MARKS_SHEET_NOT_FOUND", "This section or subject is not part of the exam");

// ---------------------------------------------------------------- service

type MarksServiceOptions = Readonly<{
  repository?: MarksRepository;
  access?: AccessScope;
  audit?: AuditServiceOptions;
  today?: () => Date;
  now?: () => Date;
}>;

type Loaded = Readonly<{
  exam: MarksExam;
  subjects: readonly MarksSubject[];
  sections: readonly MarksSection[];
  roster: readonly RosterStudent[];
  permissions: ReadonlySet<string>;
  assignments: readonly Assignment[];
}>;

const createMarksService = (options: MarksServiceOptions = {}) => {
  const repository = options.repository ?? prismaMarksRepository;
  const access = options.access ?? prismaAccessScope;
  const today = options.today ?? dhakaToday;
  const now = options.now ?? (() => new Date());

  const load = async (actorId: string, branchId: string, examId: string): Promise<Loaded> => {
    const exam = await repository.findExam(examId);
    if (!exam || exam.branchId !== branchId) throw examNotFound();
    const [subjects, sections, roster, permissions, assignments] = await Promise.all([
      repository.findSubjects(exam),
      repository.findSections(exam),
      repository.findRoster(exam),
      access.permissionsAt(actorId, branchId),
      repository.findAssignments(actorId, exam),
    ]);
    return { exam, subjects, sections, roster, permissions, assignments };
  };

  const rightsFor = (
    actorId: string,
    loaded: Loaded,
    section: MarksSection,
    subject: MarksSubject,
  ) => {
    const manager = loaded.permissions.has("marks.update");
    const teaches = loaded.assignments.some(
      (entry) => entry.sectionId === section.id && entry.subjectId === subject.subjectId,
    );
    return {
      canEnter: manager || (loaded.permissions.has("marks.create") && teaches),
      canLock:
        manager ||
        (loaded.permissions.has("marks.approve") && section.classTeacherUserId === actorId),
      canUnlock: loaded.permissions.has("marks.revoke"),
    };
  };

  const summaryOf = (
    actorId: string,
    loaded: Loaded,
    section: MarksSection,
    subject: MarksSubject,
    marks: readonly MarkRow[],
  ): SheetSummary & { students_: readonly RosterStudent[]; marks_: readonly MarkRow[] } => {
    const students = sheetStudents(loaded.roster, section.id, subject);
    const ids = new Set(students.map((student) => student.studentId));
    const sheetMarks = marks.filter(
      (mark) => mark.subjectId === subject.subjectId && ids.has(mark.studentId),
    );
    return {
      section: { id: section.id, name: section.name, classTeacherName: section.classTeacherName },
      subject: {
        id: subject.subjectId,
        name: subject.name,
        code: subject.code,
        role: subject.role,
      },
      examDate: dateKey(subject.examDate),
      students: students.length,
      entered: sheetMarks.filter(isEntered).length,
      absent: sheetMarks.filter((mark) => mark.isAbsent).length,
      status: sheetStatusOf(sheetMarks),
      ...rightsFor(actorId, loaded, section, subject),
      students_: students,
      marks_: sheetMarks,
    };
  };

  const strip = ({
    students_: _students,
    marks_: _marks,
    ...summary
  }: ReturnType<typeof summaryOf>): SheetSummary => summary;

  const examOf = (exam: MarksExam) => ({
    id: exam.id,
    name: exam.name,
    status: exam.status,
    className: exam.className,
  });

  const overview = async (
    actorId: string,
    branchId: string,
    examId: string,
  ): Promise<SheetOverview> => {
    const [loaded, marks] = await Promise.all([
      load(actorId, branchId, examId),
      repository.findMarks(examId),
    ]);
    const sheets = loaded.sections.flatMap((section) =>
      loaded.subjects.map((subject) => strip(summaryOf(actorId, loaded, section, subject, marks))),
    );
    return { exam: examOf(loaded.exam), sheets };
  };

  // Loads one sheet with everything the actions need.
  const loadSheet = async (actorId: string, branchId: string, key: SheetKey) => {
    // The marks are read alongside the exam (one round trip fewer); they are
    // only used after the exam's branch, section and subject are checked.
    const [loaded, marks] = await Promise.all([
      load(actorId, branchId, key.examId),
      repository.findMarks(key.examId, key.subjectId),
    ]);
    const section = loaded.sections.find((entry) => entry.id === key.sectionId);
    const subject = loaded.subjects.find((entry) => entry.subjectId === key.subjectId);
    if (!section || !subject) throw sheetNotFound();
    const summary = summaryOf(actorId, loaded, section, subject, marks);
    return { loaded, section, subject, summary };
  };

  const present = (sheet: Awaited<ReturnType<typeof loadSheet>>): MarkSheet => {
    const { loaded, subject, summary } = sheet;
    const byStudent = new Map(summary.marks_.map((mark) => [mark.studentId, mark]));
    const rows: SheetStudent[] = summary.students_.map((student) => {
      const mark = byStudent.get(student.studentId);
      return {
        studentId: student.studentId,
        name: student.name,
        studentNumber: student.studentNumber,
        rollNumber: student.rollNumber,
        cqMarks: mark?.cqMarks ?? null,
        mcqMarks: mark?.mcqMarks ?? null,
        totalMarks: mark?.totalMarks ?? null,
        isAbsent: mark?.isAbsent ?? false,
        remarks: mark?.remarks ?? null,
        entered: isEntered(mark),
      };
    });
    const locked = summary.marks_.find((mark) => mark.lockedAt !== null);
    return {
      ...strip(summary),
      exam: examOf(loaded.exam),
      cqFullMarks: subject.cqFullMarks,
      mcqFullMarks: subject.mcqFullMarks,
      fullMarks: subject.fullMarks,
      passMarks: subject.passMarks,
      closedReason: closedReasonOf(loaded.exam, subject, today()),
      enteredByName: summary.marks_.find((mark) => mark.enteredByName)?.enteredByName ?? null,
      verifiedByName: locked?.verifiedByName ?? null,
      lockedAt: locked?.lockedAt?.toISOString() ?? null,
      rows,
    };
  };

  const getSheet = async (actorId: string, branchId: string, key: SheetKey): Promise<MarkSheet> =>
    present(await loadSheet(actorId, branchId, key));

  const audit = (
    action: string,
    sheet: Awaited<ReturnType<typeof loadSheet>>,
    context: AuditContext,
    extra: Record<string, unknown>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "marks",
        branchId: sheet.loaded.exam.branchId,
        entityType: "Exam",
        entityId: sheet.loaded.exam.id,
        afterData: {
          exam: sheet.loaded.exam.name,
          class: sheet.loaded.exam.className,
          section: sheet.section.name,
          subject: sheet.subject.name,
          ...extra,
        },
      },
      options.audit,
    );

  const assertCanEnter = (sheet: Awaited<ReturnType<typeof loadSheet>>) => {
    if (!sheet.summary.canEnter) {
      throw error(
        403,
        "MARKS_NOT_YOUR_SUBJECT",
        "Only the subject teacher of this section can enter its marks",
      );
    }
    const closed = closedReasonOf(sheet.loaded.exam, sheet.subject, today());
    if (closed) throw error(422, "MARKS_ENTRY_CLOSED", closed);
  };

  const assertCanLock = (sheet: Awaited<ReturnType<typeof loadSheet>>) => {
    if (!sheet.summary.canLock) {
      throw error(
        403,
        "MARKS_NOT_CLASS_TEACHER",
        "Only the class teacher of this section can verify and lock its marks",
      );
    }
  };

  const assertStatus = (
    sheet: Awaited<ReturnType<typeof loadSheet>>,
    allowed: readonly SheetStatus[],
    code: string,
    message: string,
  ) => {
    if (!allowed.includes(sheet.summary.status)) throw error(409, code, message);
  };

  const missingCount = (sheet: Awaited<ReturnType<typeof loadSheet>>) =>
    sheet.summary.students - sheet.summary.entered;

  // Saves the given rows. A row with no marks and not absent clears the entry.
  const saveSheet = async (
    actorId: string,
    branchId: string,
    key: SheetKey,
    entries: readonly MarkEntryInput[],
    context: AuditContext,
  ): Promise<MarkSheet> => {
    const sheet = await loadSheet(actorId, branchId, key);
    assertCanEnter(sheet);
    assertStatus(
      sheet,
      ["NOT_STARTED", "DRAFT"],
      "MARKS_SHEET_NOT_EDITABLE",
      "This sheet is submitted or locked, so its marks cannot change",
    );

    const inSheet = new Set(sheet.summary.students_.map((student) => student.studentId));
    const existing = new Map(sheet.summary.marks_.map((mark) => [mark.studentId, mark]));
    const problems: { studentId: string; message: string }[] = [];
    const writes: MarkWrite[] = [];
    const history: HistoryEntry[] = [];

    for (const entry of entries) {
      if (!inSheet.has(entry.studentId)) {
        problems.push({ studentId: entry.studentId, message: "The student is not in this sheet" });
        continue;
      }
      const before = existing.get(entry.studentId);
      const remarks =
        entry.remarks === undefined ? (before?.remarks ?? null) : entry.remarks?.trim() || null;
      const values = valuesFor(entry, sheet.subject, remarks);
      if (typeof values === "string") {
        problems.push({ studentId: entry.studentId, message: values });
        continue;
      }
      if (before) {
        if (sameValues(valuesOf(before), values)) continue;
        writes.push({ id: before.id, studentId: entry.studentId, isNew: false, values });
        history.push({
          markId: before.id,
          action: isEntered(before) ? "UPDATED" : "ENTERED",
          beforeData: valuesOf(before),
          afterData: values,
          reason: null,
        });
      } else {
        if (!isEntered(values) && values.remarks === null) continue;
        const id = randomUUID();
        writes.push({ id, studentId: entry.studentId, isNew: true, values });
        history.push({
          markId: id,
          action: "ENTERED",
          beforeData: null,
          afterData: values,
          reason: null,
        });
      }
    }

    if (problems.length > 0) {
      throw error(422, "MARKS_INVALID", "Some marks could not be saved", problems);
    }
    if (writes.length > 0) {
      await repository.saveMarks(sheet.loaded.exam, key.subjectId, writes, history, actorId);
      await audit("MARKS_SAVED", sheet, context, {
        entered: history.filter((entry) => entry.action === "ENTERED").length,
        updated: history.filter((entry) => entry.action === "UPDATED").length,
      });
    }
    return getSheet(actorId, branchId, key);
  };

  const changeSheet = async (
    sheet: Awaited<ReturnType<typeof loadSheet>>,
    action: HistoryEntry["action"],
    status: "DRAFT" | "SUBMITTED" | "LOCKED",
    actorId: string,
    reason: string | null,
    onlyLocked = false,
  ) => {
    const marks = sheet.summary.marks_.filter((mark) => !onlyLocked || mark.status === "LOCKED");
    const at = now();
    await repository.changeStatus(
      sheet.loaded.exam,
      marks.map((mark) => mark.id),
      status === "LOCKED"
        ? { status, verifiedById: actorId, verifiedAt: at, lockedAt: at }
        : { status, verifiedById: null, verifiedAt: null, lockedAt: null },
      marks.map((mark) => ({ markId: mark.id, action, beforeData: null, afterData: null, reason })),
      actorId,
    );
  };

  const submitSheet = async (
    actorId: string,
    branchId: string,
    key: SheetKey,
    context: AuditContext,
  ): Promise<MarkSheet> => {
    const sheet = await loadSheet(actorId, branchId, key);
    assertCanEnter(sheet);
    assertStatus(
      sheet,
      ["DRAFT"],
      "MARKS_SHEET_NOT_DRAFT",
      "Only a sheet with saved marks that is not submitted yet can be submitted",
    );
    const missing = missingCount(sheet);
    if (missing > 0) {
      throw error(
        422,
        "MARKS_SHEET_INCOMPLETE",
        `Enter marks or mark absent for every student first (${missing} left)`,
      );
    }
    await changeSheet(sheet, "SUBMITTED", "SUBMITTED", actorId, null);
    await audit("MARKS_SUBMITTED", sheet, context, { students: sheet.summary.students });
    return getSheet(actorId, branchId, key);
  };

  const lockSheet = async (
    actorId: string,
    branchId: string,
    key: SheetKey,
    context: AuditContext,
  ): Promise<MarkSheet> => {
    const sheet = await loadSheet(actorId, branchId, key);
    assertCanLock(sheet);
    assertStatus(
      sheet,
      ["SUBMITTED"],
      "MARKS_SHEET_NOT_SUBMITTED",
      "The subject teacher must submit the sheet before it is locked",
    );
    const missing = missingCount(sheet);
    if (missing > 0) {
      throw error(
        422,
        "MARKS_SHEET_INCOMPLETE",
        `${missing} student(s) have no marks; return the sheet to the subject teacher`,
      );
    }
    await changeSheet(sheet, "LOCKED", "LOCKED", actorId, null);
    await audit("MARKS_LOCKED", sheet, context, { students: sheet.summary.students });
    return getSheet(actorId, branchId, key);
  };

  const returnSheet = async (
    actorId: string,
    branchId: string,
    key: SheetKey,
    reason: string,
    context: AuditContext,
  ): Promise<MarkSheet> => {
    const sheet = await loadSheet(actorId, branchId, key);
    assertCanLock(sheet);
    assertStatus(
      sheet,
      ["SUBMITTED"],
      "MARKS_SHEET_NOT_SUBMITTED",
      "Only a submitted sheet can be returned",
    );
    await changeSheet(sheet, "RETURNED", "DRAFT", actorId, reason);
    await audit("MARKS_RETURNED", sheet, context, { reason });
    return getSheet(actorId, branchId, key);
  };

  const unlockSheet = async (
    actorId: string,
    branchId: string,
    key: SheetKey,
    reason: string,
    context: AuditContext,
  ): Promise<MarkSheet> => {
    const sheet = await loadSheet(actorId, branchId, key);
    if (!sheet.summary.canUnlock) {
      throw error(403, "MARKS_UNLOCK_FORBIDDEN", "Only an administrator can unlock marks");
    }
    if (!sheet.summary.marks_.some((mark) => mark.status === "LOCKED")) {
      throw error(409, "MARKS_SHEET_NOT_LOCKED", "This sheet is not locked");
    }
    if (sheet.loaded.exam.status === "PUBLISHED") {
      throw error(422, "MARKS_ENTRY_CLOSED", "The results of this exam are published.");
    }
    await changeSheet(sheet, "UNLOCKED", "DRAFT", actorId, reason, true);
    await audit("MARKS_UNLOCKED", sheet, context, { reason });
    return getSheet(actorId, branchId, key);
  };

  return { getSheet, lockSheet, overview, returnSheet, saveSheet, submitSheet, unlockSheet };
};

const marksService = createMarksService();

export type { MarksServiceOptions };
export {
  closedReasonOf,
  createMarksService,
  marksService,
  prismaMarksRepository,
  sheetStatusOf,
  sheetStudents,
  valuesFor,
};
