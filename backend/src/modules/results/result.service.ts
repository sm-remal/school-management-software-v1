import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { yearRosterStatus } from "../../utility/enrollmentRoster";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type { GradeBand } from "../exams/exam.interface";
import {
  gradeFor,
  prismaGradingScaleRepository,
  scaleForDate,
} from "../exams/grading-scale.service";
import type { MarkRow, MarksSection, MarksSubject } from "../marks/marks.interface";
import { prismaMarksRepository } from "../marks/marks.service";
import type {
  AuditContext,
  ComputedResult,
  ResultExam,
  ResultRepository,
  ResultRow,
  ResultSheet,
  ResultStudent,
  SavedResult,
  SubjectResult,
  Tabulation,
  TabulationRow,
} from "./result.interface";
import type { SmsHooks } from "../sms/sms.interface";
import { noSmsHooks, smsHooks } from "../sms/sms.notify";

// Single-exam results (Phase 7.6). Client rules (2026-11-23):
// - Bangladesh board grading and the board 4th-subject rule.
// - A subject is failed below its pass marks (and gets the fail grade).
// - Failing any subject other than the 4th subject fails the whole result.
// - Class-wise merit: GPA, then total marks, then roll. Failed students get
//   no position.
// Results are calculated only when every mark sheet of the exam is locked.
// See docs/RESULTS.md.

const transactionOptions = { maxWait: 15_000, timeout: 120_000 } as const;
// Board rule: grade points above this in the 4th subject are added to the GPA.
const FOURTH_SUBJECT_BASE = 2;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike | null): number | null =>
  value === null ? null : Number(value.toString());

