// Student bills (Phase 8 step 3). The server works out every amount; these
// helpers only shape the screen and the printed bill.
import { taka } from "@/features/fees/types/fee.types";
import { escapeHtml } from "@/features/results/types/result-report.types";

type BillKind = "MONTHLY" | "ONE_TIME";
type BillState = "UNPAID" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "CANCELLED";

type BillSetup = Readonly<{
  academicYear: Readonly<{ id: string; name: string; startDate: string; endDate: string }>;
  classes: readonly Readonly<{ id: string; name: string }>[];
  oneTimeHeads: readonly Readonly<{ id: string; name: string }>[];
}>;

type PlanRow = Readonly<{
  student: Readonly<{
    studentId: string;
    name: string;
    studentNumber: string;
    rollNumber: string | null;
    classId: string;
    className: string;
    sectionId: string | null;
    sectionName: string | null;
  }>;
  status: "NEW" | "ALREADY_BILLED" | "NO_FEES";
  existingInvoiceNo: string | null;
  lines: readonly Readonly<{ headName: string; amount: number; discountAmount: number; net: number }>[];
  subtotal: number;
  discountTotal: number;
  total: number;
}>;

type BillPlan = Readonly<{
  kind: BillKind;
  title: string;
  month: string | null;
  dueDate: string;
  academicYear: Readonly<{ id: string; name: string }>;
  rows: readonly PlanRow[];
  summary: Readonly<{ students: number; toBill: number; alreadyBilled: number; noFees: number; total: number }>;
}>;

type BillRunResult = Readonly<{
  created: number;
  skipped: number;
  total: number;
  first: string | null;
  last: string | null;
}>;

type Bill = Readonly<{
  id: string;
  invoiceNo: string;
  kind: BillKind;
  title: string;
  month: string | null;
  student: Readonly<{ id: string; name: string; studentNumber: string }>;
  className: string | null;
  sectionName: string | null;
  issueDate: string;
  dueDate: string | null;
  subtotal: number;
  discountTotal: number;
  fineTotal: number;
  total: number;
  paidTotal: number;
  balance: number;
  status: "ISSUED" | "PARTIALLY_PAID" | "PAID" | "CANCELLED";
  state: BillState;
}>;

type BillDetail = Bill &
  Readonly<{
    branch: Readonly<{
      id: string;
      code: string;
      name: string;
      address: string | null;
      phone: string | null;
      organizationName: string;
    }>;
    rollNumber: string | null;
    lines: readonly Readonly<{
      headName: string;
      itemType: "FEE" | "DISCOUNT" | "FINE";
      description: string | null;
      amount: number;
      discountAmount: number;
    }>[];
    createdByName: string | null;
    cancelledByName: string | null;
    cancelledAt: string | null;
    cancelReason: string | null;
    fines: readonly Readonly<{
      id: string;
      amount: number;
      reason: string;
      addedByName: string | null;
      addedAt: string;
      waivedByName: string | null;
      waivedAt: string | null;
      waiveReason: string | null;
    }>[];
    payments: readonly Readonly<{
      paymentId: string;
      receiptNo: string;
      paidOn: string;
      method: string;
      amount: number;
      status: string;
    }>[];
  }>;

const stateLabels: Readonly<Record<BillState, string>> = {
  UNPAID: "Unpaid",
  PARTIALLY_PAID: "Partly paid",
  PAID: "Paid",
  OVERDUE: "Overdue",
  CANCELLED: "Cancelled",
};

const stateStyles: Readonly<Record<BillState, string>> = {
  UNPAID: "bg-slate-100 text-slate-800",
  PARTIALLY_PAID: "bg-amber-100 text-amber-800",
  PAID: "bg-green-100 text-green-800",
  OVERDUE: "bg-red-100 text-red-800",
  CANCELLED: "bg-muted text-muted-foreground line-through",
};

const planStatusLabels: Readonly<Record<PlanRow["status"], string>> = {
  NEW: "Will be billed",
  ALREADY_BILLED: "Already billed",
  NO_FEES: "No fee set for the class",
};

