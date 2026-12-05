// Report cards (Phase 7 step 7 part 5). See docs/REPORT_CARDS.md.
// A report card is one student's published annual result, with the details
// the printed A4 card needs: parents, class teacher, conduct remarks and the
// grading scale.

import type {
  AnnualKey,
  AnnualSheet,
  AnnualSheetRow,
  ConductGrade,
} from "../annual-results/annual-result.interface";
import type { GradeBand } from "../exams/exam.interface";

type StudentDetails = Readonly<{
  studentId: string;
  fatherName: string | null;
  motherName: string | null;
  dateOfBirth: Date | null;
}>;

type ConductRemark = Readonly<{ studentId: string; semesterId: string; remarks: string | null }>;

type BranchContact = Readonly<{ phone: string | null; email: string | null }>;

type ReportCardRepository = Readonly<{
  findStudentDetails(studentIds: readonly string[]): Promise<readonly StudentDetails[]>;
  // Class teacher of each section of the class in the year.
  findClassTeachers(
    key: AnnualKey,
  ): Promise<readonly Readonly<{ sectionId: string; name: string | null }>[]>;
  findConductRemarks(
    semesterIds: readonly string[],
    studentIds: readonly string[],
  ): Promise<readonly ConductRemark[]>;
  findBranchContact(branchId: string): Promise<BranchContact>;
  // Bands of the grading scale the saved annual results used.
  findScaleBands(key: AnnualKey): Promise<readonly GradeBand[]>;
}>;

type ReportCardFilter = Readonly<{
  sectionId?: string | undefined;
  studentId?: string | undefined;
}>;

type ReportCard = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  section: Readonly<{ id: string; name: string; classTeacherName: string | null }> | null;
  fatherName: string | null;
  motherName: string | null;
  dateOfBirth: string | null;
  subjects: AnnualSheetRow["subjects"];
  totalMarks: number;
  gpa: number;
  grade: string;
  outcome: AnnualSheetRow["outcome"];
  classRank: number | null;
  sectionRank: number | null;
  // How many students the merit positions are out of.
  classStudents: number;
  sectionStudents: number | null;
  attendancePercent: number | null;
  attendanceMarks: number | null;
  // One per term, in term order.
  conduct: readonly Readonly<{ grade: ConductGrade | null; remarks: string | null }>[];
  promotion: AnnualSheetRow["promotion"];
}>;

type ReportCards = Readonly<{
  header: AnnualSheet["header"] & BranchContact;
  class: AnnualSheet["class"];
  academicYear: AnnualSheet["academicYear"];
  terms: readonly Readonly<{ semesterName: string; weight: number; examName: string | null }>[];
  publishedAt: string | null;
  scaleName: string | null;
  bands: readonly Readonly<{
    grade: string;
    minPercent: number;
    maxPercent: number;
    gradePoint: number;
  }>[];
  subjects: AnnualSheet["subjects"];
  cards: readonly ReportCard[];
  // Chosen students whose result is withheld for unpaid fees (Phase 8 step 7).
  withheld: readonly Readonly<{
    studentId: string;
    name: string;
    studentNumber: string;
    rollNumber: string | null;
    due: number;
  }>[];
}>;

export type {
  BranchContact,
  ConductRemark,
  ReportCard,
  ReportCardFilter,
  ReportCardRepository,
  ReportCards,
  StudentDetails,
};