const prismaResultRepository: ResultRepository = {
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
        startDate: true,
        publishedAt: true,
        class: { select: { name: true } },
      },
    });
    return row ? { ...row, className: row.class.name } : null;
  },
  findSubjects: (exam) => prismaMarksRepository.findSubjects(exam),
  findSections: (exam) => prismaMarksRepository.findSections(exam),
  async findStudents(exam) {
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
        subjects: { select: { role: true, classSubject: { select: { subjectId: true } } } },
      },
    });
    return rows.map((row) => ({
      studentId: row.studentId,
      sectionId: row.sectionId,
      name: row.student.fullName,
      studentNumber: row.student.studentNumber,
      rollNumber: row.rollNumber,
      choices: new Map(
        row.subjects.map((choice) => [
          choice.classSubject.subjectId,
          choice.role === "FOURTH" ? ("FOURTH" as const) : ("OPTIONAL" as const),
        ]),
      ),
    }));
  },
  findMarks: (examId) => prismaMarksRepository.findMarks(examId),
  async findScales() {
    return prismaGradingScaleRepository.findMany();
  },
  async findResults(examId) {
    const rows = await prisma.studentResult.findMany({
      where: { examId },
      select: {
        studentId: true,
        totalMarks: true,
        averageMarks: true,
        gpa: true,
        grade: true,
        outcome: true,
        classRank: true,
        sectionRank: true,
        status: true,
        gradingScale: { select: { name: true } },
      },
    });
    return rows.map((row) => ({
      studentId: row.studentId,
      totalMarks: toNumber(row.totalMarks),
      averageMarks: toNumber(row.averageMarks),
      gpa: toNumber(row.gpa),
      grade: row.grade,
      outcome: row.outcome,
      classRank: row.classRank,
      sectionRank: row.sectionRank,
      status: row.status,
      scaleName: row.gradingScale?.name ?? null,
    }));
  },
  async saveResults(exam, scaleId, results, publishAt) {
    const grades = results.flatMap((result) =>
      result.subjects
        .filter((subject) => subject.markId !== null)
        .map((subject) => ({
          id: subject.markId as string,
          grade: subject.grade,
          gradePoint: subject.gradePoint,
        })),
    );
    await prisma.$transaction(async (tx) => {
      await tx.studentResult.deleteMany({ where: { examId: exam.id } });
      await tx.studentResult.createMany({
        data: results.map((result) => ({
          branchId: exam.branchId,
          examId: exam.id,
          studentId: result.studentId,
          gradingScaleId: scaleId,
          totalMarks: result.totalMarks,
          averageMarks: result.averageMarks,
          gpa: result.gpa,
          grade: result.grade,
          outcome: result.outcome,
          classRank: result.classRank,
          sectionRank: result.sectionRank,
          status: publishAt ? "PUBLISHED" : "DRAFT",
          publishedAt: publishAt,
        })),
      });
      // One statement for every mark's grade (row-by-row updates are slow on
      // a remote database).
      if (grades.length > 0) {
        const values = Prisma.join(
          grades.map(
            (entry) =>
              Prisma.sql`(${entry.id}::uuid, ${entry.grade}::text, ${entry.gradePoint}::numeric)`,
          ),
        );
        await tx.$executeRaw`
          UPDATE "StudentMark" AS m
          SET "grade" = v.grade, "gradePoint" = v.grade_point
          FROM (VALUES ${values}) AS v(id, grade, grade_point)
          WHERE m."id" = v.id`;
      }
      if (publishAt) {
        await tx.exam.update({
          where: { id: exam.id },
          data: { status: "PUBLISHED", publishedAt: publishAt },
        });
      }
    }, transactionOptions);
  },
  async unpublish(exam) {
    await prisma.$transaction(async (tx) => {
      await tx.exam.update({
        where: { id: exam.id },
        data: { status: "SCHEDULED", publishedAt: null },
      });
      await tx.studentResult.updateMany({
        where: { examId: exam.id },
        data: { status: "DRAFT", publishedAt: null },
      });
    }, transactionOptions);
  },
  async findGradedMarks(examId) {
    const rows = await prisma.studentMark.findMany({
      where: { examId },
      select: {
        studentId: true,
        subjectId: true,
        cqMarks: true,
        mcqMarks: true,
        totalMarks: true,
        isAbsent: true,
        grade: true,
        gradePoint: true,
      },
    });
    return rows.map((row) => ({
      studentId: row.studentId,
      subjectId: row.subjectId,
      cqMarks: toNumber(row.cqMarks),
      mcqMarks: toNumber(row.mcqMarks),
      totalMarks: toNumber(row.totalMarks),
      isAbsent: row.isAbsent,
      grade: row.grade,
      gradePoint: toNumber(row.gradePoint),
    }));
  },
  async annualPublished(academicYearId, classId) {
    const row = await prisma.annualResult.findFirst({
      where: { academicYearId, classId, status: "PUBLISHED" },
      select: { id: true },
    });
    return row !== null;
  },
  async findHeader(branchId) {
    const branch = await prisma.branch.findUniqueOrThrow({
      where: { id: branchId },
      select: { name: true, address: true, organization: { select: { name: true } } },
    });
    return {
      organizationName: branch.organization.name,
      branchName: branch.name,
      branchAddress: branch.address,
    };
  },
};

// ------------------------------------------------------------ pure helpers

const cents = (value: number): number => Math.round(value * 100);
const round2 = (value: number): number => Math.round(value * 100 + Number.EPSILON) / 100;

// Roll numbers compare as numbers when both are numbers.
const compareRoll = (left: string | null, right: string | null): number => {
  const a = left ?? "";
  const b = right ?? "";
  const numeric = /^\d+$/;
  if (numeric.test(a) && numeric.test(b) && Number(a) !== Number(b)) return Number(a) - Number(b);
  return a.localeCompare(b);
};

// The subjects a student sits and how: compulsory ones for everyone, plus the
// optional or 4th subjects they chose.
const subjectsOf = (
  student: ResultStudent,
  subjects: readonly MarksSubject[],
): readonly (MarksSubject & { isFourth: boolean })[] =>
  subjects.flatMap((subject) => {
    if (subject.role === "COMPULSORY") return [{ ...subject, isFourth: false }];
    const choice = student.choices.get(subject.subjectId);
    return choice ? [{ ...subject, isFourth: choice === "FOURTH" }] : [];
  });

const failBand = (bands: readonly GradeBand[]): GradeBand =>
  [...bands].sort((left, right) => left.minPercent - right.minPercent)[0] as GradeBand;

