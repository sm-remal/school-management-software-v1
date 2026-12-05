import { randomUUID } from "node:crypto";
import { prisma } from "../../lib/prisma";
import { yearRosterStatus } from "../../utility/enrollmentRoster";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { percentageOf } from "../attendance/attendance-report.calculations";
import type { GradeBand } from "../exams/exam.interface";
import {
  gradeFor,
  prismaGradingScaleRepository,
  scaleForDate,
} from "../exams/grading-scale.service";
import type { MarksSubject } from "../marks/marks.interface";
import { prismaMarksRepository } from "../marks/marks.service";
import type { ResultStudent } from "../results/result.interface";
import {
  compareRoll,
  failBand,
  letterFor,
  prismaResultRepository,
  round2,
  subjectsOf,
} from "../results/result.service";
import type {
  AnnualKey,
  AnnualRepository,
  AnnualSemester,
  AnnualSheet,
  AnnualSheetRow,
  AnnualSubject,
  AttendanceCount,
  AuditContext,
  Component,
  ComputedAnnual,
  FinalExam,
  Outcome,
  PromotionDecisionRow,
  SavedAnnual,
  Term,
  TermInfo,
} from "./annual-result.interface";
import type { SmsHooks } from "../sms/sms.interface";
import { noSmsHooks, smsHooks } from "../sms/sms.notify";

// Annual results (Phase 7 step 7 part 3). Client rules (2026-11-25):
// - Weights: 1st semester final 25%, 2nd semester final 25%, final semester
//   final 50%. Tutorials and other exams do not count.
// - A subject passes with a weighted total of at least 33%. Failing any
//   subject other than the 4th subject fails the annual result.
// - GPA uses the board rule (4th subject points above 2 are added).
// - Merit: GPA, then total marks, then roll. Failed students get no position.
// - Attendance marks (1-5) from the attendance rate of the whole year are
//   shown, not added to the GPA or total. Conduct is shown only.
// Every Semester Final must be published before the annual result can be
// calculated. See docs/ANNUAL_RESULTS.md.

const TERM_WEIGHTS = [25, 25, 50] as const;
const ANNUAL_PASS_PERCENT = 33;
const FOURTH_SUBJECT_BASE = 2;
const SEMESTER_FINAL_CODE = "SEMESTER_FINAL";
const transactionOptions = { maxWait: 15_000, timeout: 120_000 } as const;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike | null): number | null =>
  value === null ? null : Number(value.toString());

