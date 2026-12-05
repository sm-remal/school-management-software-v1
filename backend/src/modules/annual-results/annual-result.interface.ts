// Annual results (Phase 7 step 7 part 3) types. See docs/ANNUAL_RESULTS.md.
// An annual result sheet is one class in one academic year, calculated from
// the three Semester Final exams with weights 25 / 25 / 50.

import type { DuesState } from "../exam-dues/exam-due.interface";
import type { GradingScaleRow } from "../exams/exam.interface";
import type { MarkRow, MarksSubject } from "../marks/marks.interface";
import type { ResultExam, ResultStudent, TabulationHeader } from "../results/result.interface";

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type Outcome = "PASSED" | "FAILED" | "ABSENT" | "INCOMPLETE";
type AnnualStatus = "DRAFT" | "VERIFIED" | "PUBLISHED" | "WITHHELD";
type ConductGrade = "A" | "B" | "C" | "D";

type AnnualKey = Readonly<{ academicYearId: string; classId: string }>;

type AnnualClass = Readonly<{
  classId: string;
  className: string;
  academicYearId: string;
  academicYearName: string;
  branchId: string;
}>;

type AnnualSemester = Readonly<{ id: string; name: string; sequence: number }>;

// A Semester Final exam of the class, with its semester.
type FinalExam = ResultExam & Readonly<{ semesterId: string }>;

// One exam's part in the calculation.
type Term = Readonly<{
  examId: string;
  weight: number;
  subjects: readonly MarksSubject[];
  marks: ReadonlyMap<string, MarkRow>; // `${studentId}:${subjectId}`
}>;

type AttendanceCount = Readonly<{
  studentId: string;
  present: number;
  late: number;
  absent: number;
}>;

type Component = Readonly<{
  examId: string;
  weight: number;
  // Percentage of the subject's full marks; null when absent or no marks.
  percent: number | null;
  absent: boolean;
}>;

type AnnualSubject = Readonly<{
  subjectId: string;
  isFourth: boolean;
  components: readonly Component[];
  weightedMarks: number;
  grade: string;
  gradePoint: number;
  failed: boolean;
}>;

type ComputedAnnual = Readonly<{
  studentId: string;
  sectionId: string | null;
  rollNumber: string | null;
  name: string;
  subjects: readonly AnnualSubject[];
  totalMarks: number;
  gpa: number;
  grade: string;
  outcome: Outcome;
  classRank: number | null;
  sectionRank: number | null;
  attendancePercent: number | null;
  attendanceMarks: number | null;
}>;

type SavedAnnual = ComputedAnnual &
  Readonly<{
    studentNumber: string;
    status: AnnualStatus;
    publishedAt: Date | null;
    calculatedAt: Date;
    scaleName: string | null;
  }>;

type ConductRow = Readonly<{ studentId: string; semesterId: string; grade: ConductGrade }>;

// Promotion (part 4): a pass promotes. Otherwise the student is not promoted,
// unless the head of institution allowed it with a reason.
type PromotionStatus = "PROMOTED" | "PROMOTED_ON_APPROVAL" | "NOT_PROMOTED";

type PromotionDecisionRow = Readonly<{
  studentId: string;
  reason: string;
  decidedByName: string | null;
  decidedAt: Date;
}>;

