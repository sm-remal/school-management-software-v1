import { escapeHtml } from "@/features/results/types/result-report.types";
import { longDate } from "@/features/transfers/types/transfer.types";
import type { CertificateSnapshot, TranscriptYear } from "./certificate.types";

// The transcript as printable A4 pages: the student's published annual
// results, one block per year (docs/CERTIFICATES.md#transcript).

const outcomeLabels: Readonly<Record<string, string>> = {
  PASSED: "Passed",
  FAILED: "Failed",
  ABSENT: "Absent",
  INCOMPLETE: "Incomplete",
};

// 1 → "1st", 2 → "2nd", 11 → "11th", 23 → "23rd"
const ordinal = (value: number): string => {
  const teen = value % 100;
  const suffix = teen >= 11 && teen <= 13 ? "th" : (["th", "st", "nd", "rd"][value % 10] ?? "th");
  return `${value}${suffix}`;
};

const marks = (value: number): string => value.toFixed(2);
// Grading scale limits: 80, 79.99.
const limit = (value: number): string => String(Number(value.toFixed(2)));

const yearBlock = (year: TranscriptYear): string => {
  const place = [
    escapeHtml(year.className),
    year.sectionName ? `section ${escapeHtml(year.sectionName)}` : null,
    year.rollNumber ? `roll ${escapeHtml(year.rollNumber)}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  const rows = year.subjects
    .map(
      (subject) => `<tr${subject.failed ? ' class="failed"' : ""}><td>${escapeHtml(subject.code)}</td><td>${escapeHtml(subject.name)}${
        subject.isFourth ? " <i>(4th subject)</i>" : ""
      }</td><td class="num">${marks(subject.weightedMarks)}</td><td class="num">${escapeHtml(subject.grade)}</td><td class="num">${subject.gradePoint.toFixed(2)}</td></tr>`,
    )
    .join("");
  const merit = year.classRank ? `${ordinal(year.classRank)} of ${year.classStudents}` : "—";
  return `<section class="year">
<h3>Academic year ${escapeHtml(year.academicYearName)} · ${place}</h3>
<table class="marks"><thead><tr><th>Code</th><th>Subject</th><th class="num">Marks (of 100)</th><th class="num">Grade</th><th class="num">Grade point</th></tr></thead>
<tbody>${rows}</tbody></table>
<table class="summary"><tr><td>Total marks <b>${marks(year.totalMarks)}</b></td><td>GPA <b>${year.gpa.toFixed(2)}</b></td><td>Grade <b>${escapeHtml(year.grade)}</b></td><td>Result <b>${escapeHtml(outcomeLabels[year.outcome] ?? year.outcome)}</b></td><td>Class merit <b>${merit}</b></td></tr></table>
</section>`;
};

const transcriptHtml = (c: CertificateSnapshot, duplicate: boolean, footer: string): string => {
  const years = c.transcript?.years ?? [];
  const bands = c.transcript?.bands ?? [];
  const info: [string, string][] = [
    ["Name", `${escapeHtml(c.fullName)}${c.fullNameBn ? ` (${escapeHtml(c.fullNameBn)})` : ""}`],
    ["Student ID", escapeHtml(c.studentNumber)],
    ["Father's name", c.fatherName ? escapeHtml(c.fatherName) : "—"],
    ["Mother's name", c.motherName ? escapeHtml(c.motherName) : "—"],
    ["Date of birth", c.dateOfBirth ? escapeHtml(longDate(c.dateOfBirth)) : "—"],
    ["Studying since", c.studyFrom ? escapeHtml(longDate(c.studyFrom)) : "—"],
  ];
  const scale =
    bands.length > 0
      ? `<table class="scale"><thead><tr><th>Marks</th>${bands.map((band) => `<th>${limit(band.minPercent)}–${limit(band.maxPercent)}</th>`).join("")}</tr></thead>
<tbody><tr><td>Grade</td>${bands.map((band) => `<td>${escapeHtml(band.grade)}</td>`).join("")}</tr>
<tr><td>Grade point</td>${bands.map((band) => `<td>${band.gradePoint.toFixed(2)}</td>`).join("")}</tr></tbody></table>`
      : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(c.documentNo)}</title>
<style>
@page { size: A4; margin: 14mm; }
body { font-family: "Times New Roman", serif; font-size: 12px; color: #000; }
.head { text-align: center; border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 10px; }
.head h1 { font-size: 20px; margin: 0; }
.head p { margin: 2px 0; }
h2 { text-align: center; font-size: 16px; letter-spacing: 2px; margin: 10px 0 4px; text-decoration: underline; }
h3 { font-size: 13px; margin: 0 0 4px; }
.meta { display: flex; justify-content: space-between; margin: 8px 0 10px; }
.copy { text-align: center; font-weight: bold; color: #900; margin: 0; }
table { width: 100%; border-collapse: collapse; }
.info td { padding: 2px 4px; }
.info td.label { width: 22%; font-weight: bold; }
.year { margin-top: 12px; page-break-inside: avoid; }
.marks th, .marks td, .scale th, .scale td { border: 1px solid #555; padding: 3px 5px; text-align: left; }
.marks th, .scale th { background: #eee; }
.num { text-align: center !important; width: 13%; }
.failed td { font-weight: bold; }
.summary td { padding: 4px 5px; border: 1px solid #555; border-top: none; }
.scale { margin-top: 14px; font-size: 11px; page-break-inside: avoid; }
.scale td, .scale th { text-align: center; }
.note { font-size: 11px; margin: 8px 0 0; }
.sign { display: flex; justify-content: space-between; margin-top: 60px; page-break-inside: avoid; }
.sign span { border-top: 1px solid #000; width: 28%; text-align: center; padding-top: 3px; }
.verify { margin-top: 24px; font-size: 11px; color: #444; text-align: center; }
.qr { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 24px; font-size: 11px; color: #444; }
.qr svg { width: 22mm; height: 22mm; }
</style></head><body>
<div class="head"><h1>${escapeHtml(c.organizationName)}</h1><p>${escapeHtml(c.branchName)}${c.branchAddress ? `, ${escapeHtml(c.branchAddress)}` : ""}</p>${c.branchPhone ? `<p>Phone: ${escapeHtml(c.branchPhone)}</p>` : ""}</div>
<h2>ACADEMIC TRANSCRIPT</h2>
${duplicate ? '<p class="copy">Duplicate copy</p>' : ""}
<div class="meta"><span>No.: <b>${escapeHtml(c.documentNo)}</b></span><span>Date: <b>${escapeHtml(longDate(c.issueDate))}</b></span></div>
<table class="info">${info.map(([label, value]) => `<tr><td class="label">${escapeHtml(label)}</td><td>${value}</td></tr>`).join("")}</table>
${years.map(yearBlock).join("\n")}
${scale}
<p class="note">Marks are the weighted annual marks out of 100: 1st semester final 25%, 2nd semester final 25%, final examination 50%. The pass mark is 33 in each subject. A grade point above 2.00 in the 4th subject is added to the GPA, which is at most 5.00. Only published annual results are shown.${c.purpose ? ` Issued on request for ${escapeHtml(c.purpose)}.` : ""}</p>
<div class="sign"><span>Prepared by</span><span>Exam controller</span><span>Head of institution</span></div>
${footer}
</body></html>`;
};

export { ordinal, transcriptHtml };
