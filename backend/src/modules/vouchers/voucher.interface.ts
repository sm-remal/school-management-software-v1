import type { Account, FiscalYear } from "../accounting/accounting.interface";

// General accounting, step 9b: vouchers. See docs/ACCOUNTING.md#vouchers.
// Every branch numbers its vouchers per type and fiscal year.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type VoucherType = "PAYMENT" | "RECEIVE" | "JOURNAL" | "CONTRA" | "EXPENSE";
type VoucherStatus = "DRAFT" | "POSTED" | "CANCELLED" | "REVERSED";

type LineInput = Readonly<{
  accountId: string;
  description: string | null;
  debit: number;
  credit: number;
}>;

type VoucherInput = Readonly<{
  type: VoucherType;
  date: Date;
  narration: string | null;
  partyName: string | null;
  reference: string | null;
  lines: readonly LineInput[];
}>;

type VoucherLine = Readonly<{
  id: string;
  accountId: string;
  code: string;
  name: string;
  description: string | null;
  debit: number;
  credit: number;
}>;

type VoucherLink = Readonly<{ id: string; voucherNo: string }>;

// A voucher as the repository returns it.
type VoucherRecord = Readonly<{
  id: string;
  branchId: string;
  fiscalYearId: string | null;
  fiscalYearName: string | null;
  voucherNo: string;
  type: VoucherType;
  date: Date;
  narration: string | null;
  partyName: string | null;
  reference: string | null;
  status: VoucherStatus;
  totalDebit: number;
  totalCredit: number;
  reason: string | null;
  createdAt: Date;
  createdByName: string | null;
  postedAt: Date | null;
  postedByName: string | null;
  cancelledAt: Date | null;
  cancelledByName: string | null;
  reversalOf: VoucherLink | null;
  reversedBy: VoucherLink | null;
  lines: readonly VoucherLine[];
}>;

type VoucherListFilters = Readonly<{
  from?: Date | undefined;
  to?: Date | undefined;
  type?: VoucherType | undefined;
  status?: VoucherStatus | undefined;
  search?: string | undefined;
  page: number;
  pageSize: number;
}>;

type VoucherSummary = Readonly<{
  id: string;
  voucherNo: string;
  type: VoucherType;
  date: Date;
  partyName: string | null;
  narration: string | null;
  status: VoucherStatus;
  total: number;
  createdByName: string | null;
  reversalOf: VoucherLink | null;
}>;

// What the repository writes for a new voucher. The number is made inside
// the same transaction.
type NewVoucher = Readonly<{
  branchId: string;
  fiscalYear: Pick<FiscalYear, "id" | "name">;
  type: VoucherType;
  date: Date;
  narration: string | null;
  partyName: string | null;
  reference: string | null;
  lines: readonly LineInput[];
  total: number;
  createdById: string | null;
}>;

type DraftChanges = Readonly<{
  date: Date;
  narration: string | null;
  partyName: string | null;
  reference: string | null;
  lines: readonly LineInput[];
  total: number;
}>;

type VoucherRepository = Readonly<{
  listAccounts(branchId: string): Promise<readonly Account[]>;
  listFiscalYears(branchId: string): Promise<readonly FiscalYear[]>;
  list(
    branchId: string,
    filters: VoucherListFilters,
  ): Promise<Readonly<{ items: readonly VoucherSummary[]; total: number }>>;
  find(voucherId: string): Promise<VoucherRecord | null>;
  // Creates a draft and gives it the next number of its type and year.
  createDraft(data: NewVoucher): Promise<string>;
  // Replaces a draft's details and lines; false when it is no longer a draft.
  updateDraft(voucherId: string, data: DraftChanges): Promise<boolean>;
  // False when the voucher is no longer a draft.
  cancelDraft(voucherId: string, actorId: string | null, reason: string): Promise<boolean>;
  post(voucherId: string, actorId: string | null): Promise<boolean>;
  // Creates and posts the reversal and marks the original REVERSED, all in
  // one transaction. Returns the reversal's id, or null when the original is
  // no longer posted.
  reverse(originalId: string, reversal: NewVoucher, reason: string): Promise<string | null>;
}>;

export type {
  AuditContext,
  DraftChanges,
  LineInput,
  NewVoucher,
  VoucherInput,
  VoucherLine,
  VoucherLink,
  VoucherListFilters,
  VoucherRecord,
  VoucherRepository,
  VoucherStatus,
  VoucherSummary,
  VoucherType,
};
