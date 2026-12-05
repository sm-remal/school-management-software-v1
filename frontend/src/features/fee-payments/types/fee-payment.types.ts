// Payments, receipts and fines (Phase 8 step 4). The server checks every
// amount; these helpers shape the screen and the printed receipt.
import { taka } from "@/features/fees/types/fee.types";
import { escapeHtml } from "@/features/results/types/result-report.types";

type PaymentMethod = "CASH" | "BANK" | "CHEQUE" | "BKASH" | "NAGAD" | "ROCKET" | "CARD" | "OTHER";

type PayStudent = Readonly<{
  id: string;
  branchId: string;
  name: string;
  studentNumber: string;
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
}>;

type DueBill = Readonly<{
  id: string;
  invoiceNo: string;
  title: string;
  month: string | null;
  dueDate: string | null;
  overdue: boolean;
  total: number;
  fineTotal: number;
  paidTotal: number;
  balance: number;
}>;

type StudentDues = Readonly<{ student: PayStudent; bills: readonly DueBill[]; totalDue: number }>;

type Payment = Readonly<{
  id: string;
  receiptNo: string;
  student: Readonly<{ id: string; name: string; studentNumber: string }>;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  status: string;
  paidOn: string;
  enteredAt: string;
  notes: string | null;
  receivedByName: string | null;
  reversal: Reversal | null;
  allocations: readonly Readonly<{
    invoiceId: string;
    invoiceNo: string;
    title: string;
    amount: number;
    balanceNow: number;
  }>[];
}>;

// Step 5: a reversed receipt was a wrong entry; a refunded one gave the money
// back. Either way the bills got the money back as balance.
type Reversal = Readonly<{
  kind: "REVERSED" | "REFUNDED";
  at: string;
  byName: string | null;
  reason: string;
  refundMethod: PaymentMethod | null;
  refundReference: string | null;
  refundedOn: string | null;
}>;

type RefundInput = Readonly<{
  reason: string;
  method: PaymentMethod;
  reference: string | null;
  refundedOn: string;
}>;

// Totals of a list of payments: money kept (completed receipts, by method),
// and the receipts reversed or refunded, which are not counted as received.
const paymentTotals = (rows: readonly Payment[]) => {
  const paisa = (value: number) => Math.round(value * 100);
  const byMethod = new Map<PaymentMethod, number>();
  let received = 0;
  let receivedCount = 0;
  let reversed = 0;
  let reversedCount = 0;
  let refunded = 0;
  let refundedCount = 0;
  for (const row of rows) {
    if (row.status === "COMPLETED") {
      received += paisa(row.amount);
      receivedCount += 1;
      byMethod.set(row.method, (byMethod.get(row.method) ?? 0) + paisa(row.amount));
    } else if (row.status === "REFUNDED") {
      refunded += paisa(row.amount);
      refundedCount += 1;
    } else if (row.status === "REVERSED") {
      reversed += paisa(row.amount);
      reversedCount += 1;
    }
  }
  return {
    received: received / 100,
    receivedCount,
    byMethod: new Map([...byMethod].map(([key, value]) => [key, value / 100] as const)),
    reversed: reversed / 100,
    reversedCount,
    refunded: refunded / 100,
    refundedCount,
  };
};

type Receipt = Payment &
  Readonly<{
    branch: Readonly<{
      name: string;
      code: string;
      address: string | null;
      phone: string | null;
      organizationName: string;
    }>;
    studentInfo: PayStudent;
    duplicate?: boolean;
  }>;

type CollectInput = Readonly<{
  studentId: string;
  invoiceIds: readonly string[];
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  paidOn: string;
  notes: string | null;
  idempotencyKey: string;
}>;

const methodLabels: Readonly<Record<PaymentMethod, string>> = {
  CASH: "Cash",
  BANK: "Bank deposit",
  CHEQUE: "Cheque",
  BKASH: "bKash",
  NAGAD: "Nagad",
  ROCKET: "Rocket",
  CARD: "Card",
  OTHER: "Other",
};

const ones = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

const belowHundred = (value: number): string =>
  value < 20 ? (ones[value] ?? "") : `${tens[Math.floor(value / 10)]}${value % 10 ? `-${ones[value % 10]}` : ""}`;

const belowThousand = (value: number): string => {
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  return [hundreds ? `${ones[hundreds]} hundred` : "", rest ? belowHundred(rest) : ""].filter(Boolean).join(" ");
};

// Whole taka in words, the Bangladeshi way (crore, lakh, thousand).
const integerWords = (value: number): string => {
  if (value === 0) return "zero";
  const parts: string[] = [];
  const crore = Math.floor(value / 10_000_000);
  const lakh = Math.floor((value % 10_000_000) / 100_000);
  const thousand = Math.floor((value % 100_000) / 1000);
  const rest = value % 1000;
  if (crore) parts.push(`${integerWords(crore)} crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} thousand`);
  if (rest) parts.push(belowThousand(rest));
  return parts.join(" ");
};

