import type { PrintHeader } from "@/features/organization/client/print-header";
import { escapeHtml } from "@/features/results/types/result-report.types";
import { type DayMark, formatPercentage, markStyles, type MonthlyReport } from "./attendance-report.types";

// The monthly attendance register as a printable A4 landscape page, like the
// paper register (docs/ATTENDANCE.md#printing-the-monthly-register).

const weekdayLetters = ["S", "M", "T", "W", "T", "F", "S"];

const monthLabel = (month: string): string =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00.000Z`),
  );

const shortDate = (date: string): string =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00.000Z`),
  );

const markCell = (mark: DayMark): string => {
  if (mark === "HOLIDAY") return '<td class="h"></td>';
  const className =
    mark === "ABSENT" ? "a" : mark === "APPROVED_LEAVE" ? "lv i" : mark === "LEAVE" ? "lv" : mark === "NOT_ENROLLED" ? "ne" : "";
  return `<td${className ? ` class="${className}"` : ""}>${escapeHtml(markStyles[mark].code)}</td>`;
};

// Holidays of the month, one line per name with its dates.
const holidayLines = (report: MonthlyReport): string[] => {
  const byName = new Map<string, string[]>();
  for (const day of report.days) {
    if (day.holiday) byName.set(day.holiday, [...(byName.get(day.holiday) ?? []), day.date]);
  }
  return [...byName].map(([name, dates]) => `${escapeHtml(name)}: ${dates.map(shortDate).join(", ")}`);
};

const registerHtml = (
  report: MonthlyReport,
  header: PrintHeader,
  branchName: string,
  printed: string,
): string => {
  const dayHeads = report.days
    .map(
      (day) =>
        `<th class="d${day.isSchoolDay ? "" : " h"}"${day.holiday ? ` title="${escapeHtml(day.holiday)}"` : ""}>${Number(
          day.date.slice(8, 10),
        )}<br><span>${weekdayLetters[day.weekday] ?? ""}</span></th>`,
    )
    .join("");
  const rows = report.students
    .map(
      (student) => `<tr><td class="r">${escapeHtml(student.rollNumber ?? "")}</td><td class="n">${escapeHtml(student.fullName)}</td>${student.marks
        .map(markCell)
        .join("")}<td class="t">${student.present}</td><td class="t">${student.late}</td><td class="t">${student.absent}</td><td class="t">${student.leave}</td><td class="t">${escapeHtml(
        formatPercentage(student.percentage),
      )}</td></tr>`,
    )
    .join("\n");
  const totals = report.totals;
  const holidays = holidayLines(report);
  const legend = (["PRESENT", "LATE", "ABSENT", "LEAVE", "APPROVED_LEAVE", "UNMARKED", "NOT_ENROLLED"] as const)
    .map((mark) => `<b>${escapeHtml(markStyles[mark].code)}</b> ${escapeHtml(markStyles[mark].label)}`)
    .join(" · ");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Attendance ${escapeHtml(report.section.className)} ${escapeHtml(report.section.name)} ${escapeHtml(report.month)}</title>
<style>
@page { size: A4 landscape; margin: 8mm; }
body { font-family: Arial, sans-serif; font-size: 9px; color: #000; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.head { display: flex; align-items: center; gap: 10px; border-bottom: 1.5px solid #000; padding-bottom: 4px; margin-bottom: 6px; }
.head img { width: 14mm; height: 14mm; object-fit: contain; }
.head h1 { font-size: 14px; margin: 0; }
.head p { margin: 1px 0; font-size: 10px; }
.meta { display: flex; justify-content: space-between; font-size: 10px; margin-bottom: 4px; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
thead { display: table-header-group; }
th, td { border: 0.5px solid #666; padding: 1px 0; text-align: center; overflow: hidden; white-space: nowrap; }
th { background: #eee; font-weight: bold; }
th.d span { font-weight: normal; font-size: 7px; }
th.r, td.r { width: 7mm; }
th.n, td.n { width: 42mm; text-align: left; padding-left: 2px; text-overflow: ellipsis; }
th.t, td.t { width: 8mm; font-weight: bold; }
.h { background: #d9d9d9; }
.a { color: #b00000; font-weight: bold; }
.lv { color: #1d4ed8; }
.i { font-style: italic; }
.ne { color: #888; }
tr { page-break-inside: avoid; }
tfoot td { font-weight: bold; background: #f3f3f3; }
.notes { margin-top: 5px; font-size: 9px; line-height: 1.4; }
.sign { display: flex; justify-content: space-between; margin-top: 28px; page-break-inside: avoid; }
.sign span { border-top: 1px solid #000; width: 30%; text-align: center; padding-top: 2px; font-size: 10px; }
</style></head><body>
<div class="head">${header.logo ? `<img alt="" src="${escapeHtml(header.logo)}">` : ""}<div><h1>${escapeHtml(header.organizationName)}</h1><p>${escapeHtml(branchName)} · Monthly attendance register</p></div></div>
<div class="meta"><span><b>${escapeHtml(report.section.className)}</b>, section <b>${escapeHtml(report.section.name)}</b> · ${escapeHtml(report.section.academicYear)}</span><span><b>${escapeHtml(monthLabel(report.month))}</b> · ${report.schoolDays} school day(s) · ${report.students.length} student(s)</span></div>
<table>
<thead><tr><th class="r">Roll</th><th class="n">Name</th>${dayHeads}<th class="t">P</th><th class="t">L</th><th class="t">A</th><th class="t">Lv</th><th class="t">%</th></tr></thead>
<tbody>
${rows}
</tbody>
<tfoot><tr><td class="r"></td><td class="n">Section total</td>${report.days.map(() => "<td></td>").join("")}<td class="t">${totals.present}</td><td class="t">${totals.late}</td><td class="t">${totals.absent}</td><td class="t">${totals.leave}</td><td class="t">${escapeHtml(formatPercentage(totals.percentage))}</td></tr></tfoot>
</table>
<div class="notes">${legend} · grey: holiday. Attendance % = (P + L) ÷ (P + L + A); leave and unmarked days are not counted.${
    totals.unmarked > 0 ? ` <b>${totals.unmarked} mark(s) not entered.</b>` : ""
  }${holidays.length > 0 ? `<br>Holidays: ${holidays.join("; ")}` : ""}<br>Printed on ${escapeHtml(printed)}</div>
<div class="sign"><span>Class teacher</span><span>Head of institution</span></div>
</body></html>`;
};

export { monthLabel, registerHtml };
