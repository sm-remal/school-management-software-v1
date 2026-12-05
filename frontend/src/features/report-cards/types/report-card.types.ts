// Report cards (Phase 7 step 7 part 5). The backend gives the published annual
// result of each student; these helpers turn it into printable A4 pages
// (English, logo, three signatures).
import type { AnnualRow, AnnualSheet, ConductGrade } from "@/features/annual-results/types/annual-result.types";
import { promotionLabels, termLabel } from "@/features/annual-results/types/annual-result.types";
import { gradeLabels } from "@/features/conduct/types/conduct.types";
import { escapeHtml } from "@/features/results/types/result-report.types";
import { outcomeLabels } from "@/features/results/types/result.types";

type ReportCard = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  section: Readonly<{ id: string; name: string; classTeacherName: string | null }> | null;
  fatherName: string | null;
  motherName: string | null;
  dateOfBirth: string | null;
  subjects: AnnualRow["subjects"];
  totalMarks: number;
  gpa: number;
  grade: string;
  outcome: AnnualRow["outcome"];
  classRank: number | null;
  sectionRank: number | null;
  classStudents: number;
  sectionStudents: number | null;
  attendancePercent: number | null;
  attendanceMarks: number | null;
  conduct: readonly Readonly<{ grade: ConductGrade | null; remarks: string | null }>[];
  promotion: AnnualRow["promotion"];
}>;

type ReportCards = Readonly<{
  header: AnnualSheet["header"] & Readonly<{ phone: string | null; email: string | null }>;
  class: AnnualSheet["class"];
  academicYear: AnnualSheet["academicYear"];
  terms: readonly Readonly<{ semesterName: string; weight: number; examName: string | null }>[];
  publishedAt: string | null;
  scaleName: string | null;
  bands: readonly Readonly<{ grade: string; minPercent: number; maxPercent: number; gradePoint: number }>[];
  subjects: AnnualSheet["subjects"];
  cards: readonly ReportCard[];
  // Chosen students whose result is withheld for unpaid fees (Phase 8 step 7).
  withheld: readonly Readonly<{
    studentId: string;
    name: string;
    studentNumber: string;
    rollNumber: string | null;
    due: number;
  }>[];
}>;

const text =(value: string | number | null | undefined): string =>
  value === null || value === undefined || value === "" ? "—" : escapeHtml(value);

// "3rd of 45" for a merit position; "—" without one.
const ordinal = (value: number): string => {
  const tens = value % 100;
  if (tens >= 11 && tens <= 13) return `${value}th`;
  const suffix = { 1: "st", 2: "nd", 3: "rd" }[value % 10] ?? "th";
  return `${value}${suffix}`;
};
const positionText = (rank: number | null, of: number | null): string =>
  rank === null ? "—" : of ? `${ordinal(rank)} of ${of}` : ordinal(rank);

const attendanceText = (card: ReportCard): string =>
  card.attendancePercent === null ? "—" : `${card.attendancePercent}% (${card.attendanceMarks} out of 5)`;

const promotionText = (card: ReportCard): string => {
  const label = promotionLabels[card.promotion.status];
  const decision = card.promotion.decision;
  return decision ? `${label} — allowed by the head of institution: ${decision.reason}` : label;
};

