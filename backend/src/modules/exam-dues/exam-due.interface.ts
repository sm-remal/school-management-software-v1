// Fees and exams (Phase 8 step 7). See docs/FEES.md. Client decisions
// (2026-11-25) 17-18: a student with fees unpaid up to the exam month gets no
// admit card, and their result is withheld, unless the head of institution
// waives it with a reason. Dues are worked out each time, never stored.

import type { DueBillRow } from "../fee-reports/fee-report.interface";

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type WaiverKind = "ADMIT_CARD" | "EXAM_RESULT" | "ANNUAL_RESULT";

// An exam waiver names an exam; an annual one names a year.
type WaiverTarget = Readonly<{ examId: string }> | Readonly<{ academicYearId: string }>;

type WaiverRow = Readonly<{
  id: string;
  branchId: string;
  studentId: string;
  kind: WaiverKind;
  examId: string | null;
  academicYearId: string | null;
  reason: string;
  waivedByName: string | null;
  waivedAt: Date;
  withdrawnAt: Date | null;
}>;

type ExamInfo = Readonly<{
  id: string;
  branchId: string;
  name: string;
  status: string;
  academicYearId: string;
  academicYearName: string;
  classId: string;
  className: string;
  semesterName: string | null;
  startDate: Date | null;
  endDate: Date | null;
  routine: readonly Readonly<{
    subjectName: string;
    subjectCode: string | null;
    examDate: Date | null;
    startTime: string | null;
    endTime: string | null;
    room: string | null;
  }>[];
}>;

type ExamStudent = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  sectionId: string | null;
  sectionName: string | null;
  hasPhoto: boolean;
}>;

type CardHeader = Readonly<{
  organizationName: string;
  branchName: string;
  branchCode: string;
  branchAddress: string | null;
  branchPhone: string | null;
}>;

type NewWaiver = Readonly<{
  branchId: string;
  studentId: string;
  kind: WaiverKind;
  examId: string | null;
  academicYearId: string | null;
  reason: string;
}>;

type ExamDueRepository = Readonly<{
  findExam(examId: string): Promise<ExamInfo | null>;
  // Active students of the exam's class in its year.
  findExamStudents(exam: ExamInfo): Promise<readonly ExamStudent[]>;
  // Live bills of these students in the branch with money due.
  findDueBills(branchId: string, studentIds: readonly string[]): Promise<readonly DueBillRow[]>;
  // Live (not withdrawn) waivers of a kind and target.
  findWaivers(
    kind: WaiverKind,
    target: WaiverTarget,
    studentIds: readonly string[],
  ): Promise<readonly WaiverRow[]>;
  findWaiver(waiverId: string): Promise<WaiverRow | null>;
  createWaiver(input: NewWaiver, actorId: string | null): Promise<string>;
  withdrawWaiver(waiverId: string, reason: string, actorId: string | null): Promise<void>;
  findCards(
    examId: string,
  ): Promise<readonly Readonly<{ studentId: string; cardNumber: string }>[]>;
  // Gives a card number to each student without one (in a transaction).
  issueCards(
    branchId: string,
    branchCode: string,
    examId: string,
    studentIds: readonly string[],
    year: number,
  ): Promise<void>;
  findHeader(branchId: string): Promise<CardHeader | null>;
  // The first day of each exam: its start date, or its first routine date.
  findExamFirstDays(
    examIds: readonly string[],
  ): Promise<readonly Readonly<{ id: string; firstDay: Date | null }>[]>;
  // The student's class in the year (any enrollment), or null.
  findEnrollment(
    studentId: string,
    academicYearId: string,
  ): Promise<Readonly<{ branchId: string; classId: string }> | null>;
  // The published exams of a class in a year.
  findPublishedExamIds(academicYearId: string, classId: string): Promise<readonly string[]>;
  findYear(
    academicYearId: string,
  ): Promise<Readonly<{ id: string; branchId: string; name: string }> | null>;
}>;

// ----------------------------------------------------------------- outputs

type WaiverView = Readonly<{ id: string; reason: string; byName: string | null; at: string }>;

// The dues state of one student for one exam, result or annual result.
type DuesState = Readonly<{
  // Money due on bills up to the month (0 when none).
  due: number;
  // The month the dues were counted up to (YYYY-MM), or null for all bills.
  upToMonth: string | null;
  waiver: WaiverView | null;
  // Money is due and there is no waiver.
  withheld: boolean;
}>;

type AdmitCardStudent = ExamStudent & Readonly<{ dues: DuesState; cardNumber: string | null }>;

type AdmitCardSheet = Readonly<{
  header: CardHeader;
  exam: Readonly<{
    id: string;
    name: string;
    status: string;
    className: string;
    academicYearName: string;
    semesterName: string | null;
    month: string | null;
  }>;
  routine: readonly Readonly<{
    subjectName: string;
    subjectCode: string | null;
    date: string | null;
    startTime: string | null;
    endTime: string | null;
    room: string | null;
  }>[];
  students: readonly AdmitCardStudent[];
  counts: Readonly<{
    students: number;
    clear: number;
    waived: number;
    withheld: number;
    issued: number;
  }>;
}>;

type IssuedCards = AdmitCardSheet &
  Readonly<{
    // The students whose cards were printed now, and those left out.
    printed: readonly AdmitCardStudent[];
    skipped: readonly AdmitCardStudent[];
  }>;

export type {
  AdmitCardSheet,
  AdmitCardStudent,
  AuditContext,
  CardHeader,
  DuesState,
  ExamDueRepository,
  ExamInfo,
  ExamStudent,
  IssuedCards,
  NewWaiver,
  WaiverKind,
  WaiverRow,
  WaiverTarget,
  WaiverView,
};
