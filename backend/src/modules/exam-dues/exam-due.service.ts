import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { yearRosterStatus } from "../../utility/enrollmentRoster";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { nextSequenceValue } from "../../utility/numberSequence";
import type { AnnualSheet } from "../annual-results/annual-result.interface";
import type { DueBillRow } from "../fee-reports/fee-report.interface";
import { billMonth, dhakaDay } from "../fee-reports/fee-report.service";
import type { Tabulation } from "../results/result.interface";
import type {
  AdmitCardSheet,
  AdmitCardStudent,
  AuditContext,
  DuesState,
  ExamDueRepository,
  ExamInfo,
  IssuedCards,
  WaiverKind,
  WaiverRow,
  WaiverTarget,
} from "./exam-due.interface";

// Fees and exams (Phase 8 step 7). Client decisions (2026-11-25) 17-18 and the
// defaults agreed on 2026-11-29 (docs/FEES.md):
// - The exam month is the month of the exam's start date, or of its first
//   routine date. Dues are money on live bills of that month or earlier (the
//   billing month, or the due month of a one-time bill), in the exam's branch.
//   Any amount counts; there is no minimum.
// - Dues are worked out each time. Paying releases the student at once; a
//   reversed payment holds them back again.
// - Admit cards: printed only for students with no dues or a waiver. The
//   first print gives each card a number (MUGDA-AC-26-000001); a reprint keeps
//   it. The exam must be scheduled or under way, with a dated routine.
// - Results: a single exam's result is withheld (shown with a mark on staff
//   sheets); an annual report card is not printed. The annual month is the
//   latest month among the class's published exams of the year.
// - A waiver (results.approve or fees.approve: the head of institution or the
//   branch admin, for the branch) needs a reason and
//   money actually due. It can be withdrawn with a reason; it stays on record.

const ADMIT_CARD_STATUSES = new Set(["SCHEDULED", "ONGOING"]);

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());
const cents = (value: number): number => Math.round(value * 100);
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);

const error = (status: number, code: string, message: string) =>
  new AppError(status, message, { code });

// ------------------------------------------------------------ prisma access

const waiverSelect = {
  id: true,
  branchId: true,
  studentId: true,
  kind: true,
  examId: true,
  academicYearId: true,
  reason: true,
  waivedAt: true,
  withdrawnAt: true,
  waivedBy: { select: { name: true } },
} as const;

const toWaiver = (
  row: Prisma.ExamDueWaiverGetPayload<{ select: typeof waiverSelect }>,
): WaiverRow => ({
  id: row.id,
  branchId: row.branchId,
  studentId: row.studentId,
  kind: row.kind,
  examId: row.examId,
  academicYearId: row.academicYearId,
  reason: row.reason,
  waivedByName: row.waivedBy?.name ?? null,
  waivedAt: row.waivedAt,
  withdrawnAt: row.withdrawnAt,
});

const targetWhere = (target: WaiverTarget) =>
  "examId" in target ? { examId: target.examId } : { academicYearId: target.academicYearId };

