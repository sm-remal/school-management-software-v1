import type { Account, FiscalYear, OpeningEntry } from "../accounting/accounting.interface";
import type { VoucherType } from "../vouchers/voucher.interface";

// General accounting, step 9c: reports, per branch and within one fiscal
// year. See docs/ACCOUNTING.md#reports. Only posted vouchers count, and
// reversed ones together with their reversals (which cancel them out).

type Cell = string | number | null;

type ReportTable = Readonly<{
  title: string;
  columns: readonly string[];
  rows: readonly (readonly Cell[])[];
  note?: string;
}>;

// Ready to show, save as CSV and print, like the payroll reports.
type AccountingReport = Readonly<{
  heading: readonly string[];
  summary: string;
  tables: readonly ReportTable[];
  fileName: string;
  signatures: readonly string[];
}>;

type ReportBranch = Readonly<{ id: string; name: string; organizationName: string }>;

// One posted voucher line with its voucher.
type PostedLine = Readonly<{
  voucherId: string;
  voucherNo: string;
  type: VoucherType;
  date: Date;
  partyName: string | null;
  narration: string | null;
  reference: string | null;
  accountId: string;
  description: string | null;
  debit: number;
  credit: number;
}>;

type AccountingReportRepository = Readonly<{
  findBranch(branchId: string): Promise<ReportBranch | null>;
  listAccounts(branchId: string): Promise<readonly Account[]>;
  listFiscalYears(branchId: string): Promise<readonly FiscalYear[]>;
  listOpenings(fiscalYearId: string): Promise<readonly OpeningEntry[]>;
  // Lines of posted and reversed vouchers dated from..to, oldest first.
  postedLines(branchId: string, from: Date, to: Date): Promise<readonly PostedLine[]>;
}>;

type DateRange = Readonly<{ from: Date; to: Date }>;

export type {
  AccountingReport,
  AccountingReportRepository,
  Cell,
  DateRange,
  PostedLine,
  ReportBranch,
  ReportTable,
};
