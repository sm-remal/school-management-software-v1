import type { PrintHeader } from "@/features/organization/client/print-header";
import { escapeHtml } from "@/features/results/types/result-report.types";
import type { MarkSheet } from "./marks.types";

// A mark sheet as a printable A4 page and as CSV (docs/MARKS.md#printing).
// It shows the entered marks only: no grades or pass/fail, which belong to
// the published result.

type SheetStats = Readonly<{
  students: number;
  entered: number;
  absent: number;
  highest: number | null;
  average: number | null;
}>;

const roleText: Readonly<Record<MarkSheet["subject"]["role"], string>> = {
  COMPULSORY: "",
  OPTIONAL: "optional subject",
  FOURTH: "4th subject",
};

const marksText = (value: number | null): string => (value === null ? "" : String(Number(value.toFixed(2))));

// Highest and average of the students who sat the exam with marks entered.
const sheetStats = (sheet: MarkSheet): SheetStats => {
  const totals = sheet.rows
    .filter((row) => row.entered && !row.isAbsent && row.totalMarks !== null)
    .map((row) => row.totalMarks as number);
  return {
    students: sheet.rows.length,
    entered: sheet.rows.filter((row) => row.entered).length,
    absent: sheet.rows.filter((row) => row.isAbsent).length,
    highest: totals.length ? Math.max(...totals) : null,
    average: totals.length ? Math.round((totals.reduce((sum, value) => sum + value, 0) / totals.length) * 100) / 100 : null,
  };
};

const statusLine = (sheet: MarkSheet): string => {
  if (sheet.status === "LOCKED") {
    return `Locked${sheet.verifiedByName ? ` by ${sheet.verifiedByName}` : ""}${sheet.lockedAt ? ` on ${sheet.lockedAt.slice(0, 10)}` : ""}`;
  }
  return sheet.status === "SUBMITTED" ? "SUBMITTED — not yet locked" : "DRAFT — marks not final";
};

