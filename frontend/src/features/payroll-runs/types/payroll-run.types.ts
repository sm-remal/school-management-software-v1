// Payroll, step 4 (Phase 10.4): the monthly payroll of a branch (client
// decision 20, 2026-11-25: absence = basic ÷ 30 a day, 3 late days = 1
// absence, advances deducted in instalments). The server works everything
// out; these helpers only shape the screen and the salary sheet.

import { amountInWords, methodLabels } from "@/features/fee-payments/types/fee-payment.types";
import { escapeHtml, type Table } from "@/features/results/types/result-report.types";

// Step 5 (decision 22): the branch submits, Head Office approves or returns.
type RunStatus = "DRAFT" | "CALCULATED" | "SUBMITTED" | "APPROVED" | "FINALIZED" | "PAID" | "CANCELLED";
type LineType = "COMPONENT" | "ABSENCE" | "ADVANCE";

type AttendanceCounts = Readonly<{
  workingDays: number;
  absent: number;
  late: number;
  unpaidLeaveDays: number;
  absentOnUnpaidLeave: number;
  unmarked: number;
}>;

type PayrollSnapshot = Readonly<{
  employee: Readonly<{ employeeNo: string; fullName: string; employeeType: "TEACHER" | "STAFF"; designationName: string | null }>;
  daysInMonth: number;
  employed: Readonly<{ from: string; to: string; days: number }>;
  segments: readonly Readonly<{
    from: string;
    to: string;
    days: number;
    payScale: string;
    lines: readonly Readonly<{ code: string; amount: number }>[];
  }>[];
  daysWithoutSalary: number;
  attendance: AttendanceCounts | null;
  absence: Readonly<{
    absentDays: number;
    unpaidLeaveDays: number;
    lateDays: number;
    lateAsAbsence: number;
    days: number;
    basic: number;
    amount: number;
    deducted: number;
  }>;
  advances: readonly Readonly<{ advanceNo: string; instalmentNo: number; amount: number; deducted: boolean }>[];
  warnings: readonly string[];
}>;

type PayrollLineView = Readonly<{ lineType: LineType; name: string; amount: number; isAddition: boolean }>;

type PaymentMethod = "CASH" | "BANK" | "BKASH" | "NAGAD" | "ROCKET" | "CARD" | "CHEQUE" | "OTHER";

// Step 6: the salary paid for a line.
type ItemPayment = Readonly<{
  id: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  paidOn: string;
  paidByName: string | null;
}>;

type ItemView = Readonly<{
  id: string;
  employee: Readonly<{
    id: string;
    employeeNo: string;
    fullName: string;
    employeeType: "TEACHER" | "STAFF";
    designationName: string | null;
  }>;
  basicSalary: number;
  grossSalary: number;
  totalDeduction: number;
  netSalary: number;
  lines: readonly PayrollLineView[];
  snapshot: PayrollSnapshot;
  payment: ItemPayment | null;
  // What the employee's running advances still owe now.
  advanceLeft: number;
}>;

type RunSummary = Readonly<{
  id: string;
  month: string;
  status: RunStatus;
  totalGross: number;
  totalDeduction: number;
  totalNet: number;
  employeeCount: number;
  warningCount: number;
  calculatedAt: string | null;
  calculatedByName: string | null;
  submittedAt: string | null;
  submittedByName: string | null;
  submitNote: string | null;
  returnedAt: string | null;
  returnedByName: string | null;
  returnReason: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
}>;

type SubmittedSummary = RunSummary & Readonly<{ branchId: string; branchName: string }>;

type RunDetail = Readonly<{
  month: string;
  heading: readonly string[];
  ended: boolean;
  run: RunSummary | null;
  items: readonly ItemView[];
  withoutSalary: readonly Readonly<{ id: string; employeeNo: string; fullName: string }>[];
}>;

const statusLabels: Readonly<Record<RunStatus, string>> = {
  DRAFT: "Draft",
  CALCULATED: "Calculated (draft)",
  SUBMITTED: "Submitted to Head Office",
  APPROVED: "Approved (locked)",
  FINALIZED: "Approved, being paid",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};

