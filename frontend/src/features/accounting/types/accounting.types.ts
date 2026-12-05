// General accounting, step 9a: chart of accounts, fiscal years and opening
// balances, per branch. The server checks every rule; these helpers only
// shape the screen. See docs/ACCOUNTING.md.

type AccountNature = "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";
type AccountType = "CASH" | "BANK" | "RECEIVABLE" | "PAYABLE" | "INCOME" | "EXPENSE" | "OTHER";

type AccountRow = Readonly<{
  id: string;
  branchId: string;
  parentId: string | null;
  code: string;
  name: string;
  nature: AccountNature;
  isGroup: boolean;
  accountType: AccountType | null;
  isActive: boolean;
  childCount: number;
  usageCount: number;
  depth: number;
}>;

type AccountInput = Readonly<{
  code: string;
  name: string;
  parentId: string | null;
  isGroup: boolean;
  accountType: AccountType | null;
}>;

type AccountChanges = Partial<Pick<AccountInput, "code" | "name" | "parentId">> &
  Readonly<{ accountType?: AccountType }>;

type FiscalYear = Readonly<{
  id: string;
  branchId: string;
  name: string;
  startDate: string;
  endDate: string;
  isClosed: boolean;
  voucherCount: number;
  openingCount: number;
}>;

type FiscalYearInput = Readonly<{ name: string; startDate: string; endDate: string }>;
type FiscalYearChanges = Partial<FiscalYearInput> & Readonly<{ isClosed?: boolean }>;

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
  difference: number;
}>;

type OpeningEntry = Readonly<{ accountId: string; debit: number; credit: number }>;

// Carrying a closed year's closing balances into the next year.
type CarryForwardPreview = Readonly<{
  source: Readonly<{ id: string; name: string; startDate: string; endDate: string; isClosed: boolean }>;
  target: Readonly<{
    id: string | null;
    name: string;
    startDate: string;
    endDate: string;
    isClosed: boolean;
    openingCount: number;
  }>;
  surplus: number;
  surplusAccount: Readonly<{ id: string; code: string; name: string }> | null;
  lines: readonly Readonly<{
    accountId: string;
    code: string;
    name: string;
    nature: AccountNature;
    debit: number;
    credit: number;
  }>[];
  totalDebit: number;
  totalCredit: number;
  problems: readonly string[];
  warnings: readonly string[];
}>;

const MAX_DEPTH = 3;

const natureLabels: Readonly<Record<AccountNature, string>> = {
  ASSET: "Asset",
  LIABILITY: "Liability",
  EQUITY: "Fund",
  INCOME: "Income",
  EXPENSE: "Expense",
};

const typeLabels: Readonly<Record<AccountType, string>> = {
  CASH: "Cash",
  BANK: "Bank",
  RECEIVABLE: "Receivable",
  PAYABLE: "Payable",
  INCOME: "Income",
  EXPENSE: "Expense",
  OTHER: "Other",
};

const natureByDigit: Readonly<Record<string, AccountNature>> = {
  "1": "ASSET",
  "2": "LIABILITY",
  "3": "EQUITY",
  "4": "INCOME",
  "5": "EXPENSE",
};

// The nature a code gives (its first digit), or null for a code that is not
// four digits starting with 1–5.
const natureOfCode = (code: string): AccountNature | null =>
  /^[1-5]\d{3}$/.test(code.trim()) ? (natureByDigit[code.trim().charAt(0)] ?? null) : null;

const typesByNature: Readonly<Record<AccountNature, readonly AccountType[]>> = {
  ASSET: ["CASH", "BANK", "RECEIVABLE", "OTHER"],
  LIABILITY: ["PAYABLE", "OTHER"],
  EQUITY: ["OTHER"],
  INCOME: ["INCOME"],
  EXPENSE: ["EXPENSE"],
};

const defaultType = (nature: AccountNature): AccountType =>
  nature === "INCOME" ? "INCOME" : nature === "EXPENSE" ? "EXPENSE" : "OTHER";

