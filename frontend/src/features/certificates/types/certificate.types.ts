// Testimonial, studentship and transcript certificates (approved 2026-12-01).
// The server checks every rule; these helpers only shape the screen and the
// printed page.

import { escapeHtml } from "@/features/results/types/result-report.types";
import { longDate } from "@/features/transfers/types/transfer.types";
import { transcriptHtml } from "./transcript.types";

type CertificateKind = "TESTIMONIAL" | "STUDENTSHIP" | "TRANSCRIPT";
type Gender = "MALE" | "FEMALE" | "OTHER" | null;

type ExamDetails = Readonly<{
  name: string;
  board: string | null;
  year: string;
  roll: string | null;
  registrationNo: string | null;
  result: string | null;
}>;

type TranscriptSubject = Readonly<{
  name: string;
  code: string;
  isFourth: boolean;
  weightedMarks: number;
  grade: string;
  gradePoint: number;
  failed: boolean;
}>;

type TranscriptYear = Readonly<{
  academicYearName: string;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
  totalMarks: number;
  gpa: number;
  grade: string;
  outcome: string;
  classRank: number | null;
  classStudents: number;
  subjects: readonly TranscriptSubject[];
}>;

type Transcript = Readonly<{
  years: readonly TranscriptYear[];
  bands: readonly Readonly<{ grade: string; minPercent: number; maxPercent: number; gradePoint: number }>[];
}>;

type CertificateSnapshot = Readonly<{
  kind: CertificateKind;
  documentNo: string;
  verificationCode: string;
  issueDate: string;
  organizationName: string;
  branchName: string;
  branchAddress: string | null;
  branchPhone: string | null;
  studentNumber: string;
  fullName: string;
  // Older certificates do not have these two.
  fullNameBn?: string | null;
  gender: Gender;
  fatherName: string | null;
  motherName: string | null;
  dateOfBirth: string | null;
  academicYearName: string;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
  studyFrom: string;
  // Null while the student still studies here.
  studyTo: string | null;
  conduct: string;
  purpose: string | null;
  exam: ExamDetails | null;
  transcript?: Transcript | null;
}>;

type CertificateView = Readonly<{
  id: string;
  documentNo: string;
  kind: CertificateKind;
  student: Readonly<{ id: string; studentNumber: string; fullName: string }>;
  issueDate: string;
  issuerName: string | null;
  printCount: number;
  cancelled: Readonly<{ at: string; reason: string }> | null;
  snapshot: CertificateSnapshot;
}>;

type CertificateCheck = Readonly<{
  student: Readonly<{
    id: string;
    studentNumber: string;
    fullName: string;
    status: string;
    className: string | null;
    sectionName: string | null;
    rollNumber: string | null;
    academicYearName: string | null;
  }>;
  dues: number;
  transcriptYears: readonly Readonly<{ academicYearId: string; academicYearName: string; className: string }>[];
  blocked: Readonly<Record<CertificateKind, string | null>>;
}>;

const kindLabels: Readonly<Record<CertificateKind, string>> = {
  TESTIMONIAL: "Testimonial",
  STUDENTSHIP: "Studentship certificate",
  TRANSCRIPT: "Transcript",
};