// A run can be recalculated or deleted until it is submitted (step 5).
const isOpen = (run: RunSummary | null): boolean => run === null || run.status === "DRAFT" || run.status === "CALCULATED";

type RunAction = "submit" | "withdraw" | "approve" | "return" | "revoke";

// What the signed-in user may do with a run now. The server checks again.
const runActions = (
  run: RunSummary | null,
  rights: Readonly<{ update: boolean; approve: boolean }>,
): readonly RunAction[] => {
  if (!run) return [];
  if (run.status === "CALCULATED") return rights.update ? ["submit"] : [];
  if (run.status === "SUBMITTED") {
    return [...(rights.update ? (["withdraw"] as const) : []), ...(rights.approve ? (["approve", "return"] as const) : [])];
  }
  if (run.status === "APPROVED") return rights.approve ? ["revoke"] : [];
  return [];
};

// The month before a date (YYYY-MM-DD): the usual month to pay.
const previousMonth = (date: string): string => {
  const [year, month] = date.split("-").map(Number);
  if (!year || !month) return "";
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
};

const sumOf = (lines: readonly PayrollLineView[], pick: (line: PayrollLineView) => boolean): number =>
  lines.filter(pick).reduce((sum, line) => sum + Math.round(line.amount * 100), 0) / 100;

// Each employee's deductions by kind.
const deductionsOf = (item: ItemView) => ({
  components: sumOf(item.lines, (line) => !line.isAddition && line.lineType === "COMPONENT"),
  absence: sumOf(item.lines, (line) => line.lineType === "ABSENCE"),
  advance: sumOf(item.lines, (line) => line.lineType === "ADVANCE"),
});

const salarySheetColumns = [
  "No.",
  "Employee",
  "Post",
  "Days",
  "Absence days",
  "Basic",
  "Gross",
  "PF & other",
  "Absence",
  "Advance",
  "Net",
  "Paid",
] as const;

// "2027-04-05 · Bank deposit (TX-1)", "nothing to pay", or "".
const paidText = (item: ItemView): string => {
  if (item.payment) {
    return `${item.payment.paidOn} · ${methodLabels[item.payment.method]}${item.payment.reference ? ` (${item.payment.reference})` : ""}`;
  }
  return item.netSalary <= 0 ? "nothing to pay" : "";
};

// The salary sheet: one row per employee and a total row.
const salarySheetTable = (detail: RunDetail): Table => {
  const rows = detail.items.map((item) => {
    const deductions = deductionsOf(item);
    return [
      item.employee.employeeNo,
      item.employee.fullName,
      item.employee.designationName ?? "",
      item.snapshot.employed.days,
      item.snapshot.absence.days,
      item.basicSalary,
      item.grossSalary,
      deductions.components,
      deductions.absence,
      deductions.advance,
      item.netSalary,
      paidText(item),
    ];
  });
  const total = (pick: (item: ItemView) => number) =>
    detail.items.reduce((sum, item) => sum + Math.round(pick(item) * 100), 0) / 100;
  return {
    title: `Salary sheet — ${detail.month}`,
    columns: salarySheetColumns,
    rows:
      rows.length === 0
        ? []
        : [
            ...rows,
            [
              "",
              "Total",
              "",
              "",
              "",
              total((item) => item.basicSalary),
              total((item) => item.grossSalary),
              total((item) => deductionsOf(item).components),
              total((item) => deductionsOf(item).absence),
              total((item) => deductionsOf(item).advance),
              total((item) => item.netSalary),
              "",
            ],
          ],
    note: "Absence: basic ÷ 30 for each absent day or day of unpaid leave; every 3 late days count as 1 absence.",
  };
};

// An item still to pay: a net above 0 and no payment yet.
const unpaid = (item: ItemView): boolean => item.payment === null && item.netSalary > 0;

const money = (value: number): string =>
  value.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// One payslip as HTML (two fit on an A4 page).