const markSheetHtml = (sheet: MarkSheet, header: PrintHeader, branchName: string, printed: string): string => {
  const hasMcq = sheet.mcqFullMarks !== null;
  const stats = sheetStats(sheet);
  const role = roleText[sheet.subject.role];
  const rows = sheet.rows
    .map(
      (row) =>
        `<tr><td class="c">${escapeHtml(row.rollNumber ?? "")}</td><td>${escapeHtml(row.studentNumber)}</td><td>${escapeHtml(row.name)}</td>${
          row.isAbsent
            ? `<td class="c abs" colspan="${hasMcq ? 3 : 2}">Absent</td>`
            : `<td class="c">${marksText(row.cqMarks)}</td>${hasMcq ? `<td class="c">${marksText(row.mcqMarks)}</td>` : ""}<td class="c b">${marksText(row.totalMarks)}</td>`
        }<td>${escapeHtml(row.remarks ?? "")}</td></tr>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Mark sheet ${escapeHtml(sheet.subject.name)} ${escapeHtml(sheet.exam.className)} ${escapeHtml(sheet.section.name)}</title>
<style>
@page { size: A4 portrait; margin: 12mm; }
body { font-family: Arial, sans-serif; font-size: 11px; color: #000; margin: 0; }
.head { display: flex; align-items: center; gap: 10px; border-bottom: 1.5px solid #000; padding-bottom: 5px; margin-bottom: 8px; }
.head img { width: 16mm; height: 16mm; object-fit: contain; }
.head h1 { font-size: 16px; margin: 0; }
.head p { margin: 1px 0; }
h2 { font-size: 14px; text-align: center; letter-spacing: 1px; margin: 4px 0; }
.status { text-align: center; font-weight: bold; margin: 0 0 6px; ${sheet.status === "LOCKED" ? "" : "color: #b00000; border: 1px solid #b00000; padding: 2px;"} }
.info { width: 100%; margin-bottom: 6px; }
.info td { padding: 1px 4px; }
table.marks { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
.marks th, .marks td { border: 0.5px solid #555; padding: 3px 4px; text-align: left; }
.marks th { background: #eee; }
.c { text-align: center !important; }
.b { font-weight: bold; }
.abs { font-style: italic; color: #555; }
tr { page-break-inside: avoid; }
.stats { margin-top: 6px; }
.sign { display: flex; justify-content: space-between; margin-top: 40px; page-break-inside: avoid; }
.sign div { width: 30%; text-align: center; }
.sign span { display: block; border-top: 1px solid #000; padding-top: 2px; }
.printed { margin-top: 10px; font-size: 9px; color: #555; }
</style></head><body>
<div class="head">${header.logo ? `<img alt="" src="${escapeHtml(header.logo)}">` : ""}<div><h1>${escapeHtml(header.organizationName)}</h1><p>${escapeHtml(branchName)}</p></div></div>
<h2>MARK SHEET</h2>
<p class="status">${escapeHtml(statusLine(sheet))}</p>
<table class="info">
<tr><td><b>Exam:</b> ${escapeHtml(sheet.exam.name)}</td><td><b>Class:</b> ${escapeHtml(sheet.exam.className)}, section ${escapeHtml(sheet.section.name)}</td></tr>
<tr><td><b>Subject:</b> ${escapeHtml(sheet.subject.name)}${sheet.subject.code ? ` (${escapeHtml(sheet.subject.code)})` : ""}${role ? `, ${role}` : ""}</td><td><b>Exam date:</b> ${escapeHtml(sheet.examDate ?? "not set")}</td></tr>
<tr><td><b>Full marks:</b> ${hasMcq ? `CQ ${sheet.cqFullMarks} + MCQ ${sheet.mcqFullMarks} = ` : ""}${sheet.fullMarks}</td><td><b>Pass marks:</b> ${sheet.passMarks}</td></tr>
</table>
<table class="marks">
<thead><tr><th class="c">Roll</th><th>Student ID</th><th>Name</th><th class="c">CQ (${sheet.cqFullMarks})</th>${hasMcq ? `<th class="c">MCQ (${sheet.mcqFullMarks})</th>` : ""}<th class="c">Total (${sheet.fullMarks})</th><th>Remarks</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
<p class="stats">Students: <b>${stats.students}</b> · marks entered: <b>${stats.entered}</b> · absent: <b>${stats.absent}</b> · highest: <b>${marksText(stats.highest) || "—"}</b> · average: <b>${marksText(stats.average) || "—"}</b></p>
<div class="sign"><div><span>Subject teacher${sheet.enteredByName ? `<br>${escapeHtml(sheet.enteredByName)}` : ""}</span></div><div><span>Class teacher${sheet.section.classTeacherName ? `<br>${escapeHtml(sheet.section.classTeacherName)}` : ""}</span></div><div><span>Exam controller</span></div></div>
<p class="printed">Printed on ${escapeHtml(printed)}</p>
</body></html>`;
};

// A CSV cell; a cell that a spreadsheet would read as a formula gets a
// leading apostrophe.
const csvCell = (value: string): string => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

// UTF-8 with a byte-order mark so Excel reads Bangla names correctly.
const markSheetCsv = (sheet: MarkSheet): string => {
  const hasMcq = sheet.mcqFullMarks !== null;
  const header = ["Roll", "Student ID", "Name", `CQ (${sheet.cqFullMarks})`, ...(hasMcq ? [`MCQ (${sheet.mcqFullMarks})`] : []), `Total (${sheet.fullMarks})`, "Absent", "Remarks"];
  const lines = sheet.rows.map((row) => [
    row.rollNumber ?? "",
    row.studentNumber,
    row.name,
    row.isAbsent ? "" : marksText(row.cqMarks),
    ...(hasMcq ? [row.isAbsent ? "" : marksText(row.mcqMarks)] : []),
    row.isAbsent ? "" : marksText(row.totalMarks),
    row.isAbsent ? "Yes" : "",
    row.remarks ?? "",
  ]);
  return `﻿${[header, ...lines].map((line) => line.map(csvCell).join(",")).join("\r\n")}\r\n`;
};

const markSheetFileName = (sheet: MarkSheet): string =>
  `marks-${sheet.exam.name}-${sheet.exam.className}-${sheet.section.name}-${sheet.subject.code ?? sheet.subject.name}.csv`.replace(
    /[\s/\\]+/g,
    "_",
  );

export { markSheetCsv, markSheetFileName, markSheetHtml, sheetStats };
export type { SheetStats };