const prismaExamDueRepository: ExamDueRepository = {
  async findExam(examId) {
    const row = await prisma.exam.findUnique({
      where: { id: examId },
      select: {
        id: true,
        branchId: true,
        name: true,
        status: true,
        academicYearId: true,
        academicYear: { select: { name: true } },
        classId: true,
        class: { select: { name: true } },
        semester: { select: { name: true } },
        startDate: true,
        endDate: true,
        subjects: {
          select: {
            examDate: true,
            startTime: true,
            endTime: true,
            room: true,
            subject: { select: { name: true, code: true } },
          },
        },
      },
    });
    if (!row) return null;
    return {
      id: row.id,
      branchId: row.branchId,
      name: row.name,
      status: row.status,
      academicYearId: row.academicYearId,
      academicYearName: row.academicYear.name,
      classId: row.classId,
      className: row.class.name,
      semesterName: row.semester?.name ?? null,
      startDate: row.startDate,
      endDate: row.endDate,
      routine: row.subjects.map((entry) => ({
        subjectName: entry.subject.name,
        subjectCode: entry.subject.code,
        examDate: entry.examDate,
        startTime: entry.startTime,
        endTime: entry.endTime,
        room: entry.room,
      })),
    };
  },
  async findExamStudents(exam) {
    const rows = await prisma.enrollment.findMany({
      where: {
        academicYearId: exam.academicYearId,
        classId: exam.classId,
        status: yearRosterStatus,
      },
      select: {
        rollNumber: true,
        section: { select: { id: true, name: true } },
        student: { select: { id: true, fullName: true, studentNumber: true, photoFileId: true } },
      },
    });
    return rows.map((row) => ({
      studentId: row.student.id,
      name: row.student.fullName,
      studentNumber: row.student.studentNumber,
      rollNumber: row.rollNumber,
      sectionId: row.section?.id ?? null,
      sectionName: row.section?.name ?? null,
      hasPhoto: row.student.photoFileId !== null,
    }));
  },
  async findDueBills(branchId, studentIds) {
    if (studentIds.length === 0) return [];
    const rows = await prisma.feeInvoice.findMany({
      where: {
        branchId,
        studentId: { in: [...studentIds] },
        status: { in: ["ISSUED", "PARTIALLY_PAID"] },
        balance: { gt: 0 },
      },
      select: {
        id: true,
        studentId: true,
        kind: true,
        billingMonth: true,
        dueDate: true,
        issueDate: true,
        balance: true,
      },
    });
    return rows.map((row): DueBillRow => ({ ...row, balance: toNumber(row.balance) }));
  },
  async findWaivers(kind, target, studentIds) {
    if (studentIds.length === 0) return [];
    const rows = await prisma.examDueWaiver.findMany({
      where: {
        kind,
        ...targetWhere(target),
        studentId: { in: [...studentIds] },
        withdrawnAt: null,
      },
      select: waiverSelect,
    });
    return rows.map(toWaiver);
  },
  async findWaiver(waiverId) {
    const row = await prisma.examDueWaiver.findUnique({
      where: { id: waiverId },
      select: waiverSelect,
    });
    return row ? toWaiver(row) : null;
  },
  async createWaiver(input, actorId) {
    const row = await prisma.examDueWaiver.create({
      data: { ...input, waivedById: actorId },
      select: { id: true },
    });
    return row.id;
  },
  async withdrawWaiver(waiverId, reason, actorId) {
    await prisma.examDueWaiver.update({
      where: { id: waiverId, withdrawnAt: null },
      data: { withdrawnAt: new Date(), withdrawnById: actorId, withdrawReason: reason },
    });
  },
  async findCards(examId) {
    return prisma.admitCard.findMany({
      where: { examId },
      select: { studentId: true, cardNumber: true },
    });
  },
  async issueCards(branchId, branchCode, examId, studentIds, year) {
    await prisma.$transaction(
      async (tx) => {
        // One print at a time per exam, so two counters never number the same card.
        await tx.$queryRaw`SELECT "id" FROM "Exam" WHERE "id"::text = ${examId} FOR UPDATE`;
        const existing = new Set(
          (
            await tx.admitCard.findMany({
              where: { examId, studentId: { in: [...studentIds] } },
              select: { studentId: true },
            })
          ).map((row) => row.studentId),
        );
        const now = new Date();
        for (const studentId of studentIds) {
          if (existing.has(studentId)) continue;
          const serial = await nextSequenceValue(tx, "ADMIT_CARD", branchId, String(year));
          await tx.admitCard.create({
            data: {
              branchId,
              examId,
              studentId,
              cardNumber: `${branchCode}-AC-${String(year % 100).padStart(2, "0")}-${String(serial).padStart(6, "0")}`,
              generatedAt: now,
            },
          });
        }
      },
      { maxWait: 15_000, timeout: 60_000 },
    );
  },
  async findHeader(branchId) {
    const row = await prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        name: true,
        code: true,
        address: true,
        phone: true,
        organization: { select: { name: true } },
      },
    });
    return row
      ? {
          organizationName: row.organization.name,
          branchName: row.name,
          branchCode: row.code,
          branchAddress: row.address,
          branchPhone: row.phone,
        }
      : null;
  },
  async findExamFirstDays(examIds) {
    if (examIds.length === 0) return [];
    const rows = await prisma.exam.findMany({
      where: { id: { in: [...examIds] } },
      select: { id: true, startDate: true, subjects: { select: { examDate: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      firstDay: firstDayOf(
        row.startDate,
        row.subjects.map((entry) => entry.examDate),
      ),
    }));
  },
  async findEnrollment(studentId, academicYearId) {
    const row = await prisma.enrollment.findFirst({
      where: { studentId, academicYearId },
      orderBy: { startDate: "desc" },
      select: { branchId: true, classId: true },
    });
    return row;
  },
  async findPublishedExamIds(academicYearId, classId) {
    const rows = await prisma.exam.findMany({
      where: { academicYearId, classId, status: "PUBLISHED" },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  },
  async findYear(academicYearId) {
    return prisma.academicYear.findUnique({
      where: { id: academicYearId },
      select: { id: true, branchId: true, name: true },
    });
  },
};

// ------------------------------------------------------------ pure helpers

// The exam's first day: its start date, or its earliest routine date.
const firstDayOf = (
  startDate: Date | null,
  routineDates: readonly (Date | null)[],
): Date | null => {
  if (startDate) return startDate;
  const dates = routineDates.filter((value): value is Date => value !== null);
  return dates.length > 0 ? new Date(Math.min(...dates.map((value) => value.getTime()))) : null;
};

const monthOf = (day: Date | null): string | null => (day ? isoDate(day).slice(0, 7) : null);

const examMonth = (exam: ExamInfo): string | null =>
  monthOf(
    firstDayOf(
      exam.startDate,
      exam.routine.map((entry) => entry.examDate),
    ),
  );

// Money due per student on bills of the month or earlier (all bills when the
// month is not known).
const duesUpTo = (bills: readonly DueBillRow[], month: string | null): Map<string, number> => {
  const due = new Map<string, number>();
  for (const bill of bills) {
    if (month && billMonth(bill) > month) continue;
    due.set(bill.studentId, (due.get(bill.studentId) ?? 0) + cents(bill.balance));
  }
  return new Map([...due].map(([studentId, value]) => [studentId, value / 100]));
};

const stateOf = (due: number, month: string | null, waiver: WaiverRow | undefined): DuesState => ({
  due,
  upToMonth: month,
  waiver: waiver
    ? {
        id: waiver.id,
        reason: waiver.reason,
        byName: waiver.waivedByName,
        at: waiver.waivedAt.toISOString(),
      }
    : null,
  withheld: cents(due) > 0 && !waiver,
});

const kindWords: Readonly<Record<WaiverKind, string>> = {
  ADMIT_CARD: "admit card",
  EXAM_RESULT: "exam result",
  ANNUAL_RESULT: "annual result",
};

const compareRoll = (left: string | null, right: string | null): number =>
  (left ?? "￿").localeCompare(right ?? "￿", "en", { numeric: true });

// ---------------------------------------------------------------- service

type ExamDueServiceOptions = Readonly<{
  repository?: ExamDueRepository;
  audit?: AuditServiceOptions;
  thisYear?: () => number;
}>;

type WaiveInput = Readonly<{
  kind: WaiverKind;
  examId?: string | undefined;
  academicYearId?: string | undefined;
  studentId: string;
  reason: string;
}>;

const isUniqueConflict = (value: unknown): boolean =>
  value instanceof Prisma.PrismaClientKnownRequestError && value.code === "P2002";

const createExamDueService = (options: ExamDueServiceOptions = {}) => {
  const repository = options.repository ?? prismaExamDueRepository;
  const thisYear = options.thisYear ?? (() => Number(dhakaDay(new Date()).slice(0, 4)));

  const audit = (
    action: string,
    branchId: string,
    entityType: string,
    entityId: string,
    context: AuditContext,
    after: Record<string, unknown>,
  ) =>
    recordAuditEvent(
      { ...context, action, module: "exams", branchId, entityType, entityId, afterData: after },
      options.audit,
    );

  // The dues state of each student for a kind and target, counted up to a month.
  const statesFor = async (
    branchId: string,
    kind: WaiverKind,
    target: WaiverTarget,
    month: string | null,
    studentIds: readonly string[],
  ): Promise<Map<string, DuesState>> => {
    const [bills, waivers] = await Promise.all([
      repository.findDueBills(branchId, studentIds),
      repository.findWaivers(kind, target, studentIds),
    ]);
    const due = duesUpTo(bills, month);
    const waiverBy = new Map(waivers.map((waiver) => [waiver.studentId, waiver]));
    return new Map(
      studentIds.map((studentId) => [
        studentId,
        stateOf(due.get(studentId) ?? 0, month, waiverBy.get(studentId)),
      ]),
    );
  };

  const examInBranch = async (branchId: string, examId: string) => {
    const exam = await repository.findExam(examId);
    if (!exam || exam.branchId !== branchId) {
      throw error(404, "EXAM_DUES_EXAM_NOT_FOUND", "The exam was not found in this branch");
    }
    return exam;
  };

  // The latest month among the exams that make up an annual result.
  const annualMonth = async (examIds: readonly string[]): Promise<string | null> => {
    const months = (await repository.findExamFirstDays(examIds))
      .map((row) => monthOf(row.firstDay))
      .filter((value): value is string => value !== null)
      .sort();
    return months.at(-1) ?? null;
  };

  // ------------------------------------------------------- admit cards

  const admitCards = async (
    branchId: string,
    examId: string,
    sectionId: string | undefined,
  ): Promise<AdmitCardSheet> => {
    const exam = await examInBranch(branchId, examId);
    const header = await repository.findHeader(branchId);
    if (!header) throw error(404, "EXAM_DUES_EXAM_NOT_FOUND", "The branch was not found");
    const students = (await repository.findExamStudents(exam))
      .filter((student) => !sectionId || student.sectionId === sectionId)
      .sort(
        (left, right) =>
          (left.sectionName ?? "").localeCompare(right.sectionName ?? "") ||
          compareRoll(left.rollNumber, right.rollNumber) ||
          left.name.localeCompare(right.name),
      );
    const month = examMonth(exam);
    const ids = students.map((student) => student.studentId);
    const [states, cards] = await Promise.all([
      statesFor(branchId, "ADMIT_CARD", { examId }, month, ids),
      repository.findCards(examId),
    ]);
    const cardBy = new Map(cards.map((card) => [card.studentId, card.cardNumber]));
    const rows: AdmitCardStudent[] = students.map((student) => ({
      ...student,
      dues: states.get(student.studentId) ?? stateOf(0, month, undefined),
      cardNumber: cardBy.get(student.studentId) ?? null,
    }));
    return {
      header,
      exam: {
        id: exam.id,
        name: exam.name,
        status: exam.status,
        className: exam.className,
        academicYearName: exam.academicYearName,
        semesterName: exam.semesterName,
        month,
      },
      routine: [...exam.routine]
        .sort(
          (left, right) =>
            (left.examDate?.getTime() ?? Number.MAX_SAFE_INTEGER) -
              (right.examDate?.getTime() ?? Number.MAX_SAFE_INTEGER) ||
            (left.startTime ?? "").localeCompare(right.startTime ?? "") ||
            left.subjectName.localeCompare(right.subjectName),
        )
        .map((entry) => ({
          subjectName: entry.subjectName,
          subjectCode: entry.subjectCode,
          date: entry.examDate ? isoDate(entry.examDate) : null,
          startTime: entry.startTime,
          endTime: entry.endTime,
          room: entry.room,
        })),
      students: rows,
      counts: {
        students: rows.length,
        clear: rows.filter((row) => cents(row.dues.due) === 0).length,
        waived: rows.filter((row) => cents(row.dues.due) > 0 && row.dues.waiver).length,
        withheld: rows.filter((row) => row.dues.withheld).length,
        issued: rows.filter((row) => row.cardNumber).length,
      },
    };
  };

  // Prints admit cards: numbers the cards of the chosen students who may
  // have one, and says who was left out for dues.
  const issueAdmitCards = async (
    branchId: string,
    examId: string,
    choice: Readonly<{
      sectionId?: string | undefined;
      studentIds?: readonly string[] | undefined;
    }>,
    context: AuditContext,
  ): Promise<IssuedCards> => {
    const exam = await examInBranch(branchId, examId);
    if (!ADMIT_CARD_STATUSES.has(exam.status)) {
      throw error(409, "EXAM_DUES_NOT_SCHEDULED", "Admit cards are printed for a scheduled exam");
    }
    if (!exam.routine.some((entry) => entry.examDate !== null)) {
      throw error(409, "EXAM_DUES_NO_ROUTINE", "Give the exam routine its dates first");
    }
    const sheet = await admitCards(branchId, examId, choice.sectionId);
    const wanted = choice.studentIds ? new Set(choice.studentIds) : null;
    const chosen = sheet.students.filter((student) => !wanted || wanted.has(student.studentId));
    if (chosen.length === 0) {
      throw error(422, "EXAM_DUES_NO_STUDENTS", "No student of this exam was chosen");
    }
    const allowed = chosen.filter((student) => !student.dues.withheld);
    const skipped = chosen.filter((student) => student.dues.withheld);
    if (allowed.length > 0) {
      await repository.issueCards(
        branchId,
        sheet.header.branchCode,
        examId,
        allowed.map((student) => student.studentId),
        thisYear(),
      );
    }
    const after = await admitCards(branchId, examId, choice.sectionId);
    const printedIds = new Set(allowed.map((student) => student.studentId));
    const printed = after.students.filter((student) => printedIds.has(student.studentId));
    await audit("ADMIT_CARDS_ISSUED", branchId, "Exam", examId, context, {
      exam: exam.name,
      className: exam.className,
      upToMonth: sheet.exam.month,
      cards: printed.map((student) => ({
        studentNumber: student.studentNumber,
        cardNumber: student.cardNumber,
        waived: student.dues.waiver !== null,
      })),
      leftOut: skipped.map((student) => ({
        studentNumber: student.studentNumber,
        due: student.dues.due,
      })),
    });
    return { ...after, printed, skipped };
  };

  // ------------------------------------------------------------ waivers

  // The month and target of a waiver, after checking it belongs to the branch.
  const waiverScope = async (
    branchId: string,
    input: WaiveInput,
  ): Promise<{ target: WaiverTarget; month: string | null; label: string }> => {
    if (input.kind === "ANNUAL_RESULT") {
      if (!input.academicYearId) {
        throw error(422, "EXAM_DUES_INVALID", "Choose the academic year");
      }
      const year = await repository.findYear(input.academicYearId);
      if (!year || year.branchId !== branchId) {
        throw error(
          404,
          "EXAM_DUES_YEAR_NOT_FOUND",
          "The academic year was not found in this branch",
        );
      }
      const enrollment = await repository.findEnrollment(input.studentId, year.id);
      if (!enrollment || enrollment.branchId !== branchId) {
        throw error(
          404,
          "EXAM_DUES_STUDENT_NOT_FOUND",
          "The student was not in this branch that year",
        );
      }
      const month = await annualMonth(
        await repository.findPublishedExamIds(year.id, enrollment.classId),
      );
      return { target: { academicYearId: year.id }, month, label: year.name };
    }
    if (!input.examId) throw error(422, "EXAM_DUES_INVALID", "Choose the exam");
    const exam = await examInBranch(branchId, input.examId);
    const enrollment = await repository.findEnrollment(input.studentId, exam.academicYearId);
    if (!enrollment || enrollment.branchId !== branchId || enrollment.classId !== exam.classId) {
      throw error(404, "EXAM_DUES_STUDENT_NOT_FOUND", "The student is not in this exam's class");
    }
    return { target: { examId: exam.id }, month: examMonth(exam), label: exam.name };
  };

  const waive = async (branchId: string, input: WaiveInput, context: AuditContext) => {
    const scope = await waiverScope(branchId, input);
    const state = (
      await statesFor(branchId, input.kind, scope.target, scope.month, [input.studentId])
    ).get(input.studentId) as DuesState;
    if (state.waiver) {
      throw error(
        409,
        "EXAM_DUES_ALREADY_WAIVED",
        `This ${kindWords[input.kind]} is waived already`,
      );
    }
    if (cents(state.due) === 0) {
      throw error(409, "EXAM_DUES_NOTHING_TO_WAIVE", "The student has no dues to waive");
    }
    let waiverId: string;
    try {
      waiverId = await repository.createWaiver(
        {
          branchId,
          studentId: input.studentId,
          kind: input.kind,
          examId: "examId" in scope.target ? scope.target.examId : null,
          academicYearId: "academicYearId" in scope.target ? scope.target.academicYearId : null,
          reason: input.reason.trim(),
        },
        context.actorId,
      );
    } catch (caught) {
      if (isUniqueConflict(caught)) {
        throw error(
          409,
          "EXAM_DUES_ALREADY_WAIVED",
          `This ${kindWords[input.kind]} is waived already`,
        );
      }
      throw caught;
    }
    await audit("EXAM_DUES_WAIVED", branchId, "ExamDueWaiver", waiverId, context, {
      kind: input.kind,
      target: scope.label,
      studentId: input.studentId,
      due: state.due,
      upToMonth: scope.month,
      reason: input.reason.trim(),
    });
    return (await repository.findWaiver(waiverId)) as WaiverRow;
  };

  const withdraw = async (
    branchId: string,
    waiverId: string,
    reason: string,
    context: AuditContext,
  ) => {
    const waiver = await repository.findWaiver(waiverId);
    if (!waiver || waiver.branchId !== branchId) {
      throw error(404, "EXAM_DUES_WAIVER_NOT_FOUND", "The waiver was not found");
    }
    if (waiver.withdrawnAt) {
      throw error(409, "EXAM_DUES_WAIVER_WITHDRAWN", "The waiver is withdrawn already");
    }
    await repository.withdrawWaiver(waiverId, reason.trim(), context.actorId);
    await audit("EXAM_DUES_WAIVER_WITHDRAWN", branchId, "ExamDueWaiver", waiverId, context, {
      kind: waiver.kind,
      studentId: waiver.studentId,
      waiverReason: waiver.reason,
      reason: reason.trim(),
    });
    return (await repository.findWaiver(waiverId)) as WaiverRow;
  };

  // ------------------------------------------- results and report cards

  // Adds each row's dues state to a single exam's tabulation.
  const withTabulationDues = async <T extends Tabulation>(branchId: string, tabulation: T) => {
    const exam = await examInBranch(branchId, tabulation.exam.id);
    const states = await statesFor(
      branchId,
      "EXAM_RESULT",
      { examId: exam.id },
      examMonth(exam),
      tabulation.rows.map((row) => row.studentId),
    );
    return {
      ...tabulation,
      rows: tabulation.rows.map((row) => ({ ...row, dues: states.get(row.studentId) ?? null })),
    };
  };

  // Adds each row's dues state to an annual result sheet.
  const withAnnualDues = async <T extends AnnualSheet>(branchId: string, sheet: T) => {
    const month = await annualMonth(
      await repository.findPublishedExamIds(sheet.academicYear.id, sheet.class.id),
    );
    const states = await statesFor(
      branchId,
      "ANNUAL_RESULT",
      { academicYearId: sheet.academicYear.id },
      month,
      sheet.rows.map((row) => row.studentId),
    );
    return {
      ...sheet,
      rows: sheet.rows.map((row) => ({ ...row, dues: states.get(row.studentId) ?? null })),
    };
  };

  return { admitCards, issueAdmitCards, waive, withAnnualDues, withTabulationDues, withdraw };
};

const examDueService = createExamDueService();

export type { ExamDueServiceOptions, WaiveInput };
export {
  createExamDueService,
  duesUpTo,
  examDueService,
  examMonth,
  firstDayOf,
  prismaExamDueRepository,
};
