import { randomUUID } from "node:crypto";
import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { yearRosterStatus } from "../../utility/enrollmentRoster";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type { AccessScope } from "../users/user.interface";
import { prismaAccessScope } from "../users/user.repository";
import type {
  AuditContext,
  ConductEntryInput,
  ConductOverview,
  ConductRepository,
  ConductRow,
  ConductSection,
  ConductSectionSummary,
  ConductSemester,
  ConductSheet,
  ConductSheetKey,
  ConductStudent,
  ConductWrite,
} from "./conduct.interface";

// Conduct grades (Phase 7 step 7 part 2). A sheet is one semester + section.
// - The class teacher of the section (Section.classTeacherId) gives each
//   student A, B, C or D, with an optional remark. Needs marks.approve.
// - marks.update lets an exam controller do it for any section of the branch.
// - Reading needs marks.read.
// The grade is shown on the report card and is not part of the GPA. Every
// change is in the audit log. See docs/CONDUCT.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const prismaConductRepository: ConductRepository = {
  async findSemester(semesterId) {
    return prisma.semester.findUnique({
      where: { id: semesterId },
      select: { id: true, branchId: true, academicYearId: true, name: true },
    });
  },
  async findSections(semester) {
    const rows = await prisma.section.findMany({
      where: { branchId: semester.branchId, academicYearId: semester.academicYearId },
      select: {
        id: true,
        name: true,
        classId: true,
        class: { select: { name: true, displayOrder: true } },
        classTeacher: { select: { userId: true, fullName: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      classId: row.classId,
      className: row.class.name,
      classOrder: row.class.displayOrder,
      classTeacherUserId: row.classTeacher?.userId ?? null,
      classTeacherName: row.classTeacher?.fullName ?? null,
    }));
  },
  async findRoster(semester, sectionId) {
    const rows = await prisma.enrollment.findMany({
      where: {
        branchId: semester.branchId,
        academicYearId: semester.academicYearId,
        status: yearRosterStatus,
        ...(sectionId ? { sectionId } : { sectionId: { not: null } }),
      },
      select: {
        studentId: true,
        sectionId: true,
        rollNumber: true,
        student: { select: { fullName: true, studentNumber: true } },
      },
    });
    return rows.flatMap((row) =>
      row.sectionId
        ? [
            {
              studentId: row.studentId,
              sectionId: row.sectionId,
              name: row.student.fullName,
              studentNumber: row.student.studentNumber,
              rollNumber: row.rollNumber,
            },
          ]
        : [],
    );
  },
  async findGrades(semesterId, studentIds) {
    const rows = await prisma.studentConduct.findMany({
      where: { semesterId, ...(studentIds ? { studentId: { in: [...studentIds] } } : {}) },
      select: {
        id: true,
        studentId: true,
        sectionId: true,
        grade: true,
        remarks: true,
        updatedAt: true,
        enteredBy: { select: { name: true } },
      },
    });
    return rows.map(({ enteredBy, ...row }) => ({
      ...row,
      enteredByName: enteredBy?.name ?? null,
    }));
  },
  async publishedClassIds(academicYearId) {
    const rows = await prisma.annualResult.findMany({
      where: { academicYearId, status: "PUBLISHED" },
      select: { classId: true },
      distinct: ["classId"],
    });
    return new Set(rows.map((row) => row.classId));
  },
  async saveGrades(semester, sectionId, writes, removeIds, actorId) {
    await prisma.$transaction(async (tx) => {
      if (removeIds.length > 0) {
        await tx.studentConduct.deleteMany({
          where: { id: { in: [...removeIds] }, semesterId: semester.id },
        });
      }
      const created = writes.filter((write) => write.isNew);
      if (created.length > 0) {
        await tx.studentConduct.createMany({
          data: created.map((write) => ({
            id: write.id,
            branchId: semester.branchId,
            semesterId: semester.id,
            studentId: write.studentId,
            sectionId,
            grade: write.grade,
            remarks: write.remarks,
            enteredById: actorId,
          })),
        });
      }
      // Changed rows in one statement (bound parameters only). The section is
      // refreshed in case the student moved section since the last grade.
      const updated = writes.filter((write) => !write.isNew);
      if (updated.length > 0) {
        const values = Prisma.join(
          updated.map(
            (write) =>
              Prisma.sql`(${write.id}::uuid, ${write.grade}::"ConductGrade", ${write.remarks}::text)`,
          ),
        );
        await tx.$executeRaw`
          UPDATE "StudentConduct" AS c
          SET "grade" = v.grade, "remarks" = v.remarks, "sectionId" = ${sectionId}::uuid,
              "enteredById" = ${actorId}::uuid, "updatedAt" = CURRENT_TIMESTAMP
          FROM (VALUES ${values}) AS v(id, grade, remarks)
          WHERE c."id" = v.id AND c."semesterId" = ${semester.id}::uuid`;
      }
    }, transactionOptions);
  },
};

// ------------------------------------------------------------ pure helpers

// Roll numbers sort as numbers when they are numbers, then by name.
const byRoll = (left: ConductStudent, right: ConductStudent): number => {
  const a = left.rollNumber ?? "";
  const b = right.rollNumber ?? "";
  const numeric = /^\d+$/;
  if (numeric.test(a) && numeric.test(b) && Number(a) !== Number(b)) return Number(a) - Number(b);
  return a.localeCompare(b) || left.name.localeCompare(right.name);
};

const bySection = (left: ConductSection, right: ConductSection): number =>
  left.classOrder - right.classOrder ||
  left.className.localeCompare(right.className) ||
  left.name.localeCompare(right.name);

const cleanRemarks = (value: string | null | undefined, before: string | null): string | null =>
  value === undefined ? before : value?.trim() || null;

type Change = Readonly<{
  studentNumber: string;
  before: string | null;
  after: string | null;
}>;

// Works out what to write for a sheet. Returns the problems if any entry is
// refused; nothing is written then.
const planSave = (
  students: readonly ConductStudent[],
  existing: readonly ConductRow[],
  entries: readonly ConductEntryInput[],
  newId: () => string = randomUUID,
) => {
  const inSheet = new Map(students.map((student) => [student.studentId, student]));
  const byStudent = new Map(existing.map((row) => [row.studentId, row]));
  const problems: { studentId: string; message: string }[] = [];
  const writes: ConductWrite[] = [];
  const removeIds: string[] = [];
  const changes: Change[] = [];

  for (const entry of entries) {
    const student = inSheet.get(entry.studentId);
    if (!student) {
      problems.push({ studentId: entry.studentId, message: "The student is not in this section" });
      continue;
    }
    const before = byStudent.get(entry.studentId);
    const remarks = cleanRemarks(entry.remarks, before?.remarks ?? null);
    if (entry.grade === null) {
      if (remarks !== null && entry.remarks !== undefined) {
        problems.push({ studentId: entry.studentId, message: "Choose a grade for the remark" });
        continue;
      }
      if (before) {
        removeIds.push(before.id);
        changes.push({ studentNumber: student.studentNumber, before: before.grade, after: null });
      }
      continue;
    }
    if (before) {
      if (before.grade === entry.grade && before.remarks === remarks) continue;
      writes.push({
        id: before.id,
        studentId: entry.studentId,
        isNew: false,
        grade: entry.grade,
        remarks,
      });
      if (before.grade !== entry.grade) {
        changes.push({
          studentNumber: student.studentNumber,
          before: before.grade,
          after: entry.grade,
        });
      }
    } else {
      writes.push({
        id: newId(),
        studentId: entry.studentId,
        isNew: true,
        grade: entry.grade,
        remarks,
      });
      changes.push({ studentNumber: student.studentNumber, before: null, after: entry.grade });
    }
  }
  return { problems, writes, removeIds, changes };
};

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const semesterNotFound = () =>
  error(404, "CONDUCT_SEMESTER_NOT_FOUND", "The requested semester was not found");
const sectionNotFound = () =>
  error(404, "CONDUCT_SECTION_NOT_FOUND", "This section is not part of the semester's year");

// ---------------------------------------------------------------- service

type ConductServiceOptions = Readonly<{
  repository?: ConductRepository;
  access?: AccessScope;
  audit?: AuditServiceOptions;
}>;

const createConductService = (options: ConductServiceOptions = {}) => {
  const repository = options.repository ?? prismaConductRepository;
  const access = options.access ?? prismaAccessScope;

  const loadSemester = async (branchId: string, semesterId: string) => {
    const semester = await repository.findSemester(semesterId);
    if (!semester || semester.branchId !== branchId) throw semesterNotFound();
    return semester;
  };

  const canEditFor = (actorId: string, permissions: ReadonlySet<string>, section: ConductSection) =>
    permissions.has("marks.update") ||
    (permissions.has("marks.approve") && section.classTeacherUserId === actorId);

  const summaryOf = (
    section: ConductSection,
    students: readonly ConductStudent[],
    graded: number,
    canEdit: boolean,
    frozen: ReadonlySet<string>,
  ): ConductSectionSummary => ({
    section: { id: section.id, name: section.name, classTeacherName: section.classTeacherName },
    class: { id: section.classId, name: section.className },
    students: students.length,
    graded,
    canEdit,
    closedReason: frozen.has(section.classId)
      ? "The annual result of this class is published, so conduct grades cannot change."
      : null,
  });

  const semesterOf = (semester: ConductSemester) => ({ id: semester.id, name: semester.name });

  const overview = async (
    actorId: string,
    branchId: string,
    semesterId: string,
  ): Promise<ConductOverview> => {
    const semester = await loadSemester(branchId, semesterId);
    const [sections, roster, grades, permissions, frozen] = await Promise.all([
      repository.findSections(semester),
      repository.findRoster(semester),
      repository.findGrades(semester.id),
      access.permissionsAt(actorId, branchId),
      repository.publishedClassIds(semester.academicYearId),
    ]);
    const gradedIds = new Set(grades.map((row) => row.studentId));
    return {
      semester: semesterOf(semester),
      sections: [...sections].sort(bySection).map((section) => {
        const students = roster.filter((student) => student.sectionId === section.id);
        const graded = students.filter((student) => gradedIds.has(student.studentId)).length;
        return summaryOf(
          section,
          students,
          graded,
          canEditFor(actorId, permissions, section),
          frozen,
        );
      }),
    };
  };

  const loadSheet = async (actorId: string, branchId: string, key: ConductSheetKey) => {
    const semester = await loadSemester(branchId, key.semesterId);
    const [sections, roster, permissions, frozen] = await Promise.all([
      repository.findSections(semester),
      repository.findRoster(semester, key.sectionId),
      access.permissionsAt(actorId, branchId),
      repository.publishedClassIds(semester.academicYearId),
    ]);
    const section = sections.find((entry) => entry.id === key.sectionId);
    if (!section) throw sectionNotFound();
    const students = [...roster].sort(byRoll);
    const grades =
      students.length === 0
        ? []
        : await repository.findGrades(
            semester.id,
            students.map((student) => student.studentId),
          );
    return {
      semester,
      section,
      students,
      grades,
      canEdit: canEditFor(actorId, permissions, section),
      frozen,
    };
  };

  const present = (sheet: Awaited<ReturnType<typeof loadSheet>>): ConductSheet => {
    const byStudent = new Map(sheet.grades.map((row) => [row.studentId, row]));
    return {
      ...summaryOf(sheet.section, sheet.students, sheet.grades.length, sheet.canEdit, sheet.frozen),
      semester: semesterOf(sheet.semester),
      rows: sheet.students.map((student) => {
        const row = byStudent.get(student.studentId);
        return {
          studentId: student.studentId,
          name: student.name,
          studentNumber: student.studentNumber,
          rollNumber: student.rollNumber,
          grade: row?.grade ?? null,
          remarks: row?.remarks ?? null,
          enteredByName: row?.enteredByName ?? null,
          updatedAt: row?.updatedAt.toISOString() ?? null,
        };
      }),
    };
  };

  const getSheet = async (
    actorId: string,
    branchId: string,
    key: ConductSheetKey,
  ): Promise<ConductSheet> => present(await loadSheet(actorId, branchId, key));

  const saveSheet = async (
    actorId: string,
    branchId: string,
    key: ConductSheetKey,
    entries: readonly ConductEntryInput[],
    context: AuditContext,
  ): Promise<ConductSheet> => {
    const sheet = await loadSheet(actorId, branchId, key);
    if (!sheet.canEdit) {
      throw error(
        403,
        "CONDUCT_NOT_CLASS_TEACHER",
        "Only the class teacher of this section can give conduct grades",
      );
    }
    if (sheet.frozen.has(sheet.section.classId)) {
      throw error(
        409,
        "CONDUCT_CLOSED",
        "The annual result of this class is published, so conduct grades cannot change",
      );
    }
    const plan = planSave(sheet.students, sheet.grades, entries);
    if (plan.problems.length > 0) {
      throw error(422, "CONDUCT_INVALID", "Some grades could not be saved", plan.problems);
    }
    if (plan.writes.length === 0 && plan.removeIds.length === 0) return present(sheet);

    await repository.saveGrades(
      sheet.semester,
      sheet.section.id,
      plan.writes,
      plan.removeIds,
      actorId,
    );
    await recordAuditEvent(
      {
        ...context,
        action: "CONDUCT_SAVED",
        module: "marks",
        branchId,
        entityType: "Semester",
        entityId: sheet.semester.id,
        afterData: {
          semester: sheet.semester.name,
          class: sheet.section.className,
          section: sheet.section.name,
          saved: plan.writes.length,
          removed: plan.removeIds.length,
          changes: plan.changes,
        },
      },
      options.audit,
    );
    return getSheet(actorId, branchId, key);
  };

  return { getSheet, overview, saveSheet };
};

const conductService = createConductService();

export type { ConductServiceOptions };
export { conductService, createConductService, planSave, prismaConductRepository };