const prismaAnnualRepository: AnnualRepository = {
  async findClass(key) {
    const [cls, year] = await Promise.all([
      prisma.class.findUnique({
        where: { id: key.classId },
        select: { id: true, name: true, branchId: true },
      }),
      prisma.academicYear.findUnique({
        where: { id: key.academicYearId },
        select: { id: true, name: true, branchId: true },
      }),
    ]);
    if (!cls || !year || cls.branchId !== year.branchId) return null;
    return {
      classId: cls.id,
      className: cls.name,
      academicYearId: year.id,
      academicYearName: year.name,
      branchId: cls.branchId,
    };
  },
  async findSemesters(academicYearId) {
    return prisma.semester.findMany({
      where: { academicYearId },
      select: { id: true, name: true, sequence: true },
      orderBy: { sequence: "asc" },
    });
  },
  async findFinalExams(key) {
    const rows = await prisma.exam.findMany({
      where: {
        academicYearId: key.academicYearId,
        classId: key.classId,
        semesterId: { not: null },
        status: { not: "CANCELLED" },
        examType: { code: SEMESTER_FINAL_CODE },
      },
      select: {
        id: true,
        branchId: true,
        academicYearId: true,
        classId: true,
        semesterId: true,
        name: true,
        status: true,
        startDate: true,
        publishedAt: true,
        class: { select: { name: true } },
      },
    });
    return rows.map(({ class: cls, semesterId, ...row }) => ({
      ...row,
      semesterId: semesterId as string,
      className: cls.name,
    }));
  },
  findSubjects: (exam) => prismaMarksRepository.findSubjects(exam),
  findMarks: (examId) => prismaMarksRepository.findMarks(examId),
  async findStudents(key) {
    const rows = await prisma.enrollment.findMany({
      where: { academicYearId: key.academicYearId, classId: key.classId, status: yearRosterStatus },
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
  async findSections(key) {
    const rows = await prisma.section.findMany({
      where: { academicYearId: key.academicYearId, classId: key.classId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    return rows;
  },
  findScales: () => prismaGradingScaleRepository.findMany(),
  async findAttendance(key, studentIds) {
    if (studentIds.length === 0) return [];
    const groups = await prisma.studentAttendance.groupBy({
      by: ["studentId", "status"],
      where: {
        studentId: { in: [...studentIds] },
        enrollment: { academicYearId: key.academicYearId, classId: key.classId },
      },
      _count: { _all: true },
    });
    const counts = new Map<string, { present: number; late: number; absent: number }>();
    for (const group of groups) {
      const entry = counts.get(group.studentId) ?? { present: 0, late: 0, absent: 0 };
      if (group.status === "PRESENT") entry.present += group._count._all;
      if (group.status === "LATE") entry.late += group._count._all;
      if (group.status === "ABSENT") entry.absent += group._count._all;
      counts.set(group.studentId, entry);
    }
    return [...counts.entries()].map(([studentId, entry]) => ({ studentId, ...entry }));
  },
  async findConduct(semesterIds, studentIds) {
    if (semesterIds.length === 0 || studentIds.length === 0) return [];
    return prisma.studentConduct.findMany({
      where: { semesterId: { in: [...semesterIds] }, studentId: { in: [...studentIds] } },
      select: { studentId: true, semesterId: true, grade: true },
    });
  },
  async findSaved(key) {
    const rows = await prisma.annualResult.findMany({
      where: { academicYearId: key.academicYearId, classId: key.classId },
      select: {
        studentId: true,
        sectionId: true,
        totalMarks: true,
        gpa: true,
        grade: true,
        outcome: true,
        classRank: true,
        sectionRank: true,
        attendancePercent: true,
        attendanceMarks: true,
        status: true,
        calculatedAt: true,
        publishedAt: true,
        gradingScale: { select: { name: true } },
        student: { select: { fullName: true, studentNumber: true } },
        subjects: {
          select: {
            subjectId: true,
            isFourth: true,
            components: true,
            weightedMarks: true,
            grade: true,
            gradePoint: true,
            failed: true,
          },
        },
      },
    });
    return rows.map((row) => ({
      studentId: row.studentId,
      sectionId: row.sectionId,
      rollNumber: null,
      name: row.student.fullName,
      studentNumber: row.student.studentNumber,
      subjects: row.subjects.map((subject) => ({
        subjectId: subject.subjectId,
        isFourth: subject.isFourth,
        components: subject.components as unknown as Component[],
        weightedMarks: toNumber(subject.weightedMarks) ?? 0,
        grade: subject.grade,
        gradePoint: toNumber(subject.gradePoint) ?? 0,
        failed: subject.failed,
      })),
      totalMarks: toNumber(row.totalMarks) ?? 0,
      gpa: toNumber(row.gpa) ?? 0,
      grade: row.grade,
      outcome: row.outcome,
      classRank: row.classRank,
      sectionRank: row.sectionRank,
      attendancePercent: toNumber(row.attendancePercent),
      attendanceMarks: row.attendanceMarks,
      status: row.status,
      calculatedAt: row.calculatedAt,
      publishedAt: row.publishedAt,
      scaleName: row.gradingScale?.name ?? null,
    }));
  },
  async saveResults(annualClass, scaleId, results, publishAt) {
    const rows = results.map((result) => ({ id: randomUUID(), result }));
    await prisma.$transaction(async (tx) => {
      // Subject rows go with their result (ON DELETE CASCADE).
      await tx.annualResult.deleteMany({
        where: { academicYearId: annualClass.academicYearId, classId: annualClass.classId },
      });
      if (rows.length === 0) return;
      await tx.annualResult.createMany({
        data: rows.map(({ id, result }) => ({
          id,
          branchId: annualClass.branchId,
          academicYearId: annualClass.academicYearId,
          classId: annualClass.classId,
          studentId: result.studentId,
          sectionId: result.sectionId,
          gradingScaleId: scaleId,
          totalMarks: result.totalMarks,
          gpa: result.gpa,
          grade: result.grade,
          outcome: result.outcome,
          classRank: result.classRank,
          sectionRank: result.sectionRank,
          attendancePercent: result.attendancePercent,
          attendanceMarks: result.attendanceMarks,
          status: publishAt ? "PUBLISHED" : "DRAFT",
          publishedAt: publishAt,
        })),
      });
      await tx.annualSubjectResult.createMany({
        data: rows.flatMap(({ id, result }) =>
          result.subjects.map((subject) => ({
            annualResultId: id,
            subjectId: subject.subjectId,
            isFourth: subject.isFourth,
            components: subject.components.map((component) => ({ ...component })),
            weightedMarks: subject.weightedMarks,
            grade: subject.grade,
            gradePoint: subject.gradePoint,
            failed: subject.failed,
          })),
        ),
      });
    }, transactionOptions);
  },
  findHeader: (branchId) => prismaResultRepository.findHeader(branchId),
  async findDecisions(key) {
    const rows = await prisma.promotionDecision.findMany({
      where: { academicYearId: key.academicYearId, classId: key.classId },
      select: {
        studentId: true,
        reason: true,
        decidedAt: true,
        decidedBy: { select: { name: true } },
      },
    });
    return rows.map((row) => ({
      studentId: row.studentId,
      reason: row.reason,
      decidedByName: row.decidedBy?.name ?? null,
      decidedAt: row.decidedAt,
    }));
  },
  async saveDecision(annualClass, studentId, reason, decidedById) {
    const data = { reason, decidedById, decidedAt: new Date() };
    await prisma.promotionDecision.upsert({
      where: {
        academicYearId_studentId: { academicYearId: annualClass.academicYearId, studentId },
      },
      create: {
        ...data,
        branchId: annualClass.branchId,
        academicYearId: annualClass.academicYearId,
        classId: annualClass.classId,
        studentId,
      },
      update: data,
    });
  },
  async removeDecision(key, studentId) {
    await prisma.promotionDecision.deleteMany({
      where: { academicYearId: key.academicYearId, classId: key.classId, studentId },
    });
  },
  async unpublish(key) {
    await prisma.annualResult.updateMany({
      where: { academicYearId: key.academicYearId, classId: key.classId },
      data: { status: "DRAFT", publishedAt: null },
    });
  },
};

// ------------------------------------------------------------ pure helpers

const cents = (value: number): number => Math.round(value * 100);

// Attendance marks out of 5 by the year's attendance rate (client table).
const attendanceMarksFor = (percent: number | null): number | null => {
  if (percent === null) return null;
  if (percent >= 90) return 5;
  if (percent >= 80) return 4;
  if (percent >= 70) return 3;
  if (percent >= 60) return 2;
  return 1;
};

// Matches the semesters (in order) with their Semester Final exams and lists
// what stops the calculation.
const planTerms = (
  semesters: readonly AnnualSemester[],
  exams: readonly FinalExam[],
): { terms: TermInfo[]; finals: FinalExam[]; problems: string[] } => {
  const problems: string[] = [];
  if (semesters.length !== TERM_WEIGHTS.length) {
    problems.push(
      `The annual result uses ${TERM_WEIGHTS.length} semesters (1st, 2nd and final). This year has ${semesters.length}: ${semesters.map((semester) => semester.name).join(", ") || "none"}.`,
    );
  }
  const finals: FinalExam[] = [];
  const terms = semesters.slice(0, TERM_WEIGHTS.length).map((semester, index) => {
    const found = exams.filter((exam) => exam.semesterId === semester.id);
    const exam = found.length === 1 ? (found[0] as FinalExam) : null;
    if (found.length === 0) {
      problems.push(`${semester.name}: this class has no Semester Final exam.`);
    } else if (found.length > 1) {
      problems.push(`${semester.name}: this class has more than one Semester Final exam.`);
    } else if (exam && exam.status !== "PUBLISHED") {
      problems.push(`${semester.name}: the results of "${exam.name}" are not published yet.`);
    }
    if (exam) finals.push(exam);
    return {
      semesterId: semester.id,
      semesterName: semester.name,
      weight: TERM_WEIGHTS[index] as number,
      exam: exam ? { id: exam.id, name: exam.name, status: exam.status } : null,
    };
  });
  return { terms, finals, problems };
};

// All subjects of the terms, final term first (its order), then any subject
// only examined earlier. The role comes from the latest term that has it.
const unionSubjects = (terms: readonly Term[]): readonly MarksSubject[] => {
  const seen = new Map<string, MarksSubject>();
  for (const term of [...terms].reverse()) {
    for (const subject of term.subjects) {
      if (!seen.has(subject.subjectId)) seen.set(subject.subjectId, subject);
    }
  }
  return [...seen.values()];
};

const annualSubject = (
  subject: MarksSubject & { isFourth: boolean },
  studentId: string,
  terms: readonly Term[],
  bands: readonly GradeBand[],
): AnnualSubject => {
  const components: Component[] = terms.flatMap((term) => {
    const examSubject = term.subjects.find((entry) => entry.subjectId === subject.subjectId);
    if (!examSubject) return [];
    const mark = term.marks.get(`${studentId}:${subject.subjectId}`);
    const percent =
      mark && !mark.isAbsent && mark.totalMarks !== null
        ? round2((mark.totalMarks / examSubject.fullMarks) * 100)
        : null;
    return [{ examId: term.examId, weight: term.weight, percent, absent: mark?.isAbsent ?? false }];
  });
  // An exam without the subject leaves it out; the other weights are scaled up.
  const weightSum = components.reduce((sum, entry) => sum + entry.weight, 0);
  const weighted =
    weightSum === 0
      ? 0
      : Math.min(
          100,
          round2(
            components.reduce((sum, entry) => sum + entry.weight * (entry.percent ?? 0), 0) /
              weightSum,
          ),
        );
  const band = gradeFor(bands, weighted);
  const failed = cents(weighted) < cents(ANNUAL_PASS_PERCENT) || cents(band.gradePoint) === 0;
  const shown = failed ? failBand(bands) : band;
  return {
    subjectId: subject.subjectId,
    isFourth: subject.isFourth,
    components,
    weightedMarks: weighted,
    grade: shown.grade,
    gradePoint: shown.gradePoint,
    failed,
  };
};

type Unranked = Omit<ComputedAnnual, "classRank" | "sectionRank">;

const annualFor = (
  student: ResultStudent,
  subjects: readonly MarksSubject[],
  terms: readonly Term[],
  bands: readonly GradeBand[],
  attendance: AttendanceCount | undefined,
): Unranked | null => {
  const taken = subjectsOf(student, subjects);
  if (taken.length === 0) return null;
  const results = taken.map((subject) => annualSubject(subject, student.studentId, terms, bands));
  const attendancePercent = attendance
    ? percentageOf(attendance.present, attendance.late, attendance.absent)
    : null;
  const base = {
    studentId: student.studentId,
    sectionId: student.sectionId,
    rollNumber: student.rollNumber,
    name: student.name,
    subjects: results,
    totalMarks: round2(results.reduce((sum, entry) => sum + entry.weightedMarks, 0)),
    attendancePercent,
    attendanceMarks: attendanceMarksFor(attendancePercent),
  };
  const fail = failBand(bands);
  if (results.every((entry) => entry.components.every((component) => component.percent === null))) {
    return { ...base, gpa: 0, grade: fail.grade, outcome: "ABSENT" };
  }
  // With only a 4th subject (unusual), it counts as a main subject.
  const fourth = results.length > 1 ? results.find((entry) => entry.isFourth) : undefined;
  const main = results.filter((entry) => entry !== fourth);
  if (main.some((entry) => entry.failed)) {
    return { ...base, gpa: 0, grade: fail.grade, outcome: "FAILED" };
  }
  const top = Math.max(...bands.map((band) => band.gradePoint));
  const bonus = fourth ? Math.max(0, fourth.gradePoint - FOURTH_SUBJECT_BASE) : 0;
  const points = main.reduce((sum, entry) => sum + entry.gradePoint, 0) + bonus;
  const gpa = Math.min(top, round2(points / main.length));
  return { ...base, gpa, grade: letterFor(bands, gpa), outcome: "PASSED" };
};

const byMerit = (left: Unranked, right: Unranked): number =>
  cents(right.gpa) - cents(left.gpa) ||
  cents(right.totalMarks) - cents(left.totalMarks) ||
  compareRoll(left.rollNumber, right.rollNumber) ||
  left.name.localeCompare(right.name);

const computeAnnual = (
  students: readonly ResultStudent[],
  terms: readonly Term[],
  bands: readonly GradeBand[],
  attendance: readonly AttendanceCount[],
): readonly ComputedAnnual[] => {
  const subjects = unionSubjects(terms);
  const attendanceOf = new Map(attendance.map((entry) => [entry.studentId, entry]));
  const results = students.flatMap((student) => {
    const result = annualFor(student, subjects, terms, bands, attendanceOf.get(student.studentId));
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

const sameAsSaved = (
  computed: readonly ComputedAnnual[],
  saved: readonly SavedAnnual[],
): boolean => {
  if (computed.length !== saved.length || saved.length === 0) return false;
  const byStudent = new Map(saved.map((entry) => [entry.studentId, entry]));
  return computed.every((result) => {
    const entry = byStudent.get(result.studentId);
    return (
      entry !== undefined &&
      entry.outcome === result.outcome &&
      cents(entry.gpa) === cents(result.gpa) &&
      cents(entry.totalMarks) === cents(result.totalMarks) &&
      entry.classRank === result.classRank &&
      entry.sectionRank === result.sectionRank &&
      entry.attendanceMarks === result.attendanceMarks
    );
  });
};

// Promotion (part 4, client rule 6): a pass promotes. A student who failed or
// was absent is not promoted, unless the head of institution allowed it with
// a reason. A decision left over for a student who now passes is not shown.
const promotionOf = (
  outcome: Outcome,
  decision: PromotionDecisionRow | null,
): AnnualSheetRow["promotion"] => {
  if (outcome === "PASSED") return { status: "PROMOTED", decision: null };
  if (!decision) return { status: "NOT_PROMOTED", decision: null };
  return {
    status: "PROMOTED_ON_APPROVAL",
    decision: {
      reason: decision.reason,
      decidedByName: decision.decidedByName,
      decidedAt: decision.decidedAt.toISOString(),
    },
  };
};

const dhakaToday = (): Date =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}T00:00:00.000Z`,
  );

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const classNotFound = () =>
  error(404, "ANNUAL_CLASS_NOT_FOUND", "The requested class or academic year was not found");

// ---------------------------------------------------------------- service

type AnnualServiceOptions = Readonly<{
  repository?: AnnualRepository;
  sms?: SmsHooks;
  audit?: AuditServiceOptions;
  today?: () => Date;
  now?: () => Date;
}>;

const createAnnualResultService = (options: AnnualServiceOptions = {}) => {
  const repository = options.repository ?? prismaAnnualRepository;
  // Automatic SMS (docs/SMS.md); none when a test repository is injected.
  const sms = options.sms ?? (options.repository ? noSmsHooks : smsHooks);
  const today = options.today ?? dhakaToday;
  const now = options.now ?? (() => new Date());

  const load = async (branchId: string, key: AnnualKey) => {
    const annualClass = await repository.findClass(key);
    if (!annualClass || annualClass.branchId !== branchId) throw classNotFound();
    const [semesters, exams, saved, header, decisions] = await Promise.all([
      repository.findSemesters(key.academicYearId),
      repository.findFinalExams(key),
      repository.findSaved(key),
      repository.findHeader(branchId),
      repository.findDecisions(key),
    ]);
    const plan = planTerms(semesters, exams);
    const reference = plan.finals.at(-1) ?? null;
    const [students, sections] = await Promise.all([
      repository.findStudents(key),
      repository.findSections(key),
    ]);
    const studentIds = [
      ...new Set([...students.map((s) => s.studentId), ...saved.map((s) => s.studentId)]),
    ];
    const [conduct, termData, scales, attendance] = await Promise.all([
      repository.findConduct(
        plan.terms.map((term) => term.semesterId),
        studentIds,
      ),
      Promise.all(
        plan.finals.map(async (exam) => {
          const [subjects, marks] = await Promise.all([
            repository.findSubjects(exam),
            repository.findMarks(exam.id),
          ]);
          return { exam, subjects, marks };
        }),
      ),
      repository.findScales(),
      repository.findAttendance(
        key,
        students.map((student) => student.studentId),
      ),
    ]);

    const problems = [...plan.problems];
    const scale = reference ? scaleForDate(scales, reference.startDate ?? today()) : null;
    if (reference && !scale) {
      problems.push("No grading scale covers the final semester exam's start date.");
    }
    if (problems.length === 0 && students.length === 0) {
      problems.push("The class has no active students this year.");
    }

    const terms: Term[] = termData.map((entry) => ({
      examId: entry.exam.id,
      weight: plan.terms.find((term) => term.exam?.id === entry.exam.id)?.weight ?? 0,
      subjects: entry.subjects,
      marks: new Map(entry.marks.map((mark) => [`${mark.studentId}:${mark.subjectId}`, mark])),
    }));
    const computed =
      problems.length === 0 && scale
        ? computeAnnual(students, terms, scale.bands, attendance)
        : null;
    return {
      annualClass,
      header,
      plan,
      students,
      sections,
      saved,
      decisions,
      conduct,
      terms,
      scale,
      problems,
      computed,
    };
  };

  type Loaded = Awaited<ReturnType<typeof load>>;

  const buildSheet = (data: Loaded): AnnualSheet => {
    const { annualClass, plan, students, sections, saved, conduct, terms } = data;
    const studentOf = new Map(students.map((student) => [student.studentId, student]));
    const sectionName = new Map(sections.map((section) => [section.id, section.name]));
    const termIndex = new Map(plan.terms.map((term, index) => [term.exam?.id ?? "", index]));
    const conductOf = new Map(
      conduct.map((row) => [`${row.studentId}:${row.semesterId}`, row.grade]),
    );
    const subjectInfo = new Map(
      unionSubjects(terms).map((subject) => [subject.subjectId, subject]),
    );
    const usedSubjects = new Set(saved.flatMap((row) => row.subjects.map((s) => s.subjectId)));
    const decisionOf = new Map(data.decisions.map((entry) => [entry.studentId, entry]));

    const rows: AnnualSheetRow[] = saved
      .map((row) => {
        const student = studentOf.get(row.studentId);
        return {
          studentId: row.studentId,
          name: row.name,
          studentNumber: row.studentNumber,
          rollNumber: student?.rollNumber ?? null,
          section: row.sectionId
            ? { id: row.sectionId, name: sectionName.get(row.sectionId) ?? "—" }
            : null,
          subjects: row.subjects.map((subject) => {
            const termsOut: ({ percent: number | null; absent: boolean } | null)[] = plan.terms.map(
              () => null,
            );
            for (const component of subject.components) {
              const index = termIndex.get(component.examId);
              if (index !== undefined) {
                termsOut[index] = { percent: component.percent, absent: component.absent };
              }
            }
            return {
              subjectId: subject.subjectId,
              isFourth: subject.isFourth,
              terms: termsOut,
              weightedMarks: subject.weightedMarks,
              grade: subject.grade,
              gradePoint: subject.gradePoint,
              failed: subject.failed,
            };
          }),
          totalMarks: row.totalMarks,
          gpa: row.gpa,
          grade: row.grade,
          outcome: row.outcome,
          classRank: row.classRank,
          sectionRank: row.sectionRank,
          attendancePercent: row.attendancePercent,
          attendanceMarks: row.attendanceMarks,
          conduct: plan.terms.map(
            (term) => conductOf.get(`${row.studentId}:${term.semesterId}`) ?? null,
          ),
          promotion: promotionOf(row.outcome, decisionOf.get(row.studentId) ?? null),
        };
      })
      .sort(
        (left, right) =>
          (left.section?.name ?? "").localeCompare(right.section?.name ?? "") ||
          compareRoll(left.rollNumber, right.rollNumber) ||
          left.name.localeCompare(right.name),
      );

    const first = saved[0];
    const published = saved.some((row) => row.status === "PUBLISHED");
    return {
      header: data.header,
      class: { id: annualClass.classId, name: annualClass.className },
      academicYear: { id: annualClass.academicYearId, name: annualClass.academicYearName },
      terms: plan.terms,
      problems: data.problems,
      status: saved.length === 0 ? "NOT_CALCULATED" : published ? "PUBLISHED" : "DRAFT",
      upToDate: data.computed && saved.length > 0 ? sameAsSaved(data.computed, saved) : null,
      calculatedAt: first?.calculatedAt.toISOString() ?? null,
      publishedAt: saved.find((row) => row.publishedAt)?.publishedAt?.toISOString() ?? null,
      scaleName: first?.scaleName ?? null,
      subjects: [...usedSubjects].map((id) => {
        const info = subjectInfo.get(id);
        return { id, name: info?.name ?? "—", code: info?.code ?? null };
      }),
      summary: {
        students: saved.length,
        passed: saved.filter((row) => row.outcome === "PASSED").length,
        failed: saved.filter((row) => row.outcome === "FAILED").length,
        absent: saved.filter((row) => row.outcome === "ABSENT").length,
        promoted: rows.filter((row) => row.promotion.status !== "NOT_PROMOTED").length,
        notPromoted: rows.filter((row) => row.promotion.status === "NOT_PROMOTED").length,
      },
      rows,
    };
  };

  const getSheet = async (branchId: string, key: AnnualKey): Promise<AnnualSheet> =>
    buildSheet(await load(branchId, key));

  const audit = (
    action: string,
    data: Loaded,
    context: AuditContext,
    extra: Record<string, unknown>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "results",
        branchId: data.annualClass.branchId,
        entityType: "Class",
        entityId: data.annualClass.classId,
        afterData: {
          academicYear: data.annualClass.academicYearName,
          class: data.annualClass.className,
          ...extra,
        },
      },
      options.audit,
    );

  const readyToSave = (data: Loaded) => {
    if (data.problems.length > 0 || !data.computed || !data.scale) {
      throw error(
        422,
        "ANNUAL_NOT_READY",
        "The annual result cannot be calculated yet",
        data.problems,
      );
    }
    if (data.saved.some((row) => row.status === "PUBLISHED")) {
      throw error(
        409,
        "ANNUAL_PUBLISHED",
        "The annual result is published. Unpublish it first to recalculate.",
      );
    }
    return { computed: data.computed, scale: data.scale };
  };

  const counts = (computed: readonly ComputedAnnual[]) => ({
    students: computed.length,
    passed: computed.filter((row) => row.outcome === "PASSED").length,
    failed: computed.filter((row) => row.outcome === "FAILED").length,
  });

  const calculate = async (
    branchId: string,
    key: AnnualKey,
    context: AuditContext,
  ): Promise<AnnualSheet> => {
    const data = await load(branchId, key);
    const { computed, scale } = readyToSave(data);
    await repository.saveResults(data.annualClass, scale.id, computed, null);
    await audit("ANNUAL_RESULTS_CALCULATED", data, context, counts(computed));
    return getSheet(branchId, key);
  };

  const publish = async (
    branchId: string,
    key: AnnualKey,
    context: AuditContext,
  ): Promise<AnnualSheet> => {
    const data = await load(branchId, key);
    const { computed, scale } = readyToSave(data);
    await repository.saveResults(data.annualClass, scale.id, computed, now());
    await audit("ANNUAL_RESULTS_PUBLISHED", data, context, counts(computed));
    sms.annualResult(branchId, key.academicYearId, key.classId, context.actorId);
    return getSheet(branchId, key);
  };

  const unpublish = async (
    branchId: string,
    key: AnnualKey,
    reason: string,
    context: AuditContext,
  ): Promise<AnnualSheet> => {
    const data = await load(branchId, key);
    if (!data.saved.some((row) => row.status === "PUBLISHED")) {
      throw error(409, "ANNUAL_NOT_PUBLISHED", "The annual result is not published");
    }
    await repository.unpublish(key);
    await audit("ANNUAL_RESULTS_UNPUBLISHED", data, context, { reason });
    return getSheet(branchId, key);
  };

  // Promotion decisions only need the class, the saved results and the
  // decisions, not the whole calculation.
  const loadPromotion = async (branchId: string, key: AnnualKey, studentId: string) => {
    const annualClass = await repository.findClass(key);
    if (!annualClass || annualClass.branchId !== branchId) throw classNotFound();
    const [saved, decisions] = await Promise.all([
      repository.findSaved(key),
      repository.findDecisions(key),
    ]);
    const row = saved.find((entry) => entry.studentId === studentId);
    if (!row) {
      throw error(
        404,
        "PROMOTION_STUDENT_NOT_FOUND",
        "The student has no annual result in this class and year",
      );
    }
    const decision = decisions.find((entry) => entry.studentId === studentId) ?? null;
    return { annualClass, row, decision };
  };

  const auditPromotion = (
    action: string,
    loaded: Awaited<ReturnType<typeof loadPromotion>>,
    context: AuditContext,
    reason: string,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "results",
        branchId: loaded.annualClass.branchId,
        entityType: "Student",
        entityId: loaded.row.studentId,
        ...(loaded.decision ? { beforeData: { reason: loaded.decision.reason } } : {}),
        afterData: {
          academicYear: loaded.annualClass.academicYearName,
          class: loaded.annualClass.className,
          studentNumber: loaded.row.studentNumber,
          outcome: loaded.row.outcome,
          reason,
        },
      },
      options.audit,
    );

  // The head of institution allows a student who did not pass to be promoted.
  // Giving a new reason replaces the earlier one.
  const approvePromotion = async (
    branchId: string,
    key: AnnualKey,
    studentId: string,
    reason: string,
    context: AuditContext,
  ): Promise<AnnualSheet> => {
    const loaded = await loadPromotion(branchId, key, studentId);
    if (loaded.row.status !== "PUBLISHED") {
      throw error(
        409,
        "PROMOTION_NOT_PUBLISHED",
        "Publish the annual result before deciding on promotion",
      );
    }
    if (loaded.row.outcome === "PASSED") {
      throw error(409, "PROMOTION_NOT_NEEDED", "The student passed and is promoted already");
    }
    await repository.saveDecision(loaded.annualClass, studentId, reason, context.actorId);
    await auditPromotion("PROMOTION_APPROVED", loaded, context, reason);
    return getSheet(branchId, key);
  };

  const withdrawPromotion = async (
    branchId: string,
    key: AnnualKey,
    studentId: string,
    reason: string,
    context: AuditContext,
  ): Promise<AnnualSheet> => {
    const loaded = await loadPromotion(branchId, key, studentId);
    if (!loaded.decision) {
      throw error(
        409,
        "PROMOTION_NOT_APPROVED",
        "The student has no promotion approval to withdraw",
      );
    }
    await repository.removeDecision(key, studentId);
    await auditPromotion("PROMOTION_WITHDRAWN", loaded, context, reason);
    return getSheet(branchId, key);
  };

  return { approvePromotion, calculate, getSheet, publish, unpublish, withdrawPromotion };
};

const annualResultService = createAnnualResultService();

export type { AnnualServiceOptions };
export {
  ANNUAL_PASS_PERCENT,
  annualResultService,
  annualSubject,
  attendanceMarksFor,
  computeAnnual,
  createAnnualResultService,
  planTerms,
  promotionOf,
  prismaAnnualRepository,
  TERM_WEIGHTS,
};
