// Single-exam results (Phase 7.6) types. See docs/RESULTS.md.

import type { DuesState } from "../exam-dues/exam-due.interface";
import type { GradeBand, GradingScaleRow } from "../exams/exam.interface";
import type { MarkRow, MarksSection, MarksSubject } from "../marks/marks.interface";

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type ExamStatus = "DRAFT" | "SCHEDULED" | "ONGOING" | "COMPLETED" | "PUBLISHED" | "CANCELLED";
type Outcome = "PASSED" | "FAILED" | "ABSENT" | "INCOMPLETE";

type ResultExam = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  classId: string;
  name: string;
  status: ExamStatus;
  className: string;
  startDate: Date | null;
  publishedAt: Date | null;
}>;

// A student of the class with the optional / 4th subjects they chose.
type ResultStudent = Readonly<{
  studentId: string;
  sectionId: string | null;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  // subjectId -> how the student takes it
  choices: ReadonlyMap<string, "OPTIONAL" | "FOURTH">;
}>;

type ScaleRef = Readonly<{ id: string; name: string; bands: readonly GradeBand[] }>;

type SubjectResult = Readonly<{
  subjectId: string;
  markId: string | null;
  totalMarks: number | null;
  isAbsent: boolean;
  isFourth: boolean;
  grade: string | null;
  gradePoint: number | null;
  failed: boolean;
}>;

type ComputedResult = Readonly<{
  studentId: string;
  sectionId: string | null;
  rollNumber: string | null;
  name: string;
  subjects: readonly SubjectResult[];
  totalMarks: number;
  averageMarks: number;
  gpa: number | null;
  grade: string | null;
  outcome: Outcome;
  classRank: number | null;
  sectionRank: number | null;
}>;

type SavedResult = Readonly<{
  studentId: string;
  totalMarks: number | null;
  averageMarks: number | null;
  gpa: number | null;
  grade: string | null;
  outcome: Outcome | null;
  classRank: number | null;
  sectionRank: number | null;
  status: "DRAFT" | "VERIFIED" | "PUBLISHED" | "WITHHELD";
  scaleName: string | null;
}>;

type ResultRepository = Readonly<{
  findExam(examId: string): Promise<ResultExam | null>;
  findSubjects(exam: ResultExam): Promise<readonly MarksSubject[]>;
  findSections(exam: ResultExam): Promise<readonly MarksSection[]>;
  findStudents(exam: ResultExam): Promise<readonly ResultStudent[]>;
  findMarks(examId: string): Promise<readonly MarkRow[]>;
  findScales(): Promise<readonly GradingScaleRow[]>;
  findResults(examId: string): Promise<readonly SavedResult[]>;
  // Replaces the exam's results and saves each subject's grade on its mark.
  // With publishAt, also publishes the results and the exam.
  saveResults(
    exam: ResultExam,
    scaleId: string,
    results: readonly ComputedResult[],
    publishAt: Date | null,
  ): Promise<void>;
  unpublish(exam: ResultExam): Promise<void>;
  // Marks with the grade saved at calculation time (tabulation, step 6).
  findGradedMarks(examId: string): Promise<readonly GradedMark[]>;
  findHeader(branchId: string): Promise<TabulationHeader>;
  // True when the annual result of the class and year is published (part 3).
  annualPublished(academicYearId: string, classId: string): Promise<boolean>;
}>;

type GradedMark = Readonly<{
  studentId: string;
  subjectId: string;
  cqMarks: number | null;
  mcqMarks: number | null;
  totalMarks: number | null;
  isAbsent: boolean;
  grade: string | null;
  gradePoint: number | null;
}>;

type TabulationHeader = Readonly<{
  organizationName: string;
  branchName: string;
  branchAddress: string | null;
}>;

// ------------------------------------------------- tabulation (step 6)

type TabulationCell = Readonly<{
  cqMarks: number | null;
  mcqMarks: number | null;
  totalMarks: number | null;
  grade: string | null;
  gradePoint: number | null;
  isAbsent: boolean;
  isFourth: boolean;
}>;

type TabulationRow = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  sectionId: string | null;
  section: string | null;
  subjects: Readonly<Record<string, TabulationCell>>;
  totalMarks: number | null;
  gpa: number | null;
  grade: string | null;
  outcome: Outcome | null;
  classRank: number | null;
  sectionRank: number | null;
  // Unpaid fees (Phase 8 step 7), added by the controller.
  dues?: DuesState | null;
}>;

type Tabulation = Readonly<{
  header: TabulationHeader;
  exam: Readonly<{
    id: string;
    name: string;
    className: string;
    status: ExamStatus;
    publishedAt: string | null;
  }>;
  scaleName: string | null;
  // false when the marks changed after the results were calculated
  calculated: boolean;
  grades: readonly string[];
  subjects: readonly Readonly<{
    id: string;
    name: string;
    code: string | null;
    cqFullMarks: number;
    mcqFullMarks: number | null;
    fullMarks: number;
    passMarks: number;
  }>[];
  sections: readonly Readonly<{ id: string; name: string }>[];
  rows: readonly TabulationRow[];
}>;

// ----------------------------------------------------------------- outputs

type ResultSubjectCell = Readonly<{
  totalMarks: number | null;
  grade: string | null;
  gradePoint: number | null;
  isAbsent: boolean;
  isFourth: boolean;
}>;

type ResultRow = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  section: string | null;
  subjects: Readonly<Record<string, ResultSubjectCell>>;
  totalMarks: number | null;
  gpa: number | null;
  grade: string | null;
  outcome: Outcome | null;
  classRank: number | null;
  sectionRank: number | null;
}>;

type ResultSheet = Readonly<{
  exam: Readonly<{
    id: string;
    name: string;
    className: string;
    status: ExamStatus;
    publishedAt: string | null;
  }>;
  scaleName: string | null;
  // true when the saved results come from the current marks
  calculated: boolean;
  // Sheets that stop calculation, e.g. "Section A — Bangla: 3 not locked".
  problems: readonly string[];
  subjects: readonly Readonly<{ id: string; name: string; code: string | null }>[];
  rows: readonly ResultRow[];
  summary: Readonly<{ students: number; passed: number; failed: number; absent: number }>;
}>;

export type {
  AuditContext,
  ComputedResult,
  ExamStatus,
  GradedMark,
  Outcome,
  ResultExam,
  ResultRepository,
  ResultRow,
  ResultSheet,
  ResultStudent,
  ResultSubjectCell,
  SavedResult,
  ScaleRef,
  SubjectResult,
  Tabulation,
  TabulationCell,
  TabulationHeader,
  TabulationRow,
};
