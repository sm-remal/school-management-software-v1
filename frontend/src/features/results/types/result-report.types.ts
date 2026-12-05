// Result reports (Phase 7 step 6): tabulation sheet, merit list and summary.
// The backend sends the saved marks and results; everything here is pure
// shaping, so the screen, CSV and print view all show the same table.

import { type DuesState, duesLabel, hasDuesMarks } from "@/features/exam-dues/types/exam-due.types";
import type { Outcome } from "./result.types";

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
  // Unpaid fees (Phase 8 step 7).
  dues?: DuesState | null;
}>;

type TabulationSubject = Readonly<{
  id: string;
  name: string;
  code: string | null;
  cqFullMarks: number;
  mcqFullMarks: number | null;
  fullMarks: number;
  passMarks: number;
}>;

type Tabulation = Readonly<{
  header: Readonly<{ organizationName: string; branchName: string; branchAddress: string | null }>;
  exam: Readonly<{ id: string; name: string; className: string; status: string; publishedAt: string | null }>;
  scaleName: string | null;
  calculated: boolean;
  grades: readonly string[];
  subjects: readonly TabulationSubject[];
  sections: readonly Readonly<{ id: string; name: string }>[];
  rows: readonly TabulationRow[];
}>;

type Cell = string | number | null;
type Table = Readonly<{ title: string; columns: readonly string[]; rows: readonly (readonly Cell[])[]; note?: string }>;

type ReportKind = "tabulation" | "merit" | "summary";

const reportTitles: Readonly<Record<ReportKind, string>> = {
  tabulation: "Tabulation sheet",
  merit: "Merit list",
  summary: "Result summary",
};

const fixed2 = (value: number | null): string | null => (value === null ? null : value.toFixed(2));
const percent = (part: number, whole: number): string => (whole === 0 ? "—" : `${((part / whole) * 100).toFixed(1)}%`);
const outcomeText = (outcome: Outcome | null): string =>
  outcome === null ? "—" : outcome.charAt(0) + outcome.slice(1).toLowerCase();

const rowsFor = (tabulation: Tabulation, sectionId: string | null): readonly TabulationRow[] =>
  sectionId ? tabulation.rows.filter((row) => row.sectionId === sectionId) : tabulation.rows;

const subjectLabel = (subject: TabulationSubject): string => subject.code ?? subject.name;

// One line per student; per subject CQ, MCQ (when the subject has it), total,
// grade and grade point. A 4th subject's grade is marked with *.
const tabulationTable = (tabulation: Tabulation, sectionId: string | null): Table => {
  const columns = ["Roll", "Student", "Student no.", "Section"];
  for (const subject of tabulation.subjects) {
    const label = subjectLabel(subject);
    columns.push(`${label} CQ`);
    if (subject.mcqFullMarks !== null) columns.push(`${label} MCQ`);
    columns.push(`${label} Total`, `${label} Grade`, `${label} GP`);
  }
  columns.push("Total", "GPA", "Grade", "Result", "Class merit", "Section merit");
  // A "Fees" column only when a result is withheld or waived for unpaid fees.
  const fees = hasDuesMarks(tabulation.rows);
  if (fees) columns.push("Fees");

  const rows = rowsFor(tabulation, sectionId).map((row) => {
    const cells: Cell[] = [row.rollNumber, row.name, row.studentNumber, row.section];
    for (const subject of tabulation.subjects) {
      const cell = row.subjects[subject.id];
      const absent = cell?.isAbsent ? "Abs" : null;
      cells.push(cell ? (absent ?? cell.cqMarks) : null);
      if (subject.mcqFullMarks !== null) cells.push(cell ? (absent ?? cell.mcqMarks) : null);
      cells.push(
        cell ? (absent ?? cell.totalMarks) : null,
        cell?.grade ? `${cell.grade}${cell.isFourth ? "*" : ""}` : null,
        cell ? fixed2(cell.gradePoint) : null,
      );
    }
    cells.push(row.totalMarks, fixed2(row.gpa), row.grade, outcomeText(row.outcome), row.classRank, row.sectionRank);
    if (fees) cells.push(duesLabel(row.dues) || null);
    return cells;
  });
  const hasFourth = tabulation.rows.some((row) => Object.values(row.subjects).some((cell) => cell.isFourth));
  return {
    title: reportTitles.tabulation,
    columns,
    rows,
    ...(hasFourth ? { note: "* 4th subject. Empty cells: the student does not take that subject." } : {}),
  };
};