// "2026-11" → "November 2026".
const monthName = (month: string): string =>
  new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const cell = (value: string | number | null | undefined): string =>
  value === null || value === undefined || value === "" ? "—" : escapeHtml(value);

// A printable A4 bill (opened in a new window by the screen).
const billHtml = (bill: BillDetail): string => {
  const lines = bill.lines
    .map(
      (line) =>
        `<tr><td>${cell(line.headName)}</td><td class="num">${taka(line.amount)}</td><td class="num">${line.discountAmount > 0 ? `− ${taka(line.discountAmount)}` : "—"}</td><td class="num">${taka(line.amount - line.discountAmount)}</td></tr>`,
    )
    .join("\n");
  const contact = [bill.branch.address, bill.branch.phone ? `Phone: ${bill.branch.phone}` : null]
    .filter(Boolean)
    .join(" · ");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Bill ${cell(bill.invoiceNo)}</title>
<style>
@page { size: A4 portrait; margin: 14mm; }
body { font-family: Arial, sans-serif; font-size: 12px; color: #000; }
h1 { font-size: 18px; margin: 0; text-align: center; }
h2 { font-size: 14px; margin: 6px 0 12px; text-align: center; text-transform: uppercase; letter-spacing: 1px; }
p.center { text-align: center; margin: 2px 0; }
table { border-collapse: collapse; width: 100%; margin-bottom: 10px; }
th, td { border: 1px solid #444; padding: 4px 6px; text-align: left; }
th { background: #eee; }
.num { text-align: right; }
.info td { border: none; padding: 2px 6px; }
.total td { font-weight: bold; }
.cancelled { color: #b00; font-weight: bold; text-align: center; font-size: 16px; }
.signatures { display: flex; justify-content: space-between; margin-top: 60px; }
.signatures span { border-top: 1px solid #000; padding-top: 3px; width: 30%; text-align: center; }
</style></head><body>
<h1>${cell(bill.branch.organizationName)}</h1>
<p class="center">${cell(bill.branch.name)}${contact ? ` · ${escapeHtml(contact)}` : ""}</p>
<h2>Fee bill</h2>
${bill.state === "CANCELLED" ? `<p class="cancelled">CANCELLED — ${cell(bill.cancelReason)}</p>` : ""}
<table class="info">
<tr><td><b>Bill no.</b> ${cell(bill.invoiceNo)}</td><td><b>Date</b> ${cell(bill.issueDate.slice(0, 10))}</td><td><b>Due date</b> ${cell(bill.dueDate)}</td></tr>
<tr><td><b>Student</b> ${cell(bill.student.name)} (${cell(bill.student.studentNumber)})</td><td><b>Class</b> ${cell(bill.className)}${bill.sectionName ? `, section ${escapeHtml(bill.sectionName)}` : ""}</td><td><b>Roll</b> ${cell(bill.rollNumber)}</td></tr>
<tr><td colspan="3"><b>For</b> ${cell(bill.title)}</td></tr>
</table>
<table>
<thead><tr><th>Fee</th><th class="num">Amount</th><th class="num">Discount</th><th class="num">To pay</th></tr></thead>
<tbody>${lines}
<tr class="total"><td>Total</td><td class="num">${taka(bill.subtotal)}</td><td class="num">${bill.discountTotal > 0 ? `− ${taka(bill.discountTotal)}` : "—"}</td><td class="num">${taka(bill.total)}</td></tr>
${bill.fineTotal > 0 ? `<tr><td colspan="3">Fine</td><td class="num">${taka(bill.fineTotal)}</td></tr>` : ""}
<tr><td colspan="3">Paid</td><td class="num">${taka(bill.paidTotal)}</td></tr>
<tr class="total"><td colspan="3">Balance due</td><td class="num">${taka(bill.balance)}</td></tr>
</tbody></table>
<p>Amounts are in taka. Please pay by the due date.</p>
<div class="signatures"><span>Accounts</span><span>Received by</span><span>Head of institution</span></div>
</body></html>`;
};

export type { Bill, BillDetail, BillKind, BillPlan, BillRunResult, BillSetup, BillState, PlanRow };
export { billHtml, monthName, planStatusLabels, stateLabels, stateStyles };
