import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import type {
  AnnualKey,
  AnnualSheet,
  AnnualSheetRow,
} from "../annual-results/annual-result.interface";
import { annualResultService } from "../annual-results/annual-result.service";
import { examDueService } from "../exam-dues/exam-due.service";
import { prismaGradingScaleRepository } from "../exams/grading-scale.service";
import type {
  ReportCard,
  ReportCardFilter,
  ReportCardRepository,
  ReportCards,
} from "./report-card.interface";

// Report cards (Phase 7 step 7 part 5). Client decisions (2026-11-25): English,
// A4, organization logo, signed by the class teacher, the exam controller and
// the head of institution. Cards are given only for a published annual result.
// The data comes from the saved annual result. See docs/REPORT_CARDS.md.

const prismaReportCardRepository: ReportCardRepository = {
  async findStudentDetails(studentIds) {
    if (studentIds.length === 0) return [];
    const rows = await prisma.student.findMany({
      where: { id: { in: [...studentIds] } },
      select: {
        id: true,
        dateOfBirth: true,
        guardians: {
          where: { relation: { in: ["FATHER", "MOTHER"] } },
          select: { relation: true, guardian: { select: { name: true } } },
        },
      },
    });
    return rows.map((row) => ({
      studentId: row.id,
      fatherName: row.guardians.find((entry) => entry.relation === "FATHER")?.guardian.name ?? null,
      motherName: row.guardians.find((entry) => entry.relation === "MOTHER")?.guardian.name ?? null,
      dateOfBirth: row.dateOfBirth,
    }));
  },
  async findClassTeachers(key) {
    const rows = await prisma.section.findMany({
      where: { academicYearId: key.academicYearId, classId: key.classId },
      select: { id: true, classTeacher: { select: { fullName: true } } },
    });
    return rows.map((row) => ({ sectionId: row.id, name: row.classTeacher?.fullName ?? null }));
  },
  async findConductRemarks(semesterIds, studentIds) {
    if (semesterIds.length === 0 || studentIds.length === 0) return [];
    return prisma.studentConduct.findMany({
      where: { semesterId: { in: [...semesterIds] }, studentId: { in: [...studentIds] } },
      select: { studentId: true, semesterId: true, remarks: true },
    });
  },
  async findBranchContact(branchId) {
    return prisma.branch.findUniqueOrThrow({
      where: { id: branchId },
      select: { phone: true, email: true },
    });
  },
  async findScaleBands(key) {
    const saved = await prisma.annualResult.findFirst({
      where: { academicYearId: key.academicYearId, classId: key.classId },
      select: { gradingScaleId: true },
    });
    if (!saved?.gradingScaleId) return [];
    const scales = await prismaGradingScaleRepository.findMany();
    return scales.find((scale) => scale.id === saved.gradingScaleId)?.bands ?? [];
  },
};

// ------------------------------------------------------------ pure helpers

type CardDetails = Readonly<{
  student: ReadonlyMap<
    string,
    Readonly<{ fatherName: string | null; motherName: string | null; dateOfBirth: Date | null }>
  >;
  classTeacher: ReadonlyMap<string, string | null>;
  remarks: ReadonlyMap<string, string | null>; // `${studentId}:${semesterId}`
}>;

const isoDate = (value: Date | null): string | null => value?.toISOString().slice(0, 10) ?? null;

const chosenRows = (sheet: AnnualSheet, filter: ReportCardFilter): readonly AnnualSheetRow[] =>
  sheet.rows
    .filter((row) => !filter.sectionId || row.section?.id === filter.sectionId)
    .filter((row) => !filter.studentId || row.studentId === filter.studentId);

