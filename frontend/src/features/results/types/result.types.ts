// Single-exam results (Phase 7.6). The backend calculates everything; these
// helpers only shape what the page shows.

type Outcome = "PASSED" | "FAILED" | "ABSENT" | "INCOMPLETE";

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
  exam: Readonly<{ id: string; name: string; className: string; status: string; publishedAt: string | null }>;
  scaleName: string | null;
  calculated: boolean;
  problems: readonly string[];
  subjects: readonly Readonly<{ id: string; name: string; code: string | null }>[];
  rows: readonly ResultRow[];
  summary: Readonly<{ students: number; passed: number; failed: number; absent: number }>;
}>;

const outcomeLabels: Readonly<Record<Outcome, string>> = {
  PASSED: "Passed",
  FAILED: "Failed",
  ABSENT: "Absent",
  INCOMPLETE: "Incomplete",
};

const outcomeStyles: Readonly<Record<Outcome, string>> = {
  PASSED: "bg-green-100 text-green-800",
  FAILED: "bg-red-100 text-red-800",
  ABSENT: "bg-muted text-muted-foreground",
  INCOMPLETE: "bg-amber-100 text-amber-900",
};

// "75 (A)", "Abs (F)", or "—".
const cellLabel = (cell: ResultSubjectCell | undefined): string => {
  if (!cell) return "—";
  const marks = cell.isAbsent ? "Abs" : cell.totalMarks === null ? "—" : String(cell.totalMarks);
  return cell.grade ? `${marks} (${cell.grade})` : marks;
};

const gpaLabel = (gpa: number | null): string => (gpa === null ? "—" : gpa.toFixed(2));

// What the page says about the state of the results.
const stateOf = (sheet: ResultSheet): "published" | "ready" | "stale" | "blocked" => {
  if (sheet.exam.status === "PUBLISHED") return "published";
  if (sheet.problems.length > 0) return "blocked";
  return sheet.calculated ? "ready" : "stale";
};

export { cellLabel, gpaLabel, outcomeLabels, outcomeStyles, stateOf };
export type { Outcome, ResultRow, ResultSheet, ResultSubjectCell };