const payslipBlock = (heading: readonly string[], month: string, item: ItemView): string => {
  const [organization, branch] = heading;
  const earnings = item.lines.filter((line) => line.isAddition);
  const deductions = item.lines.filter((line) => !line.isAddition);
  const rows = Math.max(earnings.length, deductions.length);
  const cell = (line: PayrollLineView | undefined) =>
    line ? `<td>${escapeHtml(line.name)}</td><td class="n">${money(line.amount)}</td>` : "<td></td><td></td>";
  const attendance = item.snapshot.attendance;
  const absence = item.snapshot.absence;
  return `<section class="slip">
<h1>${escapeHtml(organization ?? "")}</h1>
<h2>${escapeHtml(branch ?? "")} — Payslip for ${escapeHtml(month)}</h2>
<table class="info"><tr><td><b>Employee</b> ${escapeHtml(item.employee.fullName)} (${escapeHtml(item.employee.employeeNo)})</td><td><b>Post</b> ${escapeHtml(item.employee.designationName ?? "—")}</td></tr>
<tr><td><b>Days employed</b> ${item.snapshot.employed.days} of ${item.snapshot.daysInMonth}</td><td><b>Attendance</b> ${
    attendance
      ? `absent ${attendance.absent}, late ${attendance.late}, unpaid leave ${attendance.unpaidLeaveDays}`
      : "not recorded"
  }; absence days ${absence.days}</td></tr></table>
<table class="lines"><thead><tr><th>Earnings</th><th class="n">Taka</th><th>Deductions</th><th class="n">Taka</th></tr></thead>
<tbody>${Array.from({ length: rows }, (_, index) => `<tr>${cell(earnings[index])}${cell(deductions[index])}</tr>`).join("")}</tbody>
<tfoot><tr><th>Gross</th><th class="n">${money(item.grossSalary)}</th><th>Total deductions</th><th class="n">${money(item.totalDeduction)}</th></tr></tfoot></table>
<p class="net">Net salary: ${money(item.netSalary)} taka (${escapeHtml(amountInWords(item.netSalary))})</p>
<p>${
    item.payment
      ? `Paid on ${escapeHtml(item.payment.paidOn)} by ${escapeHtml(methodLabels[item.payment.method])}${item.payment.reference ? ` (${escapeHtml(item.payment.reference)})` : ""}.`
      : item.netSalary > 0
        ? "Not paid yet."
        : "Nothing to pay."
  }${item.advanceLeft > 0 ? ` Advance still to recover: ${money(item.advanceLeft)} taka.` : ""}</p>
<div class="sign"><span>Accounts</span><span>Branch admin</span><span>Employee</span></div>
</section>`;
};

// Payslips of some employees, ready to print.
const payslipsHtml = (heading: readonly string[], month: string, items: readonly ItemView[]): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Payslips — ${escapeHtml(month)}</title>
<style>
@page { size: A4; margin: 10mm; }
body { font-family: Arial, sans-serif; font-size: 11px; color: #000; }
.slip { border: 1px solid #444; padding: 8px 10px; margin-bottom: 10mm; page-break-inside: avoid; }
.slip:nth-of-type(2n) { page-break-after: always; }
h1 { font-size: 15px; margin: 0; text-align: center; }
h2 { font-size: 12px; margin: 2px 0 6px; text-align: center; font-weight: normal; }
table { border-collapse: collapse; width: 100%; margin-bottom: 6px; }
th, td { border: 1px solid #888; padding: 2px 4px; text-align: left; }
.info td { border: none; padding: 1px 0; }
.n { text-align: right; }
.net { font-weight: bold; margin: 4px 0; }
.sign { display: flex; justify-content: space-between; margin-top: 28px; }
.sign span { border-top: 1px solid #000; width: 28%; text-align: center; padding-top: 2px; }
</style></head><body>
${items.map((item) => payslipBlock(heading, month, item)).join("\n")}
</body></html>`;

export type {
  ItemPayment,
  ItemView,
  PaymentMethod,
  LineType,
  PayrollLineView,
  PayrollSnapshot,
  RunAction,
  RunDetail,
  RunStatus,
  RunSummary,
  SubmittedSummary,
};
export {
  deductionsOf,
  isOpen,
  paidText,
  payslipsHtml,
  previousMonth,
  runActions,
  salarySheetTable,
  statusLabels,
  unpaid,
};
