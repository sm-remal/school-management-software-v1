// Fees and exams (Phase 8 step 7). The server decides who is withheld; these
// helpers label the state and print the admit cards (two on an A4 page).
import { taka } from "@/features/fees/types/fee.types";

// Results import the labels from here, so this file does not import results.
const escapeHtml = (value: string | number): string =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type WaiverKind = "ADMIT_CARD" | "EXAM_RESULT" | "ANNUAL_RESULT";

type DuesState = Readonly<{
  due: number;
  upToMonth: string | null;
  waiver: Readonly<{ id: string; reason: string; byName: string | null; at: string }> | null;
  withheld: boolean;
}>;

type AdmitCardStudent = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  sectionId: string | null;
  sectionName: string | null;
  hasPhoto: boolean;
  dues: DuesState;
  cardNumber: string | null;
}>;

type AdmitCardSheet = Readonly<{
  header: Readonly<{
    organizationName: string;
    branchName: string;
    branchCode: string;
    branchAddress: string | null;
    branchPhone: string | null;
  }>;
  exam: Readonly<{
    id: string;
    name: string;
    status: string;
    className: string;
    academicYearName: string;
    semesterName: string | null;
    month: string | null;
  }>;
  routine: readonly Readonly<{
    subjectName: string;
    subjectCode: string | null;
    date: string | null;
    startTime: string | null;
    endTime: string | null;
    room: string | null;
  }>[];
  students: readonly AdmitCardStudent[];
  counts: Readonly<{ students: number; clear: number; waived: number; withheld: number; issued: number }>;
}>;

type IssuedCards = AdmitCardSheet &
  Readonly<{ printed: readonly AdmitCardStudent[]; skipped: readonly AdmitCardStudent[] }>;

type WaiveInput = Readonly<{
  kind: WaiverKind;
  examId?: string;
  academicYearId?: string;
  studentId: string;
  reason: string;
}>;

// A short label for a dues state: "", "Withheld (500 taka due)" or "Waived".
const duesLabel = (dues: DuesState | null | undefined): string => {
  if (!dues || Math.round(dues.due * 100) === 0) return "";
  return dues.waiver ? "Waived" : `Withheld (${taka(dues.due)} taka due)`;
};

const hasDuesMarks = (rows: readonly Readonly<{ dues?: DuesState | null }>[]): boolean =>
  rows.some((row) => duesLabel(row.dues) !== "");

const weekday = (date: string): string =>
  new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });

const cell = (value: string | number | null | undefined): string =>
  value === null || value === undefined || value === "" ? "—" : escapeHtml(value);

// Admit cards for the printed students, two on each A4 page. Photos and the
// logo are data URLs so the page needs no requests.
const admitCardsHtml = (
  issued: IssuedCards,
  logo: string | null,
  photos: ReadonlyMap<string, string>,
): string => {
  const { header, exam } = issued;
  const contact = [header.branchAddress, header.branchPhone ? `Phone: ${header.branchPhone}` : null]
    .filter(Boolean)
    .join(" · ");
  const routineRows = issued.routine
    .map(
      (entry) =>
        `<tr><td>${cell(entry.date)}</td><td>${entry.date ? escapeHtml(weekday(entry.date)) : "—"}</td><td>${cell(
          [entry.startTime, entry.endTime].filter(Boolean).join("–"),
        )}</td><td>${cell(entry.subjectName)}${entry.subjectCode ? ` (${escapeHtml(entry.subjectCode)})` : ""}</td><td>${cell(entry.room)}</td></tr>`,
    )
    .join("");
  const card = (student: AdmitCardStudent) => {
    const photo = photos.get(student.studentId);
    return `<section class="card">
<div class="top">
${logo ? `<img class="logo" alt="" src="${escapeHtml(logo)}">` : '<span class="logo"></span>'}
<div class="title"><h1>${cell(header.organizationName)}</h1><p>${cell(header.branchName)}${contact ? ` · ${escapeHtml(contact)}` : ""}</p><h2>Admit card</h2></div>
${photo ? `<img class="photo" alt="" src="${escapeHtml(photo)}">` : '<span class="photo empty">Photo</span>'}
</div>
<table class="info">
<tr><td><b>Card no.</b> ${cell(student.cardNumber)}</td><td><b>Exam</b> ${cell(exam.name)}${exam.semesterName ? ` (${escapeHtml(exam.semesterName)})` : ""}, ${cell(exam.academicYearName)}</td></tr>
<tr><td><b>Name</b> ${cell(student.name)}</td><td><b>Student ID</b> ${cell(student.studentNumber)}</td></tr>
<tr><td><b>Class</b> ${cell(exam.className)}${student.sectionName ? ` · <b>Section</b> ${escapeHtml(student.sectionName)}` : ""}</td><td><b>Roll</b> ${cell(student.rollNumber)}</td></tr>
</table>
<table class="routine"><thead><tr><th>Date</th><th>Day</th><th>Time</th><th>Subject</th><th>Room</th></tr></thead><tbody>${routineRows}</tbody></table>
<p class="note">Bring this card to every exam.</p>
<div class="signatures"><span>Exam controller</span><span>Head of institution</span></div>
</section>`;
  };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Admit cards ${cell(exam.name)}</title>
<style>
@page { size: A4 portrait; margin: 8mm; }
body { font-family: Arial, sans-serif; font-size: 11px; color: #000; margin: 0; }
.card { height: 136mm; box-sizing: border-box; padding: 4mm; border: 1px solid #000; margin-bottom: 4mm; page-break-inside: avoid; overflow: hidden; }
.card:nth-of-type(2n) { page-break-after: always; }
.top { display: flex; align-items: center; gap: 8px; }
.logo { width: 18mm; height: 18mm; object-fit: contain; }
.title { flex: 1; text-align: center; }
.title p { margin: 1px 0; }
.photo { width: 25mm; height: 30mm; object-fit: cover; border: 1px solid #000; }
.photo.empty { display: flex; align-items: center; justify-content: center; color: #777; }
h1 { font-size: 15px; margin: 0; }
h2 { font-size: 13px; margin: 3px 0 0; text-transform: uppercase; letter-spacing: 1px; }
table { border-collapse: collapse; width: 100%; margin-top: 4px; }
.info td { padding: 2px 4px; }
.routine th, .routine td { border: 1px solid #444; padding: 2px 4px; text-align: left; }
.routine th { background: #eee; }
.note { margin: 4px 0 0; font-style: italic; }
.signatures { display: flex; justify-content: space-between; margin-top: 18px; }
.signatures span { border-top: 1px solid #000; padding-top: 2px; width: 35%; text-align: center; }
</style></head><body>
${issued.printed.map(card).join("\n")}
</body></html>`;
};

export type { AdmitCardSheet, AdmitCardStudent, DuesState, IssuedCards, WaiveInput, WaiverKind };
export { admitCardsHtml, duesLabel, hasDuesMarks };
