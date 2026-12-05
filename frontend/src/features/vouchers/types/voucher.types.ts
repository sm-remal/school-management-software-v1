import type { PrintHeader } from "@/features/organization/client/print-header";
import { parseAmount, taka } from "@/features/accounting/types/accounting.types";
import { amountInWords } from "@/features/fee-payments/types/fee-payment.types";
import { escapeHtml } from "@/features/results/types/result-report.types";

// General accounting, step 9b: vouchers. The server checks every rule; these
// helpers only shape the screen and the printed voucher. See
// docs/ACCOUNTING.md#vouchers.

type VoucherType = "PAYMENT" | "RECEIVE" | "JOURNAL" | "CONTRA" | "EXPENSE";
type VoucherStatus = "DRAFT" | "POSTED" | "CANCELLED" | "REVERSED";

type VoucherLink = Readonly<{ id: string; voucherNo: string }>;

type VoucherLine = Readonly<{
  id: string;
  accountId: string;
  code: string;
  name: string;
  description: string | null;
  debit: number;
  credit: number;
}>;

type Voucher = Readonly<{
  id: string;
  branchId: string;
  fiscalYearId: string | null;
  fiscalYearName: string | null;
  voucherNo: string;
  type: VoucherType;
  date: string;
  narration: string | null;
  partyName: string | null;
  reference: string | null;
  status: VoucherStatus;
  totalDebit: number;
  totalCredit: number;
  reason: string | null;
  createdAt: string;
  createdByName: string | null;
  postedAt: string | null;
  postedByName: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  reversalOf: VoucherLink | null;
  reversedBy: VoucherLink | null;
  lines: readonly VoucherLine[];
}>;

type VoucherSummary = Readonly<{
  id: string;
  voucherNo: string;
  type: VoucherType;
  date: string;
  partyName: string | null;
  narration: string | null;
  status: VoucherStatus;
  total: number;
  createdByName: string | null;
  reversalOf: VoucherLink | null;
}>;

type VoucherPage = Readonly<{ items: readonly VoucherSummary[]; total: number; page: number; pageSize: number }>;

type LineInput = Readonly<{ accountId: string; description: string | null; debit: number; credit: number }>;

type VoucherDetails = Readonly<{
  date: string;
  narration: string | null;
  partyName: string | null;
  reference: string | null;
  lines: readonly LineInput[];
}>;

type VoucherInput = VoucherDetails & Readonly<{ type: VoucherType }>;

type VoucherFilters = Readonly<{
  from: string;
  to: string;
  type: VoucherType | "";
  status: VoucherStatus | "";
  search: string;
  page: number;
}>;

const voucherTypes: readonly VoucherType[] = ["RECEIVE", "PAYMENT", "CONTRA", "JOURNAL", "EXPENSE"];

const typeLabels: Readonly<Record<VoucherType, string>> = {
  RECEIVE: "Receipt",
  PAYMENT: "Payment",
  CONTRA: "Contra",
  JOURNAL: "Journal",
  EXPENSE: "Expense",
};

// What each type is for, shown under the type box.
const typeHints: Readonly<Record<VoucherType, string>> = {
  RECEIVE: "Money comes in: debit a cash or bank ledger, credit where it came from (income, receivable …).",
  PAYMENT: "Money goes out: credit a cash or bank ledger, debit what it paid (payable, advance, asset …).",
  CONTRA: "Money moves between cash and bank, or between two banks. Only cash and bank ledgers.",
  JOURNAL: "An adjustment without cash or bank, for example a fee falling due or a correction.",
  EXPENSE: "An expense paid: debit expense ledgers, credit the cash or bank ledger it was paid from.",
};

const statusLabels: Readonly<Record<VoucherStatus, string>> = {
  DRAFT: "Draft",
  POSTED: "Posted",
  CANCELLED: "Cancelled",
  REVERSED: "Reversed",
};

const partyLabel = (type: VoucherType): string =>
  type === "RECEIVE" ? "Received from" : type === "PAYMENT" || type === "EXPENSE" ? "Paid to" : "Party";

// The boxes of one line in the form.
type LineDraft = Readonly<{ key: string; accountId: string; description: string; debit: string; credit: string }>;

type LinesSummary = Readonly<{
  totalDebit: number;
  totalCredit: number;
  difference: number;
  // Keys of lines with no account, a bad amount, both sides or neither.
  invalid: readonly string[];
  lines: readonly LineInput[];
  // At least two good lines that balance above zero.
  ready: boolean;
}>;

const summarizeLines = (drafts: readonly LineDraft[]): LinesSummary => {
  let debitCents = 0;
  let creditCents = 0;
  const invalid: string[] = [];
  const lines: LineInput[] = [];
  for (const draft of drafts) {
    const empty = draft.accountId === "" && draft.debit.trim() === "" && draft.credit.trim() === "";
    if (empty) continue;
    const debit = parseAmount(draft.debit);
    const credit = parseAmount(draft.credit);
    if (draft.accountId === "" || debit === null || credit === null || (debit > 0) === (credit > 0)) {
      invalid.push(draft.key);
      continue;
    }
    debitCents += Math.round(debit * 100);
    creditCents += Math.round(credit * 100);
    lines.push({ accountId: draft.accountId, description: draft.description.trim() || null, debit, credit });
  }
  return {
    totalDebit: debitCents / 100,
    totalCredit: creditCents / 100,
    difference: (debitCents - creditCents) / 100,
    invalid,
    lines,
    ready: invalid.length === 0 && lines.length >= 2 && debitCents === creditCents && debitCents > 0,
  };
};