// The overall letter for a GPA: the band with the highest grade point not
// above it (board: 5.00 A+, 4.00 A, 3.50 A-, ...).
const letterFor = (bands: readonly GradeBand[], gpa: number): string =>
  (
    [...bands]
      .sort((left, right) => right.gradePoint - left.gradePoint)
      .find((band) => cents(band.gradePoint) <= cents(gpa)) ?? failBand(bands)
  ).grade;

const subjectResult = (
  subject: MarksSubject & { isFourth: boolean },
  mark: MarkRow | undefined,
  bands: readonly GradeBand[],
): SubjectResult => {
  const base = {
    subjectId: subject.subjectId,
    markId: mark?.id ?? null,
    isFourth: subject.isFourth,
  };
  if (!mark || (!mark.isAbsent && mark.totalMarks === null)) {
    return {
      ...base,
      totalMarks: null,
      isAbsent: false,
      grade: null,
      gradePoint: null,
      failed: true,
    };
  }
  const fail = failBand(bands);
  if (mark.isAbsent) {
    return {
      ...base,
      totalMarks: null,
      isAbsent: true,
      grade: fail.grade,
      gradePoint: fail.gradePoint,
      failed: true,
    };
  }
  const total = mark.totalMarks as number;
  const band = gradeFor(bands, (total / subject.fullMarks) * 100);
  const failed = cents(total) < cents(subject.passMarks) || cents(band.gradePoint) === 0;
  const shown = failed ? fail : band;
  return {
    ...base,
    totalMarks: total,
    isAbsent: false,
    grade: shown.grade,
    gradePoint: shown.gradePoint,
    failed,
  };
};

// Board GPA: the average grade point of the main subjects, plus whatever the
// 4th subject earns above 2.00 (spread over the main subjects), capped at the
// top grade point. Failing a main subject fails the result.
const resultFor = (
  student: ResultStudent,
  subjects: readonly MarksSubject[],
  marks: ReadonlyMap<string, MarkRow>,
  bands: readonly GradeBand[],
): Omit<ComputedResult, "classRank" | "sectionRank"> | null => {
  const taken = subjectsOf(student, subjects);
  if (taken.length === 0) return null;
  const results = taken.map((subject) =>
    subjectResult(subject, marks.get(`${student.studentId}:${subject.subjectId}`), bands),
  );
  const totalMarks = round2(results.reduce((sum, entry) => sum + (entry.totalMarks ?? 0), 0));
  const averageMarks = round2(totalMarks / results.length);
  const base = {
    studentId: student.studentId,
    sectionId: student.sectionId,
    rollNumber: student.rollNumber,
    name: student.name,
    subjects: results,
    totalMarks,
    averageMarks,
  };
  if (results.some((entry) => entry.grade === null)) {
    return { ...base, gpa: null, grade: null, outcome: "INCOMPLETE" };
  }
  const fail = failBand(bands);
  if (results.every((entry) => entry.isAbsent)) {
    return { ...base, gpa: 0, grade: fail.grade, outcome: "ABSENT" };
  }
  // With only a 4th subject (unusual), it counts as a main subject.
  const fourth = results.length > 1 ? results.find((entry) => entry.isFourth) : undefined;
  const main = results.filter((entry) => entry !== fourth);
  if (main.some((entry) => entry.failed)) {
    return { ...base, gpa: 0, grade: fail.grade, outcome: "FAILED" };
  }
  const top = Math.max(...bands.map((band) => band.gradePoint));
  const bonus = fourth ? Math.max(0, (fourth.gradePoint ?? 0) - FOURTH_SUBJECT_BASE) : 0;
  const points = main.reduce((sum, entry) => sum + (entry.gradePoint ?? 0), 0) + bonus;
  const gpa = Math.min(top, round2(points / main.length));
  return { ...base, gpa, grade: letterFor(bands, gpa), outcome: "PASSED" };
};

// Merit: passed students only, by GPA, then total marks, then roll.
const byMerit = (
  left: Omit<ComputedResult, "classRank" | "sectionRank">,
  right: Omit<ComputedResult, "classRank" | "sectionRank">,
): number =>
  cents(right.gpa ?? 0) - cents(left.gpa ?? 0) ||
  cents(right.totalMarks) - cents(left.totalMarks) ||
  compareRoll(left.rollNumber, right.rollNumber) ||
  left.name.localeCompare(right.name);