// Passed students in merit order: class merit for the whole class, section
// merit when one section is chosen.
const meritTable = (tabulation: Tabulation, sectionId: string | null): Table => {
  const rank = (row: TabulationRow) => (sectionId ? row.sectionRank : row.classRank);
  const fees = hasDuesMarks(tabulation.rows);
  const rows = rowsFor(tabulation, sectionId)
    .filter((row) => row.outcome === "PASSED" && rank(row) !== null)
    .sort((left, right) => (rank(left) ?? 0) - (rank(right) ?? 0))
    .map((row): Cell[] => [
      rank(row),
      row.rollNumber,
      row.name,
      row.studentNumber,
      row.section,
      row.totalMarks,
      fixed2(row.gpa),
      row.grade,
      ...(fees ? [duesLabel(row.dues) || null] : []),
    ]);
  return {
    title: sectionId ? "Merit list (section merit)" : "Merit list (class merit)",
    columns: ["Merit", "Roll", "Student", "Student no.", "Section", "Total", "GPA", "Grade", ...(fees ? ["Fees"] : [])],
    rows,
    note: "Only students who passed have a merit position. Order: GPA, then total marks, then roll.",
  };
};

const outcomeCounts = (rows: readonly TabulationRow[]) => ({
  students: rows.length,
  passed: rows.filter((row) => row.outcome === "PASSED").length,
  failed: rows.filter((row) => row.outcome === "FAILED").length,
  absent: rows.filter((row) => row.outcome === "ABSENT").length,
});

// Summary: one table per section (and the class), grade counts, and subjects.
const summaryTables = (tabulation: Tabulation, sectionId: string | null): readonly Table[] => {
  const rows = rowsFor(tabulation, sectionId);
  const groups = sectionId
    ? tabulation.sections.filter((section) => section.id === sectionId)
    : tabulation.sections;
  const overviewRow = (label: string, group: readonly TabulationRow[]): Cell[] => {
    const counts = outcomeCounts(group);
    return [label, counts.students, counts.passed, counts.failed, counts.absent, percent(counts.passed, counts.students)];
  };
  const overview: Table = {
    title: "Pass and fail",
    columns: ["Section", "Students", "Passed", "Failed", "Absent", "Pass rate"],
    rows: [
      ...groups
        .map((section) => ({ section, group: rows.filter((row) => row.sectionId === section.id) }))
        .filter((entry) => entry.group.length > 0)
        .map((entry) => overviewRow(entry.section.name, entry.group)),
      ...(sectionId ? [] : [overviewRow("Whole class", rows)]),
    ],
  };
  const grades: Table = {
    title: "Overall grades",
    columns: ["Grade", "Students", "Share"],
    rows: tabulation.grades.map((grade) => {
      const count = rows.filter((row) => row.grade === grade).length;
      return [grade, count, percent(count, rows.length)];
    }),
  };
  const top = tabulation.grades[0] ?? null;
  const subjects: Table = {
    title: "Subjects",
    columns: ["Subject", "Full marks", "Pass marks", "Sat", "Absent", "Passed", "Failed", `${top ?? "Top"} grades`, "Highest", "Average"],
    rows: tabulation.subjects.map((subject) => {
      const cells = rows.flatMap((row) => {
        const cell = row.subjects[subject.id];
        return cell ? [cell] : [];
      });
      const sat = cells.filter((cell) => !cell.isAbsent && cell.totalMarks !== null);
      const totals = sat.map((cell) => cell.totalMarks as number);
      const passed = sat.filter((cell) => (cell.gradePoint ?? 0) > 0).length;
      return [
        subject.name,
        subject.fullMarks,
        subject.passMarks,
        sat.length,
        cells.length - sat.length,
        passed,
        cells.length - passed,
        top ? cells.filter((cell) => cell.grade === top).length : null,
        totals.length > 0 ? Math.max(...totals) : null,
        totals.length > 0 ? fixed2(totals.reduce((sum, value) => sum + value, 0) / totals.length) : null,
      ];
    }),
  };
  return [overview, grades, subjects];
};

const tablesFor = (kind: ReportKind, tabulation: Tabulation, sectionId: string | null): readonly Table[] => {
  if (kind === "tabulation") return [tabulationTable(tabulation, sectionId)];
  if (kind === "merit") return [meritTable(tabulation, sectionId)];
  return summaryTables(tabulation, sectionId);
};

