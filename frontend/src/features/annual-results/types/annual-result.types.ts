// Annual results (Phase 7 step 7 part 3). The backend calculates everything;
// these helpers only shape the screen, the CSV and the print page.
import type { Cell, Table } from "@/features/results/types/result-report.types";
import type { Outcome } from "@/features/results/types/result.types";
import { type DuesState, duesLabel, hasDuesMarks } from "@/features/exam-dues/types/exam-due.types";

type ConductGrade = "A" | "B" | "C" | "D";
type PromotionStatus = "PROMOTED" | "PROMOTED_ON_APPROVAL" | "NOT_PROMOTED";
type Promotion = Readonly<{
  status: PromotionStatus;
  decision: Readonly<{ reason: string; decidedByName: string | null; decidedAt: string }> | null;
}>;
type TermCell = Readonly<{ percent: number | null; absent: boolean }> | null;

type AnnualSubjectCell = Readonly<{
  subjectId: string;
  isFourth: boolean;
  terms: readonly TermCell[];
  weightedMarks: number;
  grade: string;
  gradePoint: number;
  failed: boolean;
}>;

type AnnualRow = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  section: Readonly<{ id: string; name: string }> | null;
  subjects: readonly AnnualSubjectCell[];
  totalMarks: number;
  gpa: number;
  grade: string;
  outcome: Outcome;
  classRank: number | null;
  sectionRank: number | null;
  attendancePercent: number | null;
  attendanceMarks: number | null;
  conduct: readonly (ConductGrade | null)[];
  promotion: Promotion;
  // Unpaid fees (Phase 8 step 7): a withheld result gets no report card.
  dues?: DuesState | null;
}>;

type AnnualTerm = Readonly<{
  semesterId: string;
  semesterName: string;
  weight: number;
  exam: Readonly<{ id: string; name: string; status: string }> | null;
}>;

type AnnualSheet = Readonly<{
  header: Readonly<{ organizationName: string; branchName: string; branchAddress: string | null }>;
  class: Readonly<{ id: string; name: string }>;
  academicYear: Readonly<{ id: string; name: string }>;
  terms: readonly AnnualTerm[];
  problems: readonly string[];
  status: "NOT_CALCULATED" | "DRAFT" | "PUBLISHED";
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
  rows: readonly AnnualRow[];
}>;

// "85" / "Abs" / "—" for one semester's percentage.
const termLabel = (cell: TermCell): string => {
  if (!cell) return "—";
  if (cell.absent) return "Abs";
  return cell.percent === null ? "—" : String(cell.percent);
};

// "70.25 (A)" for the weighted subject result.
const subjectLabel = (cell: AnnualSubjectCell | undefined): string =>
  cell ? `${cell.weightedMarks} (${cell.grade})${cell.isFourth ? " 4th" : ""}` : "—";

const attendanceLabel = (row: AnnualRow): string =>
  row.attendancePercent === null ? "—" : `${row.attendancePercent}% (${row.attendanceMarks}/5)`;

// Promotion (part 4): a pass promotes; otherwise only the head of
// institution's approval does.
const promotionLabels: Readonly<Record<PromotionStatus, string>> = {
  PROMOTED: "Promoted",
  PROMOTED_ON_APPROVAL: "Promoted (approved)",
  NOT_PROMOTED: "Not promoted",
};

const promotionStyles: Readonly<Record<PromotionStatus, string>> = {
  PROMOTED: "bg-green-100 text-green-800",
  PROMOTED_ON_APPROVAL: "bg-amber-100 text-amber-800",
  NOT_PROMOTED: "bg-red-100 text-red-800",
};

const conductLabel = (row: AnnualRow): string => row.conduct.map((grade) => grade ?? "—").join(" / ");

// What the page says about the state of the annual result.
const stateOf = (sheet: AnnualSheet): "published" | "blocked" | "ready" | "stale" | "new" => {
  if (sheet.status === "PUBLISHED") return "published";
  if (sheet.problems.length > 0) return "blocked";
  if (sheet.status === "NOT_CALCULATED") return "new";
  return sheet.upToDate ? "ready" : "stale";
};

const rowsOf = (sheet: AnnualSheet, sectionId: string | null): readonly AnnualRow[] =>
  sectionId ? sheet.rows.filter((row) => row.section?.id === sectionId) : sheet.rows;

// The annual tabulation as one table (screen, CSV and print).
const annualTable = (sheet: AnnualSheet, sectionId: string | null): Table => {
  const columns = [
    "Roll",
    "Student",
    "Section",
    ...sheet.subjects.map((subject) => subject.name),
    "Total",
    "GPA",
    "Grade",
    "Result",
    sectionId ? "Section merit" : "Class merit",
    "Promotion",
    "Attendance",
    `Conduct (${sheet.terms.map((term) => term.semesterName).join(" / ")})`,
  ];
  // A "Fees" column only when a result is withheld or waived for unpaid fees.
  const fees = hasDuesMarks(sheet.rows);
  if (fees) columns.push("Fees");
  const rows = rowsOf(sheet, sectionId).map((row): Cell[] => {
    const bySubject = new Map(row.subjects.map((cell) => [cell.subjectId, cell]));
    return [
      row.rollNumber,
      `${row.name} (${row.studentNumber})`,
      row.section?.name ?? null,
      ...sheet.subjects.map((subject) => subjectLabel(bySubject.get(subject.id))),
      row.totalMarks,
      row.gpa.toFixed(2),
      row.grade,
      row.outcome,
      (sectionId ? row.sectionRank : row.classRank) ?? "—",
      promotionLabels[row.promotion.status],
      attendanceLabel(row),
      conductLabel(row),
      ...(fees ? [duesLabel(row.dues) || null] : []),
    ];
  });
  return {
    title: "Annual result",
    columns,
    rows,
    note: `Subject marks are weighted: ${sheet.terms.map((term) => `${term.semesterName} ${term.weight}%`).join(", ")}. Pass mark 33%. Attendance and conduct are not part of the GPA. "Promoted (approved)": promoted by the head of institution with a recorded reason.`,
  };
};

const headingOf = (sheet: AnnualSheet, sectionName: string | null): string[] => [
  sheet.header.organizationName,
  [sheet.header.branchName, sheet.header.branchAddress].filter(Boolean).join(", "),
  `Annual result — ${sheet.academicYear.name}`,
  `Class: ${sheet.class.name} · Section: ${sectionName ?? "All sections"} · Grading: ${sheet.scaleName ?? "—"}`,
  sheet.status === "PUBLISHED" && sheet.publishedAt
    ? `Published on ${sheet.publishedAt.slice(0, 10)}`
    : "DRAFT — this annual result is not published",
];

export type {
  AnnualRow,
  AnnualSheet,
  AnnualSubjectCell,
  AnnualTerm,
  ConductGrade,
  Promotion,
  PromotionStatus,
  TermCell,
};
export {
  annualTable,
  attendanceLabel,
  conductLabel,
  headingOf,
  promotionLabels,
  promotionStyles,
  rowsOf,
  stateOf,
  subjectLabel,
  termLabel,
};