const computeResults = (
  students: readonly ResultStudent[],
  subjects: readonly MarksSubject[],
  marks: readonly MarkRow[],
  bands: readonly GradeBand[],
): readonly ComputedResult[] => {
  const byKey = new Map(marks.map((mark) => [`${mark.studentId}:${mark.subjectId}`, mark]));
  const results = students.flatMap((student) => {
    const result = resultFor(student, subjects, byKey, bands);
    return result ? [result] : [];
  });
  const passed = results.filter((result) => result.outcome === "PASSED").sort(byMerit);
  const classRank = new Map(passed.map((result, index) => [result.studentId, index + 1]));
  const sectionRank = new Map<string, number>();
  const perSection = new Map<string, number>();
  for (const result of passed) {
    const key = result.sectionId ?? "";
    const next = (perSection.get(key) ?? 0) + 1;
    perSection.set(key, next);
    sectionRank.set(result.studentId, next);
  }
  return results.map((result) => ({
    ...result,
    classRank: classRank.get(result.studentId) ?? null,
    sectionRank: sectionRank.get(result.studentId) ?? null,
  }));
};

// What stops calculation: every mark of every sheet must be entered and locked.
const readinessProblems = (
  students: readonly ResultStudent[],
  sections: readonly MarksSection[],
  subjects: readonly MarksSubject[],
  marks: readonly MarkRow[],
): string[] => {
  if (subjects.length === 0) return ["The exam has no subjects."];
  const byKey = new Map(marks.map((mark) => [`${mark.studentId}:${mark.subjectId}`, mark]));
  const sectionName = new Map(sections.map((section) => [section.id, section.name]));
  const counts = new Map<string, { label: string; missing: number; unlocked: number }>();
  for (const student of students) {
    for (const subject of subjectsOf(student, subjects)) {
      const mark = byKey.get(`${student.studentId}:${subject.subjectId}`);
      const entered = mark !== undefined && (mark.isAbsent || mark.cqMarks !== null);
      const locked = mark?.status === "LOCKED";
      if (entered && locked) continue;
      const key = `${student.sectionId}:${subject.subjectId}`;
      const entry = counts.get(key) ?? {
        label: `Section ${sectionName.get(student.sectionId ?? "") ?? "—"} — ${subject.name}`,
        missing: 0,
        unlocked: 0,
      };
      if (!entered) entry.missing += 1;
      else entry.unlocked += 1;
      counts.set(key, entry);
    }
  }
  return [...counts.values()]
    .map((entry) =>
      [
        entry.label,
        [
          entry.missing ? `${entry.missing} without marks` : "",
          entry.unlocked ? `${entry.unlocked} not locked` : "",
        ]
          .filter(Boolean)
          .join(", "),
      ].join(": "),
    )
    .sort();
};

const sameAsSaved = (
  computed: readonly ComputedResult[],
  saved: readonly SavedResult[],
): boolean => {
  if (computed.length !== saved.length || saved.length === 0) return false;
  const byStudent = new Map(saved.map((entry) => [entry.studentId, entry]));
  return computed.every((result) => {
    const entry = byStudent.get(result.studentId);
    return (
      entry !== undefined &&
      entry.outcome === result.outcome &&
      cents(entry.gpa ?? -1) === cents(result.gpa ?? -1) &&
      cents(entry.totalMarks ?? -1) === cents(result.totalMarks) &&
      entry.classRank === result.classRank &&
      entry.sectionRank === result.sectionRank
    );
  });
};

