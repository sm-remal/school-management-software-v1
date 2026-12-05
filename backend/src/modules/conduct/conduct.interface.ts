// Conduct grades (Phase 7 step 7 part 2) types. See docs/CONDUCT.md.
// A conduct sheet is one semester + section. The class teacher gives each
// student A, B, C or D; the grade is shown on the report card, not in the GPA.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type ConductGrade = "A" | "B" | "C" | "D";

type ConductSemester = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  name: string;
}>;

type ConductSection = Readonly<{
  id: string;
  name: string;
  classId: string;
  className: string;
  classOrder: number;
  classTeacherUserId: string | null;
  classTeacherName: string | null;
}>;

type ConductStudent = Readonly<{
  studentId: string;
  sectionId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
}>;

type ConductRow = Readonly<{
  id: string;
  studentId: string;
  sectionId: string;
  grade: ConductGrade;
  remarks: string | null;
  enteredByName: string | null;
  updatedAt: Date;
}>;

type ConductWrite = Readonly<{
  id: string;
  studentId: string;
  isNew: boolean;
  grade: ConductGrade;
  remarks: string | null;
}>;

type ConductRepository = Readonly<{
  findSemester(semesterId: string): Promise<ConductSemester | null>;
  findSections(semester: ConductSemester): Promise<readonly ConductSection[]>;
  // Active enrollments of the semester's year, optionally of one section.
  findRoster(semester: ConductSemester, sectionId?: string): Promise<readonly ConductStudent[]>;
  findGrades(semesterId: string, studentIds?: readonly string[]): Promise<readonly ConductRow[]>;
  // Classes of the year whose annual result is published (grades are frozen).
  publishedClassIds(academicYearId: string): Promise<ReadonlySet<string>>;
  saveGrades(
    semester: ConductSemester,
    sectionId: string,
    writes: readonly ConductWrite[],
    removeIds: readonly string[],
    actorId: string,
  ): Promise<void>;
}>;

// ------------------------------------------------------------------ inputs

type ConductEntryInput = Readonly<{
  studentId: string;
  // null removes the student's grade.
  grade: ConductGrade | null;
  remarks?: string | null | undefined;
}>;

type ConductSheetKey = Readonly<{ semesterId: string; sectionId: string }>;

// ----------------------------------------------------------------- outputs

type ConductSectionSummary = Readonly<{
  section: Readonly<{ id: string; name: string; classTeacherName: string | null }>;
  class: Readonly<{ id: string; name: string }>;
  students: number;
  graded: number;
  canEdit: boolean;
  // Why the grades cannot change now, if they cannot.
  closedReason: string | null;
}>;

type ConductOverview = Readonly<{
  semester: Readonly<{ id: string; name: string }>;
  sections: readonly ConductSectionSummary[];
}>;

type ConductSheetRow = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  grade: ConductGrade | null;
  remarks: string | null;
  enteredByName: string | null;
  updatedAt: string | null;
}>;

type ConductSheet = ConductSectionSummary &
  Readonly<{
    semester: Readonly<{ id: string; name: string }>;
    rows: readonly ConductSheetRow[];
  }>;

export type {
  AuditContext,
  ConductEntryInput,
  ConductGrade,
  ConductOverview,
  ConductRepository,
  ConductRow,
  ConductSection,
  ConductSectionSummary,
  ConductSemester,
  ConductSheet,
  ConductSheetKey,
  ConductSheetRow,
  ConductStudent,
  ConductWrite,
};
