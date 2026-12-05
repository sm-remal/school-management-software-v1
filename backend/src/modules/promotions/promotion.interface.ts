// Year-end promotion: moving students into next year's classes. See
// docs/PROMOTION.md ("Moving students to the next class"). Client decision 6:
// a student who fails the annual result is not promoted unless the head of
// institution allows it. Defaults agreed with the user on 2026-11-29.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

// What happens to one student: up to the next class, the same class again,
// out of the school after the last class, or left where they are.
type PromotionAction = "PROMOTE" | "REPEAT" | "GRADUATE" | "SKIP";

type YearRow = Readonly<{
  id: string;
  branchId: string;
  name: string;
  startDate: Date;
  endDate: Date;
  status: string;
}>;

type ClassRow = Readonly<{
  id: string;
  name: string;
  displayOrder: number;
  nextClassId: string | null;
  status: string;
}>;

// A student in last year's class who has not been moved yet (ACTIVE), or is
// waiting for a transfer.
type SourceStudent = Readonly<{
  enrollmentId: string;
  studentId: string;
  classId: string;
  name: string;
  studentNumber: string;
  studentStatus: string;
  enrollmentStatus: string;
  sectionId: string | null;
  sectionName: string | null;
  rollNumber: string | null;
  groupStreamId: string | null;
}>;

type AnnualRow = Readonly<{
  studentId: string;
  classId: string;
  outcome: "PASSED" | "FAILED" | "ABSENT" | "INCOMPLETE";
  gpa: number;
  totalMarks: number;
  published: boolean;
}>;

// A student already in next year (moved by promotion or by hand).
type TargetEnrollment = Readonly<{
  studentId: string;
  classId: string;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
}>;

type SectionRow = Readonly<{
  id: string;
  classId: string;
  academicYearId: string;
  name: string;
  code: string | null;
  capacity: number | null;
  shiftId: string | null;
  mediumId: string | null;
}>;

// One student's move, as the transaction saves it. The roll is given inside
// the transaction, after the target section's used rolls are read.
type Move = Readonly<{
  enrollmentId: string;
  studentId: string;
  action: Exclude<PromotionAction, "SKIP">;
  targetClassId: string | null;
  sectionName: string | null;
  groupStreamId: string | null;
  order: number;
}>;

type ExecuteInput = Readonly<{
  branchId: string;
  from: YearRow;
  to: YearRow;
  sourceClassId: string;
  // Saved as the class's next class when it changed on the screen.
  nextClassId: string | null | undefined;
  // Sections of the source class in last year, to copy when next year has
  // no section of that name.
  sourceSections: readonly SectionRow[];
  moves: readonly Move[];
}>;

// A promotion that can be undone: the new enrollment, and the old one.
type UndoRow = Readonly<{
  studentId: string;
  name: string;
  oldEnrollmentId: string;
  newEnrollmentId: string | null;
  graduated: boolean;
}>;

type PromotionRepository = Readonly<{
  findYear(yearId: string): Promise<YearRow | null>;
  findClasses(branchId: string): Promise<readonly ClassRow[]>;
  findSourceStudents(fromYearId: string, classId?: string): Promise<readonly SourceStudent[]>;
  findAnnual(fromYearId: string, classId?: string): Promise<readonly AnnualRow[]>;
  // Students whose promotion the head of institution approved.
  findApprovals(fromYearId: string, classId?: string): Promise<readonly string[]>;
  findTargetEnrollments(
    toYearId: string,
    studentIds: readonly string[],
  ): Promise<readonly TargetEnrollment[]>;
  findSections(academicYearId: string): Promise<readonly SectionRow[]>;
  // Rolls already used in next year's sections, by class and section name.
  findUsedRolls(
    toYearId: string,
  ): Promise<readonly Readonly<{ classId: string; sectionName: string; rollNumber: string }>[]>;
  // Saves the moves in one transaction and returns how many were saved.
  execute(input: ExecuteInput, actorId: string | null): Promise<number>;
  // What a class's promotion created, for undoing it.
  findUndoRows(fromYearId: string, toYearId: string, classId: string): Promise<readonly UndoRow[]>;
  // Names of students whose new-year enrollment already has data.
  findUsed(toYearId: string, rows: readonly UndoRow[]): Promise<readonly string[]>;
  undo(rows: readonly UndoRow[]): Promise<void>;
}>;

// ----------------------------------------------------------------- outputs

type PlanRow = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  from: Readonly<{ sectionName: string | null; rollNumber: string | null }>;
  result: Readonly<{ outcome: string; gpa: number; totalMarks: number }> | null;
  // From the annual result: PROMOTED, PROMOTED_ON_APPROVAL or NOT_PROMOTED.
  promotion: "PROMOTED" | "PROMOTED_ON_APPROVAL" | "NOT_PROMOTED" | null;
  // null: a decision is needed before the class can be confirmed.
  action: PromotionAction | null;
  note: string | null;
  to: Readonly<{
    classId: string | null;
    className: string | null;
    sectionName: string | null;
    rollNumber: string | null;
  }> | null;
  // Already in next year (nothing to do).
  done: boolean;
}>;

type ClassPlan = Readonly<{
  class: Readonly<{ id: string; name: string }>;
  target: Readonly<{ id: string; name: string }> | null;
  // Where the next class came from.
  targetSource: "NEXT_CLASS" | "DISPLAY_ORDER" | "CHOSEN" | "LAST_CLASS";
  annual: "NONE" | "DRAFT" | "PUBLISHED";
  counts: Readonly<{
    students: number;
    promote: number;
    repeat: number;
    graduate: number;
    skip: number;
    undecided: number;
    done: number;
  }>;
  rows: readonly PlanRow[];
}>;

type BranchPlan = Readonly<{
  from: Readonly<{ id: string; name: string; endDate: string }>;
  to: Readonly<{ id: string; name: string; startDate: string }>;
  problems: readonly string[];
  classes: readonly ClassPlan[];
}>;

export type {
  AnnualRow,
  AuditContext,
  BranchPlan,
  ClassPlan,
  ClassRow,
  ExecuteInput,
  Move,
  PlanRow,
  PromotionAction,
  PromotionRepository,
  SectionRow,
  SourceStudent,
  TargetEnrollment,
  UndoRow,
  YearRow,
};