type AnnualRepository = Readonly<{
  findClass(key: AnnualKey): Promise<AnnualClass | null>;
  findSemesters(academicYearId: string): Promise<readonly AnnualSemester[]>;
  // Semester Final exams of the class in the year that are not cancelled.
  findFinalExams(key: AnnualKey): Promise<readonly FinalExam[]>;
  findSubjects(exam: FinalExam): Promise<readonly MarksSubject[]>;
  findMarks(examId: string): Promise<readonly MarkRow[]>;
  // Active students of the class in the year.
  findStudents(key: AnnualKey): Promise<readonly ResultStudent[]>;
  findSections(key: AnnualKey): Promise<readonly Readonly<{ id: string; name: string }>[]>;
  findScales(): Promise<readonly GradingScaleRow[]>;
  findAttendance(
    key: AnnualKey,
    studentIds: readonly string[],
  ): Promise<readonly AttendanceCount[]>;
  findConduct(
    semesterIds: readonly string[],
    studentIds: readonly string[],
  ): Promise<readonly ConductRow[]>;
  findSaved(key: AnnualKey): Promise<readonly SavedAnnual[]>;
  // Replaces the class's annual results.
  saveResults(
    annualClass: AnnualClass,
    scaleId: string,
    results: readonly ComputedAnnual[],
    publishAt: Date | null,
  ): Promise<void>;
  unpublish(key: AnnualKey): Promise<void>;
  findHeader(branchId: string): Promise<TabulationHeader>;
  findDecisions(key: AnnualKey): Promise<readonly PromotionDecisionRow[]>;
  // Creates or replaces the student's promotion decision.
  saveDecision(
    annualClass: AnnualClass,
    studentId: string,
    reason: string,
    decidedById: string | null,
  ): Promise<void>;
  removeDecision(key: AnnualKey, studentId: string): Promise<void>;
}>;

// ----------------------------------------------------------------- outputs

type TermInfo = Readonly<{
  semesterId: string;
  semesterName: string;
  weight: number;
  exam: Readonly<{ id: string; name: string; status: string }> | null;
}>;

type AnnualSheetSubject = Readonly<{
  subjectId: string;
  isFourth: boolean;
  // One entry per term, in term order; null when the exam had no such subject.
  terms: readonly (Readonly<{ percent: number | null; absent: boolean }> | null)[];
  weightedMarks: number;
  grade: string;
  gradePoint: number;
  failed: boolean;
}>;

type AnnualSheetRow = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  section: Readonly<{ id: string; name: string }> | null;
  subjects: readonly AnnualSheetSubject[];
  totalMarks: number;
  gpa: number;
  grade: string;
  outcome: Outcome;
  classRank: number | null;
  sectionRank: number | null;
  attendancePercent: number | null;
  attendanceMarks: number | null;
  // One per term, in term order.
  conduct: readonly (ConductGrade | null)[];
  promotion: Readonly<{
    status: PromotionStatus;
    // The head of institution's decision, when there is one. It only counts
    // while the result is not a pass.
    decision: Readonly<{
      reason: string;
      decidedByName: string | null;
      decidedAt: string;
    }> | null;
  }>;
  // Unpaid fees (Phase 8 step 7): added by the controller and the report
  // cards; a withheld result gets no report card.
  dues?: DuesState | null;
}>;

type AnnualSheet = Readonly<{
  header: TabulationHeader;
  class: Readonly<{ id: string; name: string }>;
  academicYear: Readonly<{ id: string; name: string }>;
  terms: readonly TermInfo[];
  // Why the annual result cannot be calculated now; empty when it can.
  problems: readonly string[];
  status: "NOT_CALCULATED" | "DRAFT" | "PUBLISHED";
  // Whether the saved results still match the marks; null when not known.
  upToDate: boolean | null;
  calculatedAt: string | null;
  publishedAt: string | null;
  scaleName: string | null;
  subjects: readonly Readonly<{ id: string; name: string; code: string | null }>[];
  summary: Readonly<{
    students: number;
    passed: number;
    failed: number;
    absent: number;
    promoted: number;
    notPromoted: number;
  }>;
  rows: readonly AnnualSheetRow[];
}>;

export type {
  AnnualClass,
  AnnualKey,
  AnnualRepository,
  AnnualSemester,
  AnnualSheet,
  AnnualSheetRow,
  AnnualSheetSubject,
  AnnualStatus,
  AnnualSubject,
  AttendanceCount,
  AuditContext,
  Component,
  ComputedAnnual,
  ConductGrade,
  ConductRow,
  FinalExam,
  Outcome,
  PromotionDecisionRow,
  PromotionStatus,
  SavedAnnual,
  Term,
  TermInfo,
};
