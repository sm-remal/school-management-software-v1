// Marks entry (Phase 7.4) types. See docs/MARKS.md.
// A mark sheet is one exam + section + subject.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type ExamStatus = "DRAFT" | "SCHEDULED" | "ONGOING" | "COMPLETED" | "PUBLISHED" | "CANCELLED";
type SubjectRole = "COMPULSORY" | "OPTIONAL" | "FOURTH";
type MarkStatus = "DRAFT" | "SUBMITTED" | "VERIFIED" | "LOCKED";
// NOT_STARTED: no marks saved yet for the sheet.
type SheetStatus = "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "LOCKED";
type MarkAction = "ENTERED" | "UPDATED" | "SUBMITTED" | "RETURNED" | "LOCKED" | "UNLOCKED";

type MarksExam = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  classId: string;
  name: string;
  status: ExamStatus;
  className: string;
}>;

type MarksSubject = Readonly<{
  subjectId: string;
  name: string;
  code: string | null;
  role: SubjectRole;
  examDate: Date | null;
  cqFullMarks: number;
  mcqFullMarks: number | null;
  fullMarks: number;
  passMarks: number;
}>;

type MarksSection = Readonly<{
  id: string;
  name: string;
  classTeacherUserId: string | null;
  classTeacherName: string | null;
}>;

type RosterStudent = Readonly<{
  studentId: string;
  sectionId: string | null;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  // Subjects the student chose (optional or 4th), from StudentSubject.
  chosenSubjectIds: readonly string[];
}>;

type MarkRow = Readonly<{
  id: string;
  studentId: string;
  subjectId: string;
  cqMarks: number | null;
  mcqMarks: number | null;
  totalMarks: number | null;
  isAbsent: boolean;
  remarks: string | null;
  status: MarkStatus;
  enteredByName: string | null;
  verifiedByName: string | null;
  lockedAt: Date | null;
}>;

type Assignment = Readonly<{ sectionId: string; subjectId: string }>;

type MarkValues = Readonly<{
  cqMarks: number | null;
  mcqMarks: number | null;
  totalMarks: number | null;
  isAbsent: boolean;
  remarks: string | null;
}>;

type HistoryEntry = Readonly<{
  markId: string;
  action: MarkAction;
  beforeData: MarkValues | null;
  afterData: MarkValues | null;
  reason: string | null;
}>;

type MarkWrite = Readonly<{
  id: string;
  studentId: string;
  isNew: boolean;
  values: MarkValues;
}>;

type StatusChange = Readonly<{
  status: "DRAFT" | "SUBMITTED" | "LOCKED";
  // Set when locking, cleared when unlocking or returning.
  verifiedById: string | null;
  verifiedAt: Date | null;
  lockedAt: Date | null;
}>;

type MarksRepository = Readonly<{
  findExam(examId: string): Promise<MarksExam | null>;
  findSubjects(exam: MarksExam): Promise<readonly MarksSubject[]>;
  findSections(exam: MarksExam): Promise<readonly MarksSection[]>;
  findRoster(exam: MarksExam): Promise<readonly RosterStudent[]>;
  findMarks(examId: string, subjectId?: string): Promise<readonly MarkRow[]>;
  findAssignments(userId: string, exam: MarksExam): Promise<readonly Assignment[]>;
  saveMarks(
    exam: MarksExam,
    subjectId: string,
    writes: readonly MarkWrite[],
    history: readonly HistoryEntry[],
    actorId: string,
  ): Promise<void>;
  changeStatus(
    exam: MarksExam,
    markIds: readonly string[],
    change: StatusChange,
    history: readonly HistoryEntry[],
    actorId: string,
  ): Promise<void>;
}>;

// ------------------------------------------------------------------ inputs

type MarkEntryInput = Readonly<{
  studentId: string;
  cqMarks: number | null;
  mcqMarks: number | null;
  isAbsent: boolean;
  remarks?: string | null | undefined;
}>;

type SheetKey = Readonly<{ examId: string; sectionId: string; subjectId: string }>;

// ----------------------------------------------------------------- outputs

type SheetSummary = Readonly<{
  section: Readonly<{ id: string; name: string; classTeacherName: string | null }>;
  subject: Readonly<{ id: string; name: string; code: string | null; role: SubjectRole }>;
  examDate: string | null;
  students: number;
  entered: number;
  absent: number;
  status: SheetStatus;
  canEnter: boolean;
  canLock: boolean;
  canUnlock: boolean;
}>;

type SheetOverview = Readonly<{
  exam: Readonly<{ id: string; name: string; status: ExamStatus; className: string }>;
  sheets: readonly SheetSummary[];
}>;

type SheetStudent = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  cqMarks: number | null;
  mcqMarks: number | null;
  totalMarks: number | null;
  isAbsent: boolean;
  remarks: string | null;
  entered: boolean;
}>;

type MarkSheet = SheetSummary &
  Readonly<{
    exam: Readonly<{ id: string; name: string; status: ExamStatus; className: string }>;
    cqFullMarks: number;
    mcqFullMarks: number | null;
    fullMarks: number;
    passMarks: number;
    // Why marks cannot be entered right now, if they cannot.
    closedReason: string | null;
    enteredByName: string | null;
    verifiedByName: string | null;
    lockedAt: string | null;
    rows: readonly SheetStudent[];
  }>;

export type {
  Assignment,
  AuditContext,
  ExamStatus,
  HistoryEntry,
  MarkAction,
  MarkEntryInput,
  MarkRow,
  MarkSheet,
  MarkStatus,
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
  StatusChange,
  SubjectRole,
};