// "Taka one thousand two hundred fifty and fifty paisa only".
const amountInWords = (amount: number): string => {
  const paisaTotal = Math.round(amount * 100);
  const whole = Math.floor(paisaTotal / 100);
  const paisa = paisaTotal % 100;
  const words = `Taka ${integerWords(whole)}${paisa ? ` and ${belowHundred(paisa)} paisa` : ""} only`;
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// Money to the chosen bills, oldest due date first: what the server will do.
const spread = (bills: readonly DueBill[], amount: number): ReadonlyMap<string, number> => {
  let left = Math.round(amount * 100);
  const result = new Map<string, number>();
  const ordered = [...bills].sort(
    (a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.invoiceNo.localeCompare(b.invoiceNo),
  );
  for (const bill of ordered) {
    const take = Math.max(0, Math.min(left, Math.round(bill.balance * 100)));
    if (take > 0) result.set(bill.id, take / 100);
    left -= take;
  }
  return result;
};

const cell = (value: string | number | null | undefined): string =>
  value === null || value === undefined || value === "" ? "—" : escapeHtml(value);

// The stamp on a reprinted receipt that was reversed or refunded.
const voidNote = (receipt: Receipt): string => {
  const reversal = receipt.reversal;
  if (!reversal) return "";
  const when = reversal.at.slice(0, 10);
  const detail =
    reversal.kind === "REFUNDED"
      ? `Money given back on ${cell(reversal.refundedOn)} by ${cell(reversal.refundMethod ? methodLabels[reversal.refundMethod] : null)}${reversal.refundReference ? ` (${escapeHtml(reversal.refundReference)})` : ""}.`
      : "This receipt was cancelled as a wrong entry.";
  return `<p class="cancelled">${reversal.kind === "REFUNDED" ? "REFUNDED" : "REVERSED"} — NOT VALID AS A RECEIPT</p>
<p class="center">${detail} Reason: ${cell(reversal.reason)}. By ${cell(reversal.byName)} on ${cell(when)}.</p>`;
};

// A printable money receipt, two copies on one A4 page (office and student).
const receiptHtml = (receipt: Receipt): string => {
  const contact = [receipt.branch.address, receipt.branch.phone ? `Phone: ${receipt.branch.phone}` : null]
    .filter(Boolean)
    .join(" · ");
  const rows = receipt.allocations
    .map(
      (entry) =>
        `<tr><td>${cell(entry.invoiceNo)}</td><td>${cell(entry.title)}</td><td class="num">${taka(entry.amount)}</td><td class="num">${taka(entry.balanceNow)}</td></tr>`,
    )
    .join("");
  const copy = (label: string) => `<section class="copy">
<p class="label">${label}</p>
<h1>${cell(receipt.branch.organizationName)}</h1>
<p class="center">${cell(receipt.branch.name)}${contact ? ` · ${escapeHtml(contact)}` : ""}</p>
<h2>Money receipt</h2>
<table class="info">
<tr><td><b>Receipt no.</b> ${cell(receipt.receiptNo)}</td><td><b>Date</b> ${cell(receipt.paidOn)}</td></tr>
<tr><td><b>Student</b> ${cell(receipt.student.name)} (${cell(receipt.student.studentNumber)})</td><td><b>Class</b> ${cell(receipt.studentInfo.className)}${receipt.studentInfo.sectionName ? `, ${escapeHtml(receipt.studentInfo.sectionName)}` : ""} · <b>Roll</b> ${cell(receipt.studentInfo.rollNumber)}</td></tr>
<tr><td><b>Paid by</b> ${cell(methodLabels[receipt.method])}${receipt.reference ? ` (${escapeHtml(receipt.reference)})` : ""}</td><td><b>Received by</b> ${cell(receipt.receivedByName)}</td></tr>
</table>
<table>
<thead><tr><th>Bill no.</th><th>For</th><th class="num">Paid</th><th class="num">Still due on the bill</th></tr></thead>
<tbody>${rows}<tr class="total"><td colspan="2">Total received</td><td class="num">${taka(receipt.amount)}</td><td></td></tr></tbody>
</table>
<p><b>In words:</b> ${escapeHtml(amountInWords(receipt.amount))}</p>
${voidNote(receipt)}
<div class="signatures"><span>Received by</span><span>Accounts</span></div>
</section>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Receipt ${cell(receipt.receiptNo)}</title>
<style>
@page { size: A4 portrait; margin: 10mm; }
body { font-family: Arial, sans-serif; font-size: 11px; color: #000; margin: 0; }
.copy { height: 136mm; box-sizing: border-box; padding: 4mm 2mm; }
.copy + .copy { border-top: 1px dashed #000; }
.label { text-align: right; font-size: 9px; margin: 0; text-transform: uppercase; }
h1 { font-size: 16px; margin: 0; text-align: center; }
h2 { font-size: 13px; margin: 4px 0 8px; text-align: center; text-transform: uppercase; letter-spacing: 1px; }
p.center { text-align: center; margin: 2px 0; }
table { border-collapse: collapse; width: 100%; margin-bottom: 6px; }
th, td { border: 1px solid #444; padding: 3px 5px; text-align: left; }
th { background: #eee; }
.num { text-align: right; }
.info td { border: none; padding: 2px 4px; }
.total td { font-weight: bold; }
.cancelled { color: #b00; font-weight: bold; text-align: center; }
.signatures { display: flex; justify-content: space-between; margin-top: 28px; }
.signatures span { border-top: 1px solid #000; padding-top: 2px; width: 35%; text-align: center; }
</style></head><body>
${copy("Office copy")}
${copy("Student copy")}
</body></html>`;
};

export type {
  CollectInput,
  DueBill,
  Payment,
  PaymentMethod,
  PayStudent,
  Receipt,
  RefundInput,
  Reversal,
  StudentDues,
};
export { amountInWords, methodLabels, paymentTotals, receiptHtml, spread };