// One card. Merit positions are out of the whole class or the whole section,
// not out of the chosen rows.
const cardFor = (row: AnnualSheetRow, details: CardDetails, sheet: AnnualSheet): ReportCard => {
  const student = details.student.get(row.studentId);
  const sectionId = row.section?.id ?? null;
  return {
    studentId: row.studentId,
    name: row.name,
    studentNumber: row.studentNumber,
    rollNumber: row.rollNumber,
    section: row.section
      ? { ...row.section, classTeacherName: details.classTeacher.get(row.section.id) ?? null }
      : null,
    fatherName: student?.fatherName ?? null,
    motherName: student?.motherName ?? null,
    dateOfBirth: isoDate(student?.dateOfBirth ?? null),
    subjects: row.subjects,
    totalMarks: row.totalMarks,
    gpa: row.gpa,
    grade: row.grade,
    outcome: row.outcome,
    classRank: row.classRank,
    sectionRank: row.sectionRank,
    classStudents: sheet.rows.length,
    sectionStudents: sectionId
      ? sheet.rows.filter((entry) => entry.section?.id === sectionId).length
      : null,
    attendancePercent: row.attendancePercent,
    attendanceMarks: row.attendanceMarks,
    conduct: sheet.terms.map((term, index) => ({
      grade: row.conduct[index] ?? null,
      remarks: details.remarks.get(`${row.studentId}:${term.semesterId}`) ?? null,
    })),
    promotion: row.promotion,
  };
};

// ---------------------------------------------------------------- service

type ReportCardServiceOptions = Readonly<{
  repository?: ReportCardRepository;
  sheetOf?: (branchId: string, key: AnnualKey) => Promise<AnnualSheet>;
}>;

const error = (status: number, code: string, message: string) =>
  new AppError(status, message, { code });

const createReportCardService = (options: ReportCardServiceOptions = {}) => {
  const repository = options.repository ?? prismaReportCardRepository;
  // The annual sheet with each student's dues state (Phase 8 step 7).
  const sheetOf =
    options.sheetOf ??
    (async (branchId: string, key: AnnualKey) =>
      examDueService.withAnnualDues(branchId, await annualResultService.getSheet(branchId, key)));

  const getReportCards = async (
    branchId: string,
    key: AnnualKey,
    filter: ReportCardFilter,
  ): Promise<ReportCards> => {
    const sheet = await sheetOf(branchId, key);
    if (sheet.status !== "PUBLISHED") {
      throw error(
        409,
        "REPORT_CARD_NOT_PUBLISHED",
        "Report cards are given only for a published annual result",
      );
    }
    const chosen = chosenRows(sheet, filter);
    if (filter.studentId && chosen.length === 0) {
      throw error(
        404,
        "REPORT_CARD_STUDENT_NOT_FOUND",
        "The student has no annual result in this class, year and section",
      );
    }
    // A result withheld for unpaid fees gets no card (client decision 18).
    const rows = chosen.filter((row) => !row.dues?.withheld);
    const withheld = chosen
      .filter((row) => row.dues?.withheld)
      .map((row) => ({
        studentId: row.studentId,
        name: row.name,
        studentNumber: row.studentNumber,
        rollNumber: row.rollNumber,
        due: row.dues?.due ?? 0,
      }));
    const studentIds = rows.map((row) => row.studentId);
    const [students, teachers, remarks, contact, bands] = await Promise.all([
      repository.findStudentDetails(studentIds),
      repository.findClassTeachers(key),
      repository.findConductRemarks(
        sheet.terms.map((term) => term.semesterId),
        studentIds,
      ),
      repository.findBranchContact(branchId),
      repository.findScaleBands(key),
    ]);
    const details: CardDetails = {
      student: new Map(students.map((entry) => [entry.studentId, entry])),
      classTeacher: new Map(teachers.map((entry) => [entry.sectionId, entry.name])),
      remarks: new Map(
        remarks.map((entry) => [`${entry.studentId}:${entry.semesterId}`, entry.remarks]),
      ),
    };
    return {
      header: { ...sheet.header, ...contact },
      class: sheet.class,
      academicYear: sheet.academicYear,
      terms: sheet.terms.map((term) => ({
        semesterName: term.semesterName,
        weight: term.weight,
        examName: term.exam?.name ?? null,
      })),
      publishedAt: sheet.publishedAt,
      scaleName: sheet.scaleName,
      bands: [...bands]
        .sort((left, right) => right.minPercent - left.minPercent)
        .map((band) => ({
          grade: band.grade,
          minPercent: band.minPercent,
          maxPercent: band.maxPercent,
          gradePoint: band.gradePoint,
        })),
      subjects: sheet.subjects,
      cards: rows.map((row) => cardFor(row, details, sheet)),
      withheld,
    };
  };

  return { getReportCards };
};

const reportCardService = createReportCardService();

export type { ReportCardServiceOptions };
export { createReportCardService, prismaReportCardRepository, reportCardService };
