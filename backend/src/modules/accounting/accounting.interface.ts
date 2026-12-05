// General accounting, step 9a (Phase 9.1–9.2): chart of accounts, fiscal
// years and opening balances. See docs/ACCOUNTING.md. Every branch keeps its
// own books. Vouchers (9b) and reports (9c) come later.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type AccountNature = "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";
type AccountType = "CASH" | "BANK" | "RECEIVABLE" | "PAYABLE" | "INCOME" | "EXPENSE" | "OTHER";

type Account = Readonly<{
  id: string;
  branchId: string;
  parentId: string | null;
  code: string;
  name: string;
  nature: AccountNature;
  // A group only holds other accounts; entries go to ledgers.
  isGroup: boolean;
  // Null on a group.
  accountType: AccountType | null;
  isActive: boolean;
  childCount: number;
  // Voucher lines and opening balances that use it.
  usageCount: number;
}>;

// An account with its place in the tree, as the list returns it.
type AccountRow = Account & Readonly<{ depth: number }>;

type AccountInput = Readonly<{
  code: string;
  name: string;
  parentId: string | null;
  isGroup: boolean;
  accountType: AccountType | null;
}>;

type AccountChanges = Readonly<{
  code?: string | undefined;
  name?: string | undefined;
  parentId?: string | null | undefined;
  accountType?: AccountType | undefined;
  isActive?: boolean | undefined;
}>;

// What the repository writes. The nature comes from the code.
type AccountData = Readonly<{
  code: string;
  name: string;
  parentId: string | null;
  nature: AccountNature;
  isGroup: boolean;
  accountType: AccountType | null;
}>;

type AccountUpdate = Readonly<{
  code?: string;
  name?: string;
  parentId?: string | null;
  nature?: AccountNature;
  accountType?: AccountType;
  isActive?: boolean;
}>;

type StandardAccount = Readonly<{
  code: string;
  name: string;
  parentCode: string | null;
  isGroup: boolean;
  accountType: AccountType | null;
}>;

type FiscalYear = Readonly<{
  id: string;
  branchId: string;
  name: string;
  startDate: Date;
  endDate: Date;
  isClosed: boolean;
  voucherCount: number;
  openingCount: number;
}>;

type FiscalYearInput = Readonly<{ name: string; startDate: Date; endDate: Date }>;

type FiscalYearChanges = Readonly<{
  name?: string | undefined;
  startDate?: Date | undefined;
  endDate?: Date | undefined;
  isClosed?: boolean | undefined;
}>;

type OpeningEntry = Readonly<{ accountId: string; debit: number; credit: number }>;

type OpeningLine = Readonly<{
  accountId: string;
  code: string;
  name: string;
  nature: AccountNature;
  isActive: boolean;
  debit: number;
  credit: number;
}>;

type OpeningBalances = Readonly<{
  fiscalYear: FiscalYear;
  lines: readonly OpeningLine[];
  totalDebit: number;
  totalCredit: number;
  // Debit minus credit; 0 when they agree.
  difference: number;
}>;

type AccountingRepository = Readonly<{
  listAccounts(branchId: string): Promise<readonly Account[]>;
  findAccount(accountId: string): Promise<Account | null>;
  findAccountByCode(branchId: string, code: string): Promise<Account | null>;
  createAccount(branchId: string, data: AccountData): Promise<Account>;
  updateAccount(accountId: string, data: AccountUpdate): Promise<Account>;
  deleteAccount(accountId: string): Promise<void>;
  // Creates the whole list in one transaction; parents come before children.
  createAccounts(
    branchId: string,
    accounts: readonly AccountData[],
    parentCodes: readonly (string | null)[],
  ): Promise<number>;
  listFiscalYears(branchId: string): Promise<readonly FiscalYear[]>;
  findFiscalYear(fiscalYearId: string): Promise<FiscalYear | null>;
  createFiscalYear(branchId: string, data: FiscalYearInput): Promise<FiscalYear>;
  updateFiscalYear(fiscalYearId: string, data: FiscalYearChanges): Promise<FiscalYear>;
  deleteFiscalYear(fiscalYearId: string): Promise<void>;
  // Vouchers of the fiscal year dated outside the range.
  countVouchersOutside(fiscalYearId: string, startDate: Date, endDate: Date): Promise<number>;
  listOpenings(fiscalYearId: string): Promise<readonly OpeningEntry[]>;
  // Saves the given rows; a row of zero debit and credit is removed.
  saveOpenings(
    branchId: string,
    fiscalYearId: string,
    entries: readonly OpeningEntry[],
  ): Promise<void>;
  // Removes every opening balance of the year and writes these instead.
  replaceOpenings(
    branchId: string,
    fiscalYearId: string,
    entries: readonly OpeningEntry[],
  ): Promise<void>;
  // Debit and credit sums per account of the posted and reversed vouchers
  // of the branch dated from..to.
  movements(branchId: string, from: Date, to: Date): Promise<readonly OpeningEntry[]>;
  countDraftVouchers(fiscalYearId: string): Promise<number>;
}>;

// Step 9a, carry forward: the closing balances of a closed year become the
// next year's opening balances.
type CarryForwardLine = Readonly<{
  accountId: string;
  code: string;
  name: string;
  nature: AccountNature;
  debit: number;
  credit: number;
}>;

type NextYear = Readonly<{
  // Null when the next year does not exist yet and will be made.
  id: string | null;
  name: string;
  startDate: string;
  endDate: string;
  isClosed: boolean;
  openingCount: number;
}>;

type CarryForwardPreview = Readonly<{
  source: Readonly<{
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    isClosed: boolean;
  }>;
  target: NextYear;
  // The year's income less expenditure, added to the surplus account.
  surplus: number;
  surplusAccount: Readonly<{ id: string; code: string; name: string }> | null;
  lines: readonly CarryForwardLine[];
  totalDebit: number;
  totalCredit: number;
  // Reasons the carry forward cannot run yet.
  problems: readonly string[];
  // Things to know that do not stop it.
  warnings: readonly string[];
}>;

export type {
  CarryForwardLine,
  CarryForwardPreview,
  NextYear,
  Account,
  AccountChanges,
  AccountData,
  AccountInput,
  AccountingRepository,
  AccountNature,
  AccountRow,
  AccountType,
  AccountUpdate,
  AuditContext,
  FiscalYear,
  FiscalYearChanges,
  FiscalYearInput,
  OpeningBalances,
  OpeningEntry,
  OpeningLine,
  StandardAccount,
};