const dhakaToday = (): Date =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}T00:00:00.000Z`,
  );

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const examNotFound = () => error(404, "RESULT_EXAM_NOT_FOUND", "The requested exam was not found");

// ---------------------------------------------------------------- service

type ResultServiceOptions = Readonly<{
  repository?: ResultRepository;
  sms?: SmsHooks;
  audit?: AuditServiceOptions;
  today?: () => Date;
  now?: () => Date;
}>;

const createResultService = (options: ResultServiceOptions = {}) => {
  const repository = options.repository ?? prismaResultRepository;
  // Automatic SMS (docs/SMS.md); none when a test repository is injected.
  const sms = options.sms ?? (options.repository ? noSmsHooks : smsHooks);
  const today = options.today ?? dhakaToday;
  const now = options.now ?? (() => new Date());

  const load = async (branchId: string, examId: string) => {
    const exam = await repository.findExam(examId);
    if (!exam || exam.branchId !== branchId) throw examNotFound();
    const [subjects, sections, students, marks, scales, saved] = await Promise.all([
      repository.findSubjects(exam),
      repository.findSections(exam),
      repository.findStudents(exam),
      repository.findMarks(examId),
      repository.findScales(),
      repository.findResults(examId),
    ]);
    const scale = scaleForDate(scales, exam.startDate ?? today());
    const problems = readinessProblems(students, sections, subjects, marks);
    const computed =
      scale && problems.length === 0
        ? computeResults(students, subjects, marks, scale.bands)
        : null;
    return { exam, subjects, sections, students, marks, scale, saved, problems, computed };
  };

  const getResults = async (branchId: string, examId: string): Promise<ResultSheet> =>
    buildSheet(await load(branchId, examId));

  // The result sheet from already-loaded data (calculate and publish reuse
  // what they loaded instead of reading everything again).
  const buildSheet = (data: Awaited<ReturnType<typeof load>>): ResultSheet => {
    const { exam, subjects, sections, students, marks, saved } = data;
    const savedBy = new Map(saved.map((entry) => [entry.studentId, entry]));
    const markBy = new Map(marks.map((mark) => [`${mark.studentId}:${mark.subjectId}`, mark]));
    const sectionName = new Map(sections.map((section) => [section.id, section.name]));
    const gradeBy = new Map<string, SubjectResult>(
      (data.computed ?? []).flatMap((result) =>
        result.subjects.map((subject): [string, SubjectResult] => [
          `${result.studentId}:${subject.subjectId}`,
          subject,
        ]),
      ),
    );

    const rows: ResultRow[] = students
      .filter((student) => subjectsOf(student, subjects).length > 0)
      .map((student) => {
        const result = savedBy.get(student.studentId);
        const cells = Object.fromEntries(
          subjectsOf(student, subjects).map((subject) => {
            const key = `${student.studentId}:${subject.subjectId}`;
            const mark = markBy.get(key);
            const graded = gradeBy.get(key);
            return [
              subject.subjectId,
              {
                totalMarks: mark?.totalMarks ?? null,
                grade: result ? (graded?.grade ?? null) : null,
                gradePoint: result ? (graded?.gradePoint ?? null) : null,
                isAbsent: mark?.isAbsent ?? false,
                isFourth: subject.isFourth,
              },
            ];
          }),
        );
        return {
          studentId: student.studentId,
          name: student.name,
          studentNumber: student.studentNumber,
          rollNumber: student.rollNumber,
          section: sectionName.get(student.sectionId ?? "") ?? null,
          subjects: cells,
          totalMarks: result?.totalMarks ?? null,
          gpa: result?.gpa ?? null,
          grade: result?.grade ?? null,
          outcome: result?.outcome ?? null,
          classRank: result?.classRank ?? null,
          sectionRank: result?.sectionRank ?? null,
        };
      })
      .sort(
        (left, right) =>
          (left.classRank ?? Number.MAX_SAFE_INTEGER) -
            (right.classRank ?? Number.MAX_SAFE_INTEGER) ||
          (left.section ?? "").localeCompare(right.section ?? "") ||
          compareRoll(left.rollNumber, right.rollNumber),
      );

    return {
      exam: {
        id: exam.id,
        name: exam.name,
        className: exam.className,
        status: exam.status,
        publishedAt: exam.publishedAt?.toISOString() ?? null,
      },
      scaleName: saved[0]?.scaleName ?? data.scale?.name ?? null,
      calculated: data.computed !== null && sameAsSaved(data.computed, saved),
      problems: data.scale
        ? data.problems
        : ["No grading scale is in effect on the exam's start date.", ...data.problems],
      subjects: subjects.map((subject) => ({
        id: subject.subjectId,
        name: subject.name,
        code: subject.code,
      })),
      rows,
      summary: {
        students: rows.length,
        passed: saved.filter((entry) => entry.outcome === "PASSED").length,
        failed: saved.filter((entry) => entry.outcome === "FAILED").length,
        absent: saved.filter((entry) => entry.outcome === "ABSENT").length,
      },
    };
  };

  const ready = async (branchId: string, examId: string) => {
    const data = await load(branchId, examId);
    if (data.exam.status === "PUBLISHED") {
      throw error(409, "RESULT_PUBLISHED", "The results are published. Unpublish them first");
    }
    if (data.exam.status === "DRAFT" || data.exam.status === "CANCELLED") {
      throw error(
        422,
        "RESULT_EXAM_NOT_READY",
        "Results can be calculated only for a scheduled exam",
      );
    }
    if (!data.scale) {
      throw error(422, "RESULT_NO_SCALE", "No grading scale is in effect on the exam's start date");
    }
    if (!data.computed) {
      throw error(
        422,
        "RESULT_MARKS_NOT_READY",
        "Every mark sheet must be complete and locked first",
        data.problems,
      );
    }
    return { ...data, scale: data.scale, computed: data.computed };
  };

  const counts = (computed: readonly ComputedResult[]) => ({
    students: computed.length,
    passed: computed.filter((entry) => entry.outcome === "PASSED").length,
    failed: computed.filter((entry) => entry.outcome === "FAILED").length,
    absent: computed.filter((entry) => entry.outcome === "ABSENT").length,
  });

  const audit = (
    action: string,
    exam: ResultExam,
    context: AuditContext,
    afterData: Record<string, unknown>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "results",
        branchId: exam.branchId,
        entityType: "Exam",
        entityId: exam.id,
        afterData: { exam: exam.name, class: exam.className, ...afterData },
      },
      options.audit,
    );

  const calculate = async (
    branchId: string,
    examId: string,
    context: AuditContext,
  ): Promise<ResultSheet> => {
    const data = await ready(branchId, examId);
    await repository.saveResults(data.exam, data.scale.id, data.computed, null);
    await audit("RESULTS_CALCULATED", data.exam, context, {
      scale: data.scale.name,
      ...counts(data.computed),
    });
    return buildSheet({ ...data, saved: asSaved(data.computed, data.scale.name, "DRAFT") });
  };

  // What saveResults stored, without reading it back.
  const asSaved = (
    computed: readonly ComputedResult[],
    scaleName: string,
    status: SavedResult["status"],
  ): SavedResult[] =>
    computed.map((result) => ({
      studentId: result.studentId,
      totalMarks: result.totalMarks,
      averageMarks: result.averageMarks,
      gpa: result.gpa,
      grade: result.grade,
      outcome: result.outcome,
      classRank: result.classRank,
      sectionRank: result.sectionRank,
      status,
      scaleName,
    }));

  // Publishing recalculates first, so the published results always match the
  // locked marks.
  const publish = async (
    branchId: string,
    examId: string,
    context: AuditContext,
  ): Promise<ResultSheet> => {
    const data = await ready(branchId, examId);
    const publishedAt = now();
    await repository.saveResults(data.exam, data.scale.id, data.computed, publishedAt);
    await audit("RESULTS_PUBLISHED", data.exam, context, {
      scale: data.scale.name,
      ...counts(data.computed),
    });
    sms.examResult(examId, context.actorId);
    return buildSheet({
      ...data,
      exam: { ...data.exam, status: "PUBLISHED", publishedAt },
      saved: asSaved(data.computed, data.scale.name, "PUBLISHED"),
    });
  };

  const unpublish = async (
    branchId: string,
    examId: string,
    reason: string,
    context: AuditContext,
  ): Promise<ResultSheet> => {
    const exam = await repository.findExam(examId);
    if (!exam || exam.branchId !== branchId) throw examNotFound();
    if (exam.status !== "PUBLISHED") {
      throw error(409, "RESULT_NOT_PUBLISHED", "The results of this exam are not published");
    }
    if (await repository.annualPublished(exam.academicYearId, exam.classId)) {
      throw error(
        409,
        "RESULT_ANNUAL_PUBLISHED",
        "The annual result of this class is published. Unpublish the annual result first.",
      );
    }
    await repository.unpublish(exam);
    await audit("RESULTS_UNPUBLISHED", exam, context, { reason });
    return getResults(branchId, examId);
  };

  // Tabulation sheet data (step 6): every mark with its saved grade and every
  // saved result. Summaries, merit lists and CSV are built from this.
  const getTabulation = async (branchId: string, examId: string): Promise<Tabulation> => {
    const data = await load(branchId, examId);
    const { exam, subjects, sections, students, saved } = data;
    if (saved.length === 0) {
      throw error(409, "RESULT_NOT_CALCULATED", "Calculate the results of this exam first");
    }
    const [marks, header] = await Promise.all([
      repository.findGradedMarks(examId),
      repository.findHeader(branchId),
    ]);
    const markBy = new Map(marks.map((mark) => [`${mark.studentId}:${mark.subjectId}`, mark]));
    const studentBy = new Map(students.map((student) => [student.studentId, student]));
    const sectionName = new Map(sections.map((section) => [section.id, section.name]));
    const scale = data.scale;

    const rows: TabulationRow[] = saved
      .flatMap((result) => {
        const student = studentBy.get(result.studentId);
        if (!student) return [];
        const cells = Object.fromEntries(
          subjectsOf(student, subjects).map((subject) => {
            const mark = markBy.get(`${student.studentId}:${subject.subjectId}`);
            return [
              subject.subjectId,
              {
                cqMarks: mark?.cqMarks ?? null,
                mcqMarks: mark?.mcqMarks ?? null,
                totalMarks: mark?.totalMarks ?? null,
                grade: mark?.grade ?? null,
                gradePoint: mark?.gradePoint ?? null,
                isAbsent: mark?.isAbsent ?? false,
                isFourth: subject.isFourth,
              },
            ];
          }),
        );
        return [
          {
            studentId: student.studentId,
            name: student.name,
            studentNumber: student.studentNumber,
            rollNumber: student.rollNumber,
            sectionId: student.sectionId,
            section: sectionName.get(student.sectionId ?? "") ?? null,
            subjects: cells,
            totalMarks: result.totalMarks,
            gpa: result.gpa,
            grade: result.grade,
            outcome: result.outcome,
            classRank: result.classRank,
            sectionRank: result.sectionRank,
          },
        ];
      })
      .sort(
        (left, right) =>
          (left.section ?? "").localeCompare(right.section ?? "") ||
          compareRoll(left.rollNumber, right.rollNumber) ||
          left.name.localeCompare(right.name),
      );

    return {
      header,
      exam: {
        id: exam.id,
        name: exam.name,
        className: exam.className,
        status: exam.status,
        publishedAt: exam.publishedAt?.toISOString() ?? null,
      },
      scaleName: saved[0]?.scaleName ?? scale?.name ?? null,
      calculated: data.computed !== null && sameAsSaved(data.computed, saved),
      grades: scale
        ? [...scale.bands]
            .sort((left, right) => right.minPercent - left.minPercent)
            .map((band) => band.grade)
        : [],
      subjects: subjects.map((subject) => ({
        id: subject.subjectId,
        name: subject.name,
        code: subject.code,
        cqFullMarks: subject.cqFullMarks,
        mcqFullMarks: subject.mcqFullMarks,
        fullMarks: subject.fullMarks,
        passMarks: subject.passMarks,
      })),
      sections: sections.map((section) => ({ id: section.id, name: section.name })),
      rows,
    };
  };

  return { calculate, getResults, getTabulation, publish, unpublish };
};

const resultService = createResultService();

export type { ResultServiceOptions };
export {
  compareRoll,
  computeResults,
  createResultService,
  failBand,
  letterFor,
  prismaResultRepository,
  readinessProblems,
  resultService,
  round2,
  subjectResult,
  subjectsOf,
};