// The groups an account of this nature may go under: active groups of the
// same nature with room for one more level, never the account itself or one
// of its own accounts.
const parentChoices = (
  accounts: readonly AccountRow[],
  nature: AccountNature | null,
  self: AccountRow | null = null,
): AccountRow[] => {
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const insideSelf = (account: AccountRow): boolean => {
    let current: AccountRow | undefined = account;
    for (let steps = 0; current && steps <= accounts.length; steps += 1) {
      if (self && current.id === self.id) return true;
      current = current.parentId === null ? undefined : byId.get(current.parentId);
    }
    return false;
  };
  const height = (accountId: string): number =>
    1 +
    Math.max(
      0,
      ...accounts.filter((account) => account.parentId === accountId).map((account) => height(account.id)),
    );
  const needed = self ? height(self.id) : 1;
  return accounts.filter(
    (account) =>
      account.isGroup &&
      account.isActive &&
      account.nature === nature &&
      account.depth + needed <= MAX_DEPTH &&
      !insideSelf(account),
  );
};

const taka = (value: number): string =>
  value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// A typed amount in taka, or null when it is not a number of at most two
// decimals. Empty text is 0.
const parseAmount = (text: string): number | null => {
  const trimmed = text.trim().replaceAll(",", "");
  if (trimmed === "") return 0;
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(trimmed)) return null;
  return Number(trimmed);
};

const accountLabel = (account: Pick<AccountRow, "code" | "name">): string => `${account.code} · ${account.name}`;

const addDays = (isoDate: string, days: number): string => {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

// The next fiscal year to suggest: the twelve months after the latest year,
// or January to December of this year when there is none. A year starting on
// 1 January is named "2026"; another is named "2026-27".
const suggestFiscalYear = (
  years: readonly Pick<FiscalYear, "endDate">[],
  todayIso: string,
): { name: string; startDate: string; endDate: string } => {
  const latest = [...years].sort((left, right) => right.endDate.localeCompare(left.endDate))[0];
  const startDate = latest ? addDays(latest.endDate, 1) : `${todayIso.slice(0, 4)}-01-01`;
  const startYear = Number(startDate.slice(0, 4));
  const nextStart = new Date(`${startDate}T00:00:00.000Z`);
  nextStart.setUTCFullYear(startYear + 1);
  const endDate = addDays(nextStart.toISOString().slice(0, 10), -1);
  const name = startDate.slice(5) === "01-01" ? String(startYear) : `${startYear}-${String(startYear + 1).slice(2)}`;
  return { name, startDate, endDate };
};

// What the opening-balance boxes hold, by account id.
type OpeningDraft = Readonly<Record<string, Readonly<{ debit: string; credit: string }>>>;

type OpeningSummary = Readonly<{
  totalDebit: number;
  totalCredit: number;
  difference: number;
  // Accounts with an amount that is not a number, or both sides filled.
  invalid: readonly string[];
  // Rows that differ from the saved balances.
  changed: readonly OpeningEntry[];
}>;

const cents = (value: number) => Math.round(value * 100);

const summarizeOpening = (lines: readonly OpeningLine[], draft: OpeningDraft): OpeningSummary => {
  let debitCents = 0;
  let creditCents = 0;
  const invalid: string[] = [];
  const changed: OpeningEntry[] = [];
  for (const line of lines) {
    const entry = draft[line.accountId];
    const debit = entry ? parseAmount(entry.debit) : line.debit;
    const credit = entry ? parseAmount(entry.credit) : line.credit;
    if (debit === null || credit === null || (debit > 0 && credit > 0)) {
      invalid.push(line.accountId);
      continue;
    }
    debitCents += cents(debit);
    creditCents += cents(credit);
    if (cents(debit) !== cents(line.debit) || cents(credit) !== cents(line.credit)) {
      changed.push({ accountId: line.accountId, debit, credit });
    }
  }
  return {
    totalDebit: debitCents / 100,
    totalCredit: creditCents / 100,
    difference: (debitCents - creditCents) / 100,
    invalid,
    changed,
  };
};

export {
  accountLabel,
  defaultType,
  summarizeOpening,
  suggestFiscalYear,
  MAX_DEPTH,
  natureLabels,
  natureOfCode,
  parentChoices,
  parseAmount,
  taka,
  typeLabels,
  typesByNature,
};
export type {
  AccountChanges,
  CarryForwardPreview,
  AccountInput,
  AccountNature,
  AccountRow,
  AccountType,
  FiscalYear,
  FiscalYearChanges,
  FiscalYearInput,
  OpeningBalances,
  OpeningDraft,
  OpeningEntry,
  OpeningLine,
  OpeningSummary,
};
