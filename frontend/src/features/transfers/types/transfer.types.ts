// Transfers and Transfer Certificates (client decision 30, 2026-11-25). The
// server checks every rule; these helpers only shape the screen and the TC.

import { escapeHtml } from "@/features/results/types/result-report.types";

type TcKind = "LEAVING" | "TRANSFER";
type TransferStatus = "REQUESTED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "COMPLETED" | "CANCELLED";

type TcSnapshot = Readonly<{
  kind: TcKind;
  documentNo: string;
  issueDate: string;
  organizationName: string;
  branchName: string;
  branchAddress: string | null;
  branchPhone: string | null;
  studentNumber: string;
  admissionNo: string | null;
  admissionDate: string | null;
  fullName: string;
  fullNameBn: string | null;
  fatherName: string | null;
  motherName: string | null;
  dateOfBirth: string | null;
  academicYearName: string;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
  leavingDate: string;
  reason: string;
  conduct: string;
  toBranchName: string | null;
}>;

type TransferView = Readonly<{
  id: string;
  student: Readonly<{ id: string; studentNumber: string; fullName: string }>;
  fromBranch: Readonly<{ id: string; name: string }>;
  toBranch: Readonly<{ id: string; name: string }>;
  status: TransferStatus;
  effectiveDate: string | null;
  reason: string | null;
  requestedAt: string;
  requestedByName: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  tc: Readonly<{ id: string; documentNo: string }> | null;
  completedAt: string | null;
  toStudentNumber: string | null;
  closedAt: string | null;
  closedByName: string | null;
  closedReason: string | null;
}>;

type CertificateView = Readonly<{
  id: string;
  documentNo: string;
  kind: TcKind;
  student: Readonly<{ id: string; studentNumber: string; fullName: string }>;
  issueDate: string;
  issuerName: string | null;
  printCount: number;
  cancelled: Readonly<{ at: string; reason: string }> | null;
  snapshot: TcSnapshot;
}>;

type StudentCheck = Readonly<{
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
  openTransfer: TransferView | null;
  branches: readonly Readonly<{ id: string; name: string }>[];
}>;

const statusLabels: Readonly<Record<TransferStatus, string>> = {
  REQUESTED: "Requested",
  UNDER_REVIEW: "Under review",
  APPROVED: "TC issued, waiting for the new branch",
  REJECTED: "Rejected by the new branch",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

const kindLabels: Readonly<Record<TcKind, string>> = {
  LEAVING: "Leaving the institution",
  TRANSFER: "Transfer to another branch",
};

const blank = (value: string | null | undefined): string => escapeHtml(value && value.trim() ? value : "—");

// "5 March 2027".
const longDate = (value: string | null): string => {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00.000Z`);
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};

// The TC as a printable A4 page. A later print says "Duplicate copy".
// qr is an inline SVG pointing to the public /verify page, when one is set up.
const tcHtml = (tc: TcSnapshot, duplicate: boolean, qr: string | null = null): string => {
  const rows: [string, string][] = [
    ["Student's name", blank(tc.fullName) + (tc.fullNameBn ? ` (${escapeHtml(tc.fullNameBn)})` : "")],
    ["Father's name", blank(tc.fatherName)],
    ["Mother's name", blank(tc.motherName)],
    ["Date of birth", escapeHtml(longDate(tc.dateOfBirth))],
    ["Student ID", blank(tc.studentNumber)],
    ["Admission no. and date", `${blank(tc.admissionNo)}, ${escapeHtml(longDate(tc.admissionDate))}`],
    ["Last class studied", `${blank(tc.className)}${tc.sectionName ? `, section ${escapeHtml(tc.sectionName)}` : ""}${tc.rollNumber ? `, roll ${escapeHtml(tc.rollNumber)}` : ""}`],
    ["Academic year", blank(tc.academicYearName)],
    ["Date of leaving", escapeHtml(longDate(tc.leavingDate))],
    ["Reason for leaving", blank(tc.reason)],
    ["Conduct and character", blank(tc.conduct)],
    ["Dues", "All dues to the institution have been cleared."],
  ];
  if (tc.toBranchName) rows.push(["Transferred to", `${escapeHtml(tc.toBranchName)} branch of ${escapeHtml(tc.organizationName)}`]);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(tc.documentNo)}</title>
<style>
@page { size: A4; margin: 18mm; }
body { font-family: "Times New Roman", serif; font-size: 13px; color: #000; }
.head { text-align: center; border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 14px; }
.head h1 { font-size: 22px; margin: 0; }
.head p { margin: 2px 0; }
h2 { text-align: center; font-size: 18px; letter-spacing: 2px; margin: 8px 0 4px; text-decoration: underline; }
.meta { display: flex; justify-content: space-between; margin: 10px 0 14px; }
.copy { text-align: center; font-weight: bold; color: #900; margin: 0; }
table { width: 100%; border-collapse: collapse; }
td { padding: 6px 4px; vertical-align: top; border-bottom: 1px dotted #888; }
td.label { width: 34%; font-weight: bold; }
p.body { margin: 16px 0; line-height: 1.6; }
.sign { display: flex; justify-content: space-between; margin-top: 70px; }
.sign span { border-top: 1px solid #000; width: 32%; text-align: center; padding-top: 3px; }
.qr { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 30px; font-size: 11px; color: #444; }
.qr svg { width: 22mm; height: 22mm; }
</style></head><body>
<div class="head"><h1>${escapeHtml(tc.organizationName)}</h1><p>${escapeHtml(tc.branchName)}${tc.branchAddress ? `, ${escapeHtml(tc.branchAddress)}` : ""}</p>${tc.branchPhone ? `<p>Phone: ${escapeHtml(tc.branchPhone)}</p>` : ""}</div>
<h2>TRANSFER CERTIFICATE</h2>
${duplicate ? '<p class="copy">Duplicate copy</p>' : ""}
<div class="meta"><span>No.: <b>${escapeHtml(tc.documentNo)}</b></span><span>Date: <b>${escapeHtml(longDate(tc.issueDate))}</b></span></div>
<p class="body">This is to certify that the student named below studied at this institution. The particulars are given below as recorded in our registers.</p>
<table>${rows.map(([label, value]) => `<tr><td class="label">${escapeHtml(label)}</td><td>${value}</td></tr>`).join("")}</table>
<p class="body">We wish the student every success in the future.</p>
<div class="sign"><span>Class teacher</span><span>Prepared by</span><span>Head of institution</span></div>
${
    qr
      ? `<div class="qr">${qr}<span>Scan to check this TC, or check ${escapeHtml(tc.documentNo)} with student ID ${escapeHtml(tc.studentNumber)}.</span></div>`
      : ""
  }
</body></html>`;
};

export type { CertificateView, StudentCheck, TcKind, TcSnapshot, TransferStatus, TransferView };
export { kindLabels, longDate, statusLabels, tcHtml };