// Words that follow the student's gender; "the student" when it is not known.
const words = (gender: Gender) =>
  gender === "MALE"
    ? { he: "he", his: "his", him: "him", child: "son" }
    : gender === "FEMALE"
      ? { he: "she", his: "her", him: "her", child: "daughter" }
      : { he: "the student", his: "the student's", him: "the student", child: "child" };

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const certificateText = (c: CertificateSnapshot): readonly string[] => {
  const w = words(c.gender);
  const parents = [c.fatherName, c.motherName].filter((name): name is string => Boolean(name?.trim()));
  const parentText = parents.length > 0 ? `, ${w.child} of ${parents.map(escapeHtml).join(" and ")}` : "";
  const place = [
    escapeHtml(c.className),
    c.sectionName ? `section ${escapeHtml(c.sectionName)}` : null,
    c.rollNumber ? `roll ${escapeHtml(c.rollNumber)}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  const who = `This is to certify that <b>${escapeHtml(c.fullName)}</b>${parentText}, Student ID ${escapeHtml(c.studentNumber)}`;
  const birth = c.dateOfBirth
    ? `${capital(w.his)} date of birth, as recorded in our admission register, is ${escapeHtml(longDate(c.dateOfBirth))}.`
    : null;
  const conduct = escapeHtml(c.conduct.trim().toLowerCase() || "good");
  const purpose = c.purpose ? `This certificate is issued on request for ${escapeHtml(c.purpose)}.` : null;

  if (c.kind === "STUDENTSHIP") {
    return [
      `${who}, is a regular student of ${place} in the academic year ${escapeHtml(c.academicYearName)} at this institution. ${capital(w.he)} has been studying here since ${escapeHtml(longDate(c.studyFrom))}.`,
      [birth, `${capital(w.his)} conduct and character are ${conduct}.`].filter(Boolean).join(" "),
      [purpose, `I wish ${w.him} every success.`].filter(Boolean).join(" "),
    ];
  }

  const studied = c.studyTo
    ? `was a student of this institution from ${escapeHtml(longDate(c.studyFrom))} to ${escapeHtml(longDate(c.studyTo))}. ${capital(w.he)} last studied in ${place} in the academic year ${escapeHtml(c.academicYearName)}.`
    : `has been a student of this institution since ${escapeHtml(longDate(c.studyFrom))}. ${capital(w.he)} now studies in ${place} in the academic year ${escapeHtml(c.academicYearName)}.`;
  const exam = c.exam
    ? `${capital(w.he)} passed the ${escapeHtml(c.exam.name)} examination held in ${escapeHtml(c.exam.year)}${c.exam.board ? ` under the ${escapeHtml(c.exam.board)}` : ""}${c.exam.roll ? `, roll no. ${escapeHtml(c.exam.roll)}` : ""}${c.exam.registrationNo ? `, registration no. ${escapeHtml(c.exam.registrationNo)}` : ""}${c.exam.result ? `, and obtained ${escapeHtml(c.exam.result)}` : ""}.`
    : null;
  return [
    [`${who}, ${studied}`, exam].filter(Boolean).join(" "),
    [
      birth,
      `To the best of my knowledge, ${w.he} did not take part in any activity against the state or against discipline while at this institution. ${capital(w.his)} conduct and character ${c.studyTo ? "were" : "are"} ${conduct}.`,
    ]
      .filter(Boolean)
      .join(" "),
    [purpose, `I wish ${w.him} every success in life.`].filter(Boolean).join(" "),
  ];
};

// The verification line at the bottom of a certificate, with the QR code when
// there is one.
const verifyFooter = (c: CertificateSnapshot, qr: string | null, what: string): string =>
  qr
    ? `<div class="qr">${qr}<span>Verification code: <b>${escapeHtml(c.verificationCode)}</b> · ${escapeHtml(c.documentNo)}<br>Scan to check this ${what}.</span></div>`
    : `<p class="verify">Verification code: <b>${escapeHtml(c.verificationCode)}</b> · ${escapeHtml(c.documentNo)}</p>`;

// The certificate as a printable A4 page. A later print says "Duplicate copy".
// qr is an inline SVG pointing to the public /verify page, when one is set up.
const certificateHtml = (c: CertificateSnapshot, duplicate: boolean, qr: string | null = null): string =>
  c.kind === "TRANSCRIPT" ? transcriptHtml(c, duplicate, verifyFooter(c, qr, "transcript")) : letterHtml(c, duplicate, qr);

const letterHtml = (c: CertificateSnapshot, duplicate: boolean, qr: string | null): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(c.documentNo)}</title>
<style>
@page { size: A4; margin: 18mm; }
body { font-family: "Times New Roman", serif; font-size: 14px; color: #000; }
.head { text-align: center; border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 14px; }
.head h1 { font-size: 22px; margin: 0; }
.head p { margin: 2px 0; }
h2 { text-align: center; font-size: 18px; letter-spacing: 2px; margin: 18px 0 4px; text-decoration: underline; }
.meta { display: flex; justify-content: space-between; margin: 10px 0 18px; }
.copy { text-align: center; font-weight: bold; color: #900; margin: 0; }
p.body { margin: 0 0 14px; line-height: 1.8; text-align: justify; text-indent: 32px; }
.sign { display: flex; justify-content: space-between; margin-top: 90px; }
.sign span { border-top: 1px solid #000; width: 36%; text-align: center; padding-top: 3px; }
.verify { margin-top: 40px; font-size: 11px; color: #444; text-align: center; }
.qr { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 40px; font-size: 11px; color: #444; }
.qr svg { width: 22mm; height: 22mm; }
</style></head><body>
<div class="head"><h1>${escapeHtml(c.organizationName)}</h1><p>${escapeHtml(c.branchName)}${c.branchAddress ? `, ${escapeHtml(c.branchAddress)}` : ""}</p>${c.branchPhone ? `<p>Phone: ${escapeHtml(c.branchPhone)}</p>` : ""}</div>
<div class="meta"><span>No.: <b>${escapeHtml(c.documentNo)}</b></span><span>Date: <b>${escapeHtml(longDate(c.issueDate))}</b></span></div>
<h2>${c.kind === "TESTIMONIAL" ? "TESTIMONIAL" : "STUDENTSHIP CERTIFICATE"}</h2>
${duplicate ? '<p class="copy">Duplicate copy</p>' : ""}
<div style="margin-top: 20px">${certificateText(c)
  .map((paragraph) => `<p class="body">${paragraph}</p>`)
  .join("")}</div>
<div class="sign"><span>Prepared by</span><span>Head of institution</span></div>
${verifyFooter(c, qr, "certificate")}
</body></html>`;

export type {
  CertificateCheck,
  CertificateKind,
  CertificateSnapshot,
  CertificateView,
  ExamDetails,
  Gender,
  Transcript,
  TranscriptSubject,
  TranscriptYear,
};
export { certificateHtml, certificateText, kindLabels };
