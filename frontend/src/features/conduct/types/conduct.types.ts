// Conduct grades (Phase 7 step 7 part 2). The backend checks every rule; these
// helpers only shape what the page shows.

type ConductGrade = "A" | "B" | "C" | "D";

const conductGrades: readonly ConductGrade[] = ["A", "B", "C", "D"];

const gradeLabels: Readonly<Record<ConductGrade, string>> = {
  A: "Excellent",
  B: "Good",
  C: "Satisfactory",
  D: "Needs improvement",
};

type ConductSectionSummary = Readonly<{
  section: Readonly<{ id: string; name: string; classTeacherName: string | null }>;
  class: Readonly<{ id: string; name: string }>;
  students: number;
  graded: number;
  canEdit: boolean;
  // Set once the annual result of the class is published.
  closedReason: string | null;
}>;

type SemesterRef = Readonly<{ id: string; name: string }>;

type ConductOverview = Readonly<{ semester: SemesterRef; sections: readonly ConductSectionSummary[] }>;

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
  Readonly<{ semester: SemesterRef; rows: readonly ConductSheetRow[] }>;

type ConductEntry = Readonly<{ studentId: string; grade: ConductGrade | null; remarks: string | null }>;

// One editable row. grade "" means no grade.
type ConductForm = { grade: ConductGrade | ""; remarks: string };

const formFrom = (row: ConductSheetRow): ConductForm => ({ grade: row.grade ?? "", remarks: row.remarks ?? "" });

// The entry to send for a row, or a message if it cannot be saved.
const entryFrom = (studentId: string, form: ConductForm): ConductEntry | string => {
  const remarks = form.remarks.trim() || null;
  if (form.grade === "" && remarks !== null) return "Choose a grade for the remark";
  if (remarks !== null && remarks.length > 200) return "Keep the remark under 200 characters";
  return { studentId, grade: form.grade === "" ? null : form.grade, remarks };
};

const sameEntry = (row: ConductSheetRow, entry: ConductEntry): boolean =>
  row.grade === entry.grade && (row.remarks ?? null) === entry.remarks;

export type {
  ConductEntry,
  ConductForm,
  ConductGrade,
  ConductOverview,
  ConductSectionSummary,
  ConductSheet,
  ConductSheetRow,
};
export { conductGrades, entryFrom, formFrom, gradeLabels, sameEntry };