const amountText = (value: number): string => (value === 0 ? "" : String(value));

const draftsOf = (lines: readonly VoucherLine[]): LineDraft[] =>
  lines.map((line, index) => ({
    key: `l${index}`,
    accountId: line.accountId,
    description: line.description ?? "",
    debit: amountText(line.debit),
    credit: amountText(line.credit),
  }));

// ------------------------------------------------------------------- print

const cell = (value: string | null | undefined): string => (value ? escapeHtml(value) : "—");

const signatureNames = (voucher: Voucher): readonly [string, string, string] => [
  voucher.createdByName ?? "",
  "",
  voucher.status === "POSTED" || voucher.status === "REVERSED" ? (voucher.postedByName ?? "") : "",
];

// A voucher on the top half of an A4 page. Anything not posted carries a
// large mark, so a draft or cancelled voucher is never taken for a final one.
const voucherHtml = (voucher: Voucher, header: PrintHeader, branchName: string, printedOn: string): string => {
  const title = `${typeLabels[voucher.type]} Voucher`;
  const mark = voucher.status === "POSTED" ? "" : `<div class="mark">${escapeHtml(statusLabels[voucher.status])}</div>`;
  const rows = voucher.lines
    .map(
      (line) =>
        `<tr><td class="code">${escapeHtml(line.code)}</td><td>${escapeHtml(line.name)}${line.description ? `<div class="note">${escapeHtml(line.description)}</div>` : ""}</td><td class="num">${line.debit ? taka(line.debit) : ""}</td><td class="num">${line.credit ? taka(line.credit) : ""}</td></tr>`,
    )
    .join("");
  const [prepared, , approved] = signatureNames(voucher);
  const sign = (label: string, name: string) =>
    `<div class="sign"><div class="name">${escapeHtml(name)}</div><div class="line">${label}</div></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(voucher.voucherNo)}</title>
<style>
@page { size: A4 portrait; margin: 12mm; }
body { font-family: Arial, sans-serif; font-size: 12px; color: #111; margin: 0; }
.voucher { position: relative; height: 128mm; border: 1px solid #333; padding: 8mm; box-sizing: border-box; overflow: hidden; }
.head { display: flex; align-items: center; gap: 10px; border-bottom: 2px solid #333; padding-bottom: 6px; }
.head img { height: 40px; }
.head .org { font-size: 16px; font-weight: bold; }
.title { text-align: center; font-size: 15px; font-weight: bold; margin: 8px 0 6px; letter-spacing: 1px; }
.meta { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
.meta td { padding: 2px 0; }
.lines { width: 100%; border-collapse: collapse; }
.lines th, .lines td { border: 1px solid #555; padding: 4px 6px; vertical-align: top; }
.lines th { background: #eee; text-align: left; }
.code { width: 50px; font-family: monospace; }
.num { width: 95px; text-align: right; }
.note { color: #555; font-size: 11px; }
.total td { font-weight: bold; }
.words { margin-top: 6px; }
.signs { position: absolute; left: 8mm; right: 8mm; bottom: 8mm; display: flex; justify-content: space-between; }
.sign { width: 30%; text-align: center; }
.sign .name { min-height: 14px; font-size: 11px; }
.sign .line { border-top: 1px solid #333; padding-top: 2px; }
.mark { position: absolute; top: 45%; left: 0; right: 0; text-align: center; font-size: 64px; color: rgba(200,0,0,0.15); transform: rotate(-20deg); font-weight: bold; pointer-events: none; }
.foot { position: absolute; right: 8mm; top: 3mm; font-size: 9px; color: #666; }
</style></head><body>
<div class="voucher">${mark}
<div class="foot">Printed ${escapeHtml(printedOn)}</div>
<div class="head">${header.logo ? `<img alt="" src="${header.logo}">` : ""}<div><div class="org">${escapeHtml(header.organizationName)}</div><div>${escapeHtml(branchName)}</div></div></div>
<div class="title">${escapeHtml(title.toUpperCase())}</div>
<table class="meta"><tr><td><b>No.</b> ${escapeHtml(voucher.voucherNo)}</td><td style="text-align:right"><b>Date</b> ${escapeHtml(voucher.date)}</td></tr>
<tr><td><b>${partyLabel(voucher.type)}</b> ${cell(voucher.partyName)}</td><td style="text-align:right"><b>Cheque / ref.</b> ${cell(voucher.reference)}</td></tr></table>
<table class="lines"><thead><tr><th>Code</th><th>Account</th><th class="num">Debit (Tk)</th><th class="num">Credit (Tk)</th></tr></thead>
<tbody>${rows}<tr class="total"><td></td><td>Total</td><td class="num">${taka(voucher.totalDebit)}</td><td class="num">${taka(voucher.totalCredit)}</td></tr></tbody></table>
<div class="words"><b>In words:</b> ${escapeHtml(amountInWords(voucher.totalDebit))}</div>
${voucher.narration ? `<div class="words"><b>Narration:</b> ${escapeHtml(voucher.narration)}</div>` : ""}
<div class="signs">${sign("Prepared by", prepared)}${sign("Checked by", "")}${sign("Approved by", approved)}</div>
</div></body></html>`;
};

export {
  draftsOf,
  partyLabel,
  statusLabels,
  summarizeLines,
  typeHints,
  typeLabels,
  voucherHtml,
  voucherTypes,
};
export type {
  LineDraft,
  LineInput,
  LinesSummary,
  Voucher,
  VoucherDetails,
  VoucherFilters,
  VoucherInput,
  VoucherLine,
  VoucherPage,
  VoucherStatus,
  VoucherSummary,
  VoucherType,
};
