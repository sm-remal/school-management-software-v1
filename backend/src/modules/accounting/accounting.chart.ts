import type {
  Account,
  AccountNature,
  AccountRow,
  AccountType,
  StandardAccount,
} from "./accounting.interface";

// Chart-of-accounts rules shared by the service and its tests (step 9a).
// - A code is four digits; its first digit gives the nature:
//   1 asset, 2 liability, 3 fund (equity), 4 income, 5 expense.
// - The tree is at most three levels deep. Entries go to ledgers only.

const MAX_DEPTH = 3;

const natureByDigit: Readonly<Record<string, AccountNature>> = {
  "1": "ASSET",
  "2": "LIABILITY",
  "3": "EQUITY",
  "4": "INCOME",
  "5": "EXPENSE",
};

const natureOf = (code: string): AccountNature | null => natureByDigit[code.charAt(0)] ?? null;

// The ledger types each nature allows. CASH and BANK ledgers are the ones a
// payment or receipt voucher must touch (step 9b).
const typesByNature: Readonly<Record<AccountNature, readonly AccountType[]>> = {
  ASSET: ["CASH", "BANK", "RECEIVABLE", "OTHER"],
  LIABILITY: ["PAYABLE", "OTHER"],
  EQUITY: ["OTHER"],
  INCOME: ["INCOME"],
  EXPENSE: ["EXPENSE"],
};

const typeFits = (nature: AccountNature, type: AccountType): boolean =>
  typesByNature[nature].includes(type);

const defaultType = (nature: AccountNature): AccountType =>
  nature === "INCOME" ? "INCOME" : nature === "EXPENSE" ? "EXPENSE" : "OTHER";

// Only balance-sheet accounts carry a balance into a new year.
const takesOpeningBalance = (nature: AccountNature): boolean =>
  nature === "ASSET" || nature === "LIABILITY" || nature === "EQUITY";

const group = (code: string, name: string, parentCode: string | null = null): StandardAccount => ({
  code,
  name,
  parentCode,
  isGroup: true,
  accountType: null,
});
const ledger = (
  code: string,
  name: string,
  parentCode: string,
  accountType: AccountType,
): StandardAccount => ({
  code,
  name,
  parentCode,
  isGroup: false,
  accountType,
});

// The starting chart a branch can load when it has no accounts yet.
// Parents come before their children.
const STANDARD_CHART: readonly StandardAccount[] = [
  group("1000", "Assets"),
  ledger("1100", "Cash in hand", "1000", "CASH"),
  group("1200", "Bank accounts", "1000"),
  ledger("1300", "Fees receivable", "1000", "RECEIVABLE"),
  ledger("1400", "Salary advances to staff", "1000", "RECEIVABLE"),
  ledger("1500", "Furniture and equipment", "1000", "OTHER"),
  group("2000", "Liabilities"),
  ledger("2100", "Salaries payable", "2000", "PAYABLE"),
  ledger("2200", "Other payables", "2000", "PAYABLE"),
  ledger("2300", "Fees received in advance", "2000", "OTHER"),
  group("3000", "Fund"),
  ledger("3100", "General fund", "3000", "OTHER"),
  ledger("3200", "Accumulated surplus", "3000", "OTHER"),
  group("4000", "Income"),
  ledger("4100", "Tuition fee", "4000", "INCOME"),
  ledger("4200", "Admission fee", "4000", "INCOME"),
  ledger("4300", "Exam fee", "4000", "INCOME"),
  ledger("4400", "Session fee", "4000", "INCOME"),
  ledger("4500", "Late fine", "4000", "INCOME"),
  ledger("4600", "Donations", "4000", "INCOME"),
  ledger("4900", "Other income", "4000", "INCOME"),
  group("5000", "Expenses"),
  ledger("5100", "Salaries and allowances", "5000", "EXPENSE"),
  ledger("5200", "Rent", "5000", "EXPENSE"),
  ledger("5300", "Utilities", "5000", "EXPENSE"),
  ledger("5400", "Stationery and printing", "5000", "EXPENSE"),
  ledger("5500", "Repairs and maintenance", "5000", "EXPENSE"),
  ledger("5600", "Food and boarding", "5000", "EXPENSE"),
  ledger("5700", "Transport", "5000", "EXPENSE"),
  ledger("5800", "Exam expenses", "5000", "EXPENSE"),
  ledger("5900", "Miscellaneous expenses", "5000", "EXPENSE"),
];

const byCode = (left: Account, right: Account): number => left.code.localeCompare(right.code);

// The accounts in tree order (each parent followed by its children, by code)
// with their depth, 1 at the top. An account whose parent is missing is
// treated as a top account.
const treeOrder = (accounts: readonly Account[]): AccountRow[] => {
  const ids = new Set(accounts.map((account) => account.id));
  const children = new Map<string | null, Account[]>();
  for (const account of accounts) {
    const key = account.parentId !== null && ids.has(account.parentId) ? account.parentId : null;
    children.set(key, [...(children.get(key) ?? []), account]);
  }
  const rows: AccountRow[] = [];
  const visit = (parentId: string | null, depth: number) => {
    for (const account of [...(children.get(parentId) ?? [])].sort(byCode)) {
      rows.push({ ...account, depth });
      visit(account.id, depth + 1);
    }
  };
  visit(null, 1);
  return rows;
};

// The depth of an account (1 at the top), following parents.
const depthOf = (accountId: string, accounts: ReadonlyMap<string, Account>): number => {
  let depth = 0;
  let current = accounts.get(accountId);
  while (current && depth <= accounts.size) {
    depth += 1;
    current = current.parentId === null ? undefined : accounts.get(current.parentId);
  }
  return depth;
};

// How many levels an account and its descendants take: 1 for an account
// without children.
const heightOf = (accountId: string, accounts: readonly Account[]): number => {
  const below = accounts.filter((account) => account.parentId === accountId);
  return 1 + Math.max(0, ...below.map((account) => heightOf(account.id, accounts)));
};

// True when candidateId is the account itself or one of its descendants.
const isWithin = (
  candidateId: string,
  accountId: string,
  accounts: ReadonlyMap<string, Account>,
): boolean => {
  let current = accounts.get(candidateId);
  let steps = 0;
  while (current && steps <= accounts.size) {
    if (current.id === accountId) return true;
    current = current.parentId === null ? undefined : accounts.get(current.parentId);
    steps += 1;
  }
  return false;
};

export {
  defaultType,
  depthOf,
  heightOf,
  isWithin,
  MAX_DEPTH,
  natureOf,
  STANDARD_CHART,
  takesOpeningBalance,
  treeOrder,
  typeFits,
  typesByNature,
};