const cardHtml = (data: ReportCards, card: ReportCard, logo: string | null): string => {
  const subjectName = new Map(data.subjects.map((subject) => [subject.id, subject]));
  const contact = [data.header.branchAddress, data.header.phone ? `Phone: ${data.header.phone}` : null, data.header.email]
    .filter(Boolean)
    .join(" · ");
  const subjectRows = card.subjects
    .map((cell) => {
      const info = subjectName.get(cell.subjectId);
      return `<tr${cell.failed ? ' class="failed"' : ""}><td>${text(info?.name ?? "—")}${cell.isFourth ? " (4th subject)" : ""}</td><td>${text(info?.code)}</td>${cell.terms
        .map((term) => `<td class="num">${escapeHtml(termLabel(term))}</td>`)
        .join(
          "",
        )}<td class="num">${cell.weightedMarks.toFixed(2)}</td><td class="num">${text(cell.grade)}</td><td class="num">${cell.gradePoint.toFixed(2)}</td></tr>`;
    })
    .join("\n");
  const conductRows = data.terms
    .map((term, index) => {
      const entry = card.conduct[index];
      const grade = entry?.grade ? `${entry.grade} — ${gradeLabels[entry.grade]}` : null;
      return `<tr><td>${text(term.semesterName)}</td><td>${text(grade)}</td><td>${text(entry?.remarks)}</td></tr>`;
    })
    .join("\n");
  const bands = data.bands
    .map(
      (band) =>
        `<td>${escapeHtml(band.grade)}<br>${band.minPercent}–${Math.floor(band.maxPercent)}%<br>${band.gradePoint.toFixed(2)}</td>`,
    )
    .join("");
  return `<section class="card">
<header>
${logo ? `<img class="logo" alt="" src="${escapeHtml(logo)}">` : ""}
<div class="title">
<h1>${text(data.header.organizationName)}</h1>
<p>${text(data.header.branchName)}${contact ? ` · ${escapeHtml(contact)}` : ""}</p>
<h2>Annual Report Card — ${text(data.academicYear.name)}</h2>
</div>
</header>
<table class="info">
<tr><th>Student</th><td>${text(card.name)}</td><th>Student ID</th><td>${text(card.studentNumber)}</td></tr>
<tr><th>Father's name</th><td>${text(card.fatherName)}</td><th>Class</th><td>${text(data.class.name)}</td></tr>
<tr><th>Mother's name</th><td>${text(card.motherName)}</td><th>Section / Roll</th><td>${text(card.section?.name)} / ${text(card.rollNumber)}</td></tr>
<tr><th>Date of birth</th><td>${text(card.dateOfBirth)}</td><th>Class teacher</th><td>${text(card.section?.classTeacherName)}</td></tr>
</table>
<table class="marks">
<thead><tr><th>Subject</th><th>Code</th>${data.terms
    .map((term) => `<th class="num">${text(term.semesterName)}<br>(${term.weight}%)</th>`)
    .join("")}<th class="num">Weighted marks</th><th class="num">Grade</th><th class="num">Grade point</th></tr></thead>
<tbody>${subjectRows}</tbody>
</table>
<table class="summary">
<tr><th>Total marks</th><td>${card.totalMarks.toFixed(2)}</td><th>GPA</th><td><strong>${card.gpa.toFixed(2)}</strong> (${text(card.grade)})</td><th>Result</th><td><strong>${escapeHtml(outcomeLabels[card.outcome])}</strong></td></tr>
<tr><th>Class merit</th><td>${escapeHtml(positionText(card.classRank, card.classStudents))}</td><th>Section merit</th><td>${escapeHtml(positionText(card.sectionRank, card.sectionStudents))}</td><th>Attendance</th><td>${escapeHtml(attendanceText(card))}</td></tr>
<tr><th>Promotion</th><td colspan="5"><strong>${escapeHtml(promotionText(card))}</strong></td></tr>
</table>
<table class="conduct">
<thead><tr><th>Semester</th><th>Conduct</th><th>Class teacher's remarks</th></tr></thead>
<tbody>${conductRows}</tbody>
</table>
${bands ? `<table class="bands"><tr><th>Grading${data.scaleName ? `<br>${escapeHtml(data.scaleName)}` : ""}</th>${bands}</tr></table>` : ""}
<p class="note">Semester columns show the percentage of each Semester Final exam's full marks ("Abs" means absent). Weighted marks = ${data.terms
    .map((term) => `${escapeHtml(term.semesterName)} ${term.weight}%`)
    .join(
      " + ",
    )}. A subject needs 33% to pass. Attendance and conduct are not part of the GPA.${data.publishedAt ? ` Published on ${escapeHtml(data.publishedAt.slice(0, 10))}.` : ""}</p>
<div class="signatures">
<span>Class teacher${card.section?.classTeacherName ? `<br><small>${escapeHtml(card.section.classTeacherName)}</small>` : ""}</span>
<span>Exam controller</span>
<span>Head of institution</span>
</div>
</section>`;
};

// A standalone printable page: one A4 portrait card per student.
const reportCardHtml = (data: ReportCards, logo: string | null): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Report cards — ${text(data.class.name)} — ${text(data.academicYear.name)}</title>
<style>
@page { size: A4 portrait; margin: 12mm; }
* { box-sizing: border-box; }
body { font-family: Arial, sans-serif; font-size: 11px; color: #000; margin: 0; }
.card { page-break-after: always; break-after: page; min-height: 270mm; display: flex; flex-direction: column; }
.card:last-child { page-break-after: auto; break-after: auto; }
header { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 8px; }
.logo { width: 64px; height: 64px; object-fit: contain; }
.title { flex: 1; text-align: center; }
h1 { font-size: 18px; margin: 0; }
h2 { font-size: 14px; margin: 4px 0 0; letter-spacing: 1px; text-transform: uppercase; }
header p { margin: 2px 0; }
table { border-collapse: collapse; width: 100%; margin-bottom: 8px; }
th, td { border: 1px solid #444; padding: 3px 5px; text-align: left; vertical-align: top; }
th { background: #eee; font-weight: bold; }
.num { text-align: center; }
tr.failed td { font-weight: bold; text-decoration: underline; }
.bands td, .bands th { text-align: center; font-size: 9px; }
.note { font-size: 9px; font-style: italic; margin: 2px 0 0; }
.signatures { display: flex; justify-content: space-between; margin-top: auto; padding-top: 50px; }
.signatures span { border-top: 1px solid #000; padding-top: 3px; width: 28%; text-align: center; }
</style></head><body>
${data.cards.map((card) => cardHtml(data, card, logo)).join("\n")}
</body></html>`;

export type { ReportCard, ReportCards };
export { ordinal, positionText, promotionText, reportCardHtml };