// The lines above every report (screen, CSV and print).
const headingLines = (kind: ReportKind, tabulation: Tabulation, sectionId: string | null): string[] => {
  const section = tabulation.sections.find((entry) => entry.id === sectionId)?.name;
  const published = tabulation.exam.status === "PUBLISHED" && tabulation.exam.publishedAt;
  return [
    tabulation.header.organizationName,
    [tabulation.header.branchName, tabulation.header.branchAddress].filter(Boolean).join(", "),
    `${reportTitles[kind]} — ${tabulation.exam.name}`,
    `Class: ${tabulation.exam.className} · Section: ${section ?? "All sections"} · Grading: ${tabulation.scaleName ?? "—"}`,
    published
      ? `Published on ${tabulation.exam.publishedAt?.slice(0, 10)}`
      : "DRAFT — these results are not published",
  ];
};

// CSV for Excel: UTF-8 with a BOM so Bangla names open correctly; every cell
// quoted; cells that look like formulas are prefixed so Excel does not run them.
const csvCell = (value: Cell): string => {
  const text = value === null ? "" : String(value);
  // Leading spaces/newlines and full-width signs are also caught, since some
  // spreadsheet apps still treat " =1+1" or "＝1+1" as a formula.
  const safe = /^[\s]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

const reportCsv = (heading: readonly string[], tables: readonly Table[]): string => {
  const lines: Cell[][] = heading.map((line) => [line]);
  for (const table of tables) {
    lines.push([], [table.title], [...table.columns], ...table.rows.map((row) => [...row]));
    if (table.note) lines.push([table.note]);
  }
  return `﻿${lines.map((line) => line.map(csvCell).join(",")).join("\r\n")}\r\n`;
};

const escapeHtml = (value: Cell): string =>
  (value === null ? "" : String(value))
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// A standalone printable page (A4 landscape), opened in a new window.
const examSignatures = ["Class teacher", "Exam controller", "Head of institution"] as const;

const reportHtml = (
  heading: readonly string[],
  tables: readonly Table[],
  signatures: readonly string[] = examSignatures,
): string => {
  const [organization, branch, ...rest] = heading;
  const body = tables
    .map(
      (table) => `<h3>${escapeHtml(table.title)}</h3>
<table><thead><tr>${table.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr></thead>
<tbody>${table.rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("\n")}</tbody></table>
${table.note ? `<p class="note">${escapeHtml(table.note)}</p>` : ""}`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(rest[0] ?? "Report")}</title>
<style>
@page { size: A4 landscape; margin: 10mm; }
body { font-family: Arial, sans-serif; font-size: 10px; color: #000; }
h1 { font-size: 16px; margin: 0; text-align: center; }
h2 { font-size: 12px; margin: 2px 0 8px; text-align: center; font-weight: normal; }
p.line { margin: 2px 0; text-align: center; }
h3 { font-size: 12px; margin: 12px 0 4px; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #444; padding: 2px 4px; text-align: left; }
th { background: #eee; }
tr { page-break-inside: avoid; }
p.note { font-style: italic; margin: 4px 0; }
.signatures { display: flex; justify-content: space-between; margin-top: 40px; }
.signatures span { border-top: 1px solid #000; padding-top: 2px; width: 25%; text-align: center; }
</style></head><body>
<h1>${escapeHtml(organization ?? "")}</h1>
<h2>${escapeHtml(branch ?? "")}</h2>
${rest.map((line) => `<p class="line">${escapeHtml(line)}</p>`).join("\n")}
${body}
<div class="signatures">${signatures.map((name) => `<span>${escapeHtml(name)}</span>`).join("")}</div>
</body></html>`;
};

const reportFileName = (kind: ReportKind, tabulation: Tabulation, sectionId: string | null): string => {
  const section = tabulation.sections.find((entry) => entry.id === sectionId)?.name ?? "all";
  return `${kind}-${tabulation.exam.className}-${section}-${tabulation.exam.name}.csv`.replace(/[\s/\\]+/g, "_");
};

export {
  csvCell,
  escapeHtml,
  headingLines,
  meritTable,
  reportCsv,
  reportFileName,
  reportHtml,
  reportTitles,
  rowsFor,
  summaryTables,
  tabulationTable,
  tablesFor,
};
export type { Cell, ReportKind, Table, Tabulation, TabulationCell, TabulationRow, TabulationSubject };
