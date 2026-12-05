import type { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { treeOrder } from "../accounting/accounting.chart";
import type { Account, AccountRow, FiscalYear } from "../accounting/accounting.interface";
import { prismaAccountingRepository } from "../accounting/accounting.service";
import type {
  AccountingReport,
  AccountingReportRepository,
  Cell,
  PostedLine,
  ReportBranch,
  ReportTable,
} from "./accounting-report.interface";

// General accounting, step 9c: reports for one branch within one fiscal
// year. See docs/ACCOUNTING.md#reports.
// - Only posted vouchers count, and reversed ones with their reversals.
// - An account's balance at a date is its opening balance for the fiscal
//   year plus every counted line from the year's start to that date.
// - Balances are debit minus credit in paisa; "Dr" or "Cr" says which side.

const signatures = ["Prepared by", "Accountant", "Head of institution"] as const;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());
const cents = (value: number): number => Math.round(value * 100);
const money = (paisa: number): number => paisa / 100;
const isoDay = (value: Date): string => value.toISOString().slice(0, 10);
const fileName = (...parts: string[]): string => `${parts.join("-")}.csv`.replace(/[\s/\\]+/g, "_");

// "1,234.50 Dr", "80.00 Cr" or "0.00".
const balanceText = (paisa: number): string => {
  if (paisa === 0) return "0.00";
  const amount = (Math.abs(paisa) / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${amount} ${paisa > 0 ? "Dr" : "Cr"}`;
};

const fail = (status: number, code: string, message: string): AppError =>
  new AppError(status, message, { code });

const isCashOrBank = (account: Account): boolean =>
  !account.isGroup && (account.accountType === "CASH" || account.accountType === "BANK");

// ------------------------------------------------------------- repository

const prismaAccountingReportRepository: AccountingReportRepository = {
  async findBranch(branchId) {
    const row = await prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, name: true, organization: { select: { name: true } } },
    });
    return row ? { id: row.id, name: row.name, organizationName: row.organization.name } : null;
  },
  listAccounts: (branchId) => prismaAccountingRepository.listAccounts(branchId),
  listFiscalYears: (branchId) => prismaAccountingRepository.listFiscalYears(branchId),
  listOpenings: (fiscalYearId) => prismaAccountingRepository.listOpenings(fiscalYearId),
  async postedLines(branchId, from, to) {
    const orderBy: Prisma.VoucherLineOrderByWithRelationInput[] = [
      { voucher: { date: "asc" } },
      { voucher: { createdAt: "asc" } },
    ];
    const rows = await prisma.voucherLine.findMany({
      where: {
        voucher: { branchId, status: { in: ["POSTED", "REVERSED"] }, date: { gte: from, lte: to } },
      },
      select: {
        accountId: true,
        description: true,
        debit: true,
        credit: true,
        voucher: {
          select: {
            id: true,
            voucherNo: true,
            type: true,
            date: true,
            partyName: true,
            narration: true,
            reference: true,
          },
        },
      },
      orderBy,
    });
    return rows.map((row) => ({
      voucherId: row.voucher.id,
      voucherNo: row.voucher.voucherNo,
      type: row.voucher.type,
      date: row.voucher.date,
      partyName: row.voucher.partyName,
      narration: row.voucher.narration,
      reference: row.voucher.reference,
      accountId: row.accountId,
      description: row.description,
      debit: toNumber(row.debit),
      credit: toNumber(row.credit),
    }));
  },
};

// ------------------------------------------------------------ the books

// Everything a report needs: the year holding the range, the accounts, each
// account's balance when the range starts, and the lines inside the range.
type Books = Readonly<{
  branch: ReportBranch;
  year: FiscalYear;
  from: Date;
  to: Date;
  accounts: readonly AccountRow[];
  byId: ReadonlyMap<string, AccountRow>;
  // Debit minus credit in paisa when the range starts.
  startBalance: (accountId: string) => number;
  // Debit minus credit in paisa when the range ends.
  endBalance: (accountId: string) => number;
  // Lines inside the range, oldest first.
  lines: readonly PostedLine[];
  // Every line of a voucher, for the other side of an entry.
  voucherLines: ReadonlyMap<string, readonly PostedLine[]>;
}>;

const buildBooks = (
  branch: ReportBranch,
  year: FiscalYear,
  from: Date,
  to: Date,
  accounts: readonly Account[],
  openings: readonly { accountId: string; debit: number; credit: number }[],
  yearLines: readonly PostedLine[],
): Books => {
  const rows = treeOrder(accounts);
  const start = new Map<string, number>();
  const add = (map: Map<string, number>, accountId: string, paisa: number) =>
    map.set(accountId, (map.get(accountId) ?? 0) + paisa);
  for (const opening of openings)
    add(start, opening.accountId, cents(opening.debit) - cents(opening.credit));
  const lines: PostedLine[] = [];
  const voucherLines = new Map<string, PostedLine[]>();
  for (const line of yearLines) {
    voucherLines.set(line.voucherId, [...(voucherLines.get(line.voucherId) ?? []), line]);
    if (line.date < from) add(start, line.accountId, cents(line.debit) - cents(line.credit));
    else if (line.date <= to) lines.push(line);
  }
  const end = new Map(start);
  for (const line of lines) add(end, line.accountId, cents(line.debit) - cents(line.credit));
  return {
    branch,
    year,
    from,
    to,
    accounts: rows,
    byId: new Map(rows.map((row) => [row.id, row])),
    startBalance: (accountId) => start.get(accountId) ?? 0,
    endBalance: (accountId) => end.get(accountId) ?? 0,
    lines,
    voucherLines,
  };
};

const rangeLine = (books: Books): string =>
  `${isoDay(books.from)} to ${isoDay(books.to)} · fiscal year ${books.year.name}`;

// The other accounts of an entry: "Rent", or "Rent, Utilities".
const otherSide = (books: Books, line: PostedLine): string => {
  const others = (books.voucherLines.get(line.voucherId) ?? []).filter(
    (entry) => entry.accountId !== line.accountId && entry.debit > 0 !== line.debit > 0,
  );
  const names = [
    ...new Set(others.map((entry) => books.byId.get(entry.accountId)?.name ?? "")),
  ].filter(Boolean);
  return names.join(", ");
};

// One ledger's movements with a running balance.
const ledgerTable = (
  books: Books,
  account: AccountRow,
  options: Readonly<{ debitLabel: string; creditLabel: string; withReference: boolean }>,
): ReportTable => {
  let balance = books.startBalance(account.id);
  let debitTotal = 0;
  let creditTotal = 0;
  const reference: Cell[] = options.withReference ? [""] : [];
  const rows: Cell[][] = [
    [isoDay(books.from), "", "Opening balance", ...reference, "", "", balanceText(balance)],
  ];
  for (const line of books.lines.filter((entry) => entry.accountId === account.id)) {
    balance += cents(line.debit) - cents(line.credit);
    debitTotal += cents(line.debit);
    creditTotal += cents(line.credit);
    const detail = line.description ?? line.partyName ?? line.narration;
    const particulars = [otherSide(books, line), detail].filter(Boolean).join(" — ");
    rows.push([
      isoDay(line.date),
      line.voucherNo,
      particulars,
      ...(options.withReference ? [line.reference ?? ""] : []),
      line.debit ? line.debit : "",
      line.credit ? line.credit : "",
      balanceText(balance),
    ]);
  }
  rows.push(["", "", "Total", ...reference, money(debitTotal), money(creditTotal), ""]);
  rows.push([isoDay(books.to), "", "Closing balance", ...reference, "", "", balanceText(balance)]);
  return {
    title: `${account.code} ${account.name}`,
    columns: [
      "Date",
      "Voucher",
      "Particulars",
      ...(options.withReference ? ["Cheque / ref."] : []),
      options.debitLabel,
      options.creditLabel,
      "Balance",
    ],
    rows,
  };
};

const report = (
  books: Books,
  title: string,
  summary: string,
  tables: readonly ReportTable[],
  file: string,
): AccountingReport => ({
  heading: [books.branch.organizationName, books.branch.name, title, rangeLine(books)],
  summary,
  tables,
  fileName: fileName(file, books.branch.name, isoDay(books.from), isoDay(books.to)),
  signatures,
});

const ledgerReport = (books: Books, account: AccountRow): AccountingReport => {
  const table = ledgerTable(books, account, {
    debitLabel: "Debit",
    creditLabel: "Credit",
    withReference: false,
  });
  const count = table.rows.length - 3;
  return report(
    books,
    `Ledger — ${account.code} ${account.name}`,
    `${count} entr${count === 1 ? "y" : "ies"}. Opening ${balanceText(books.startBalance(account.id))}, closing ${balanceText(books.endBalance(account.id))}.`,
    [table],
    `ledger-${account.code}`,
  );
};

const bookReport = (
  books: Books,
  kind: "cash" | "bank",
  accounts: readonly AccountRow[],
): AccountingReport => {
  const tables = accounts.map((account) =>
    ledgerTable(books, account, {
      debitLabel: "Receipt",
      creditLabel: "Payment",
      withReference: kind === "bank",
    }),
  );
  const closing = accounts.reduce((sum, account) => sum + books.endBalance(account.id), 0);
  return report(
    books,
    kind === "cash" ? "Cash book" : "Bank book",
    `${accounts.length} ${kind} ledger${accounts.length === 1 ? "" : "s"}. Closing ${kind === "cash" ? "cash" : "bank balance"}: ${balanceText(closing)}.`,
    tables,
    `${kind}-book`,
  );
};

// Each ledger's balance on the last day, with group subtotals.
const trialBalanceReport = (books: Books): AccountingReport => {
  const debitOf = (paisa: number) => Math.max(paisa, 0);
  const creditOf = (paisa: number) => Math.max(-paisa, 0);
  const ledgers = books.accounts.filter(
    (account) => !account.isGroup && books.endBalance(account.id) !== 0,
  );
  const ancestors = (account: AccountRow): string[] => {
    const chain: string[] = [];
    let parent = account.parentId === null ? undefined : books.byId.get(account.parentId);
    while (parent && chain.length <= books.accounts.length) {
      chain.push(parent.id);
      parent = parent.parentId === null ? undefined : books.byId.get(parent.parentId);
    }
    return chain;
  };
  const subtotal = new Map<string, { debit: number; credit: number }>();
  for (const ledger of ledgers) {
    const balance = books.endBalance(ledger.id);
    for (const groupId of ancestors(ledger)) {
      const current = subtotal.get(groupId) ?? { debit: 0, credit: 0 };
      subtotal.set(groupId, {
        debit: current.debit + debitOf(balance),
        credit: current.credit + creditOf(balance),
      });
    }
  }
  const indent = (account: AccountRow) => `${"  ".repeat(account.depth - 1)}${account.name}`;
  const rows: Cell[][] = [];
  let debitTotal = 0;
  let creditTotal = 0;
  for (const account of books.accounts) {
    if (account.isGroup) {
      const total = subtotal.get(account.id);
      if (total)
        rows.push([
          account.code,
          indent(account).toUpperCase(),
          money(total.debit),
          money(total.credit),
        ]);
      continue;
    }
    const balance = books.endBalance(account.id);
    if (balance === 0) continue;
    debitTotal += debitOf(balance);
    creditTotal += creditOf(balance);
    rows.push([
      account.code,
      indent(account),
      debitOf(balance) ? money(debitOf(balance)) : "",
      creditOf(balance) ? money(creditOf(balance)) : "",
    ]);
  }
  rows.push(["", "Total", money(debitTotal), money(creditTotal)]);
  const difference = debitTotal - creditTotal;
  return {
    heading: [
      books.branch.organizationName,
      books.branch.name,
      "Trial balance",
      `As on ${isoDay(books.to)} · fiscal year ${books.year.name}`,
    ],
    summary:
      difference === 0
        ? `Debit and credit agree: ${money(debitTotal).toFixed(2)} each.`
        : `Debit and credit differ by ${(Math.abs(difference) / 100).toFixed(2)}; check the opening balances.`,
    tables: [
      {
        title: "Trial balance",
        columns: ["Code", "Account", "Debit", "Credit"],
        rows,
        note: "Group rows (in capitals) show the totals of the ledgers under them and are not added again.",
      },
    ],
    fileName: fileName("trial-balance", books.branch.name, isoDay(books.to)),
    signatures,
  };
};

// Movements in the range on the income and expense ledgers.
const incomeExpenditure = (books: Books) => {
  const moved = new Map<string, number>();
  for (const line of books.lines) {
    moved.set(
      line.accountId,
      (moved.get(line.accountId) ?? 0) + cents(line.debit) - cents(line.credit),
    );
  }
  const pick = (nature: "INCOME" | "EXPENSE") =>
    books.accounts
      .filter(
        (account) =>
          !account.isGroup && account.nature === nature && (moved.get(account.id) ?? 0) !== 0,
      )
      .map((account) => ({
        account,
        // Income is earned on the credit side, expense spent on the debit side.
        amount: nature === "INCOME" ? -(moved.get(account.id) ?? 0) : (moved.get(account.id) ?? 0),
      }));
  const income = pick("INCOME");
  const expense = pick("EXPENSE");
  const total = (list: { amount: number }[]) => list.reduce((sum, entry) => sum + entry.amount, 0);
  return { income, expense, incomeTotal: total(income), expenseTotal: total(expense) };
};

const surplusText = (paisa: number): string =>
  paisa >= 0 ? `Surplus ${(paisa / 100).toFixed(2)}` : `Deficit ${(-paisa / 100).toFixed(2)}`;

const incomeExpenditureReport = (books: Books): AccountingReport => {
  const { income, expense, incomeTotal, expenseTotal } = incomeExpenditure(books);
  const table = (
    title: string,
    list: { account: AccountRow; amount: number }[],
    total: number,
  ): ReportTable => ({
    title,
    columns: ["Code", "Account", "Amount"],
    rows: [
      ...list.map((entry) => [entry.account.code, entry.account.name, money(entry.amount)]),
      ["", "Total", money(total)],
    ],
  });
  return report(
    books,
    "Income and expenditure",
    `Income ${money(incomeTotal).toFixed(2)}, expenditure ${money(expenseTotal).toFixed(2)}. ${surplusText(incomeTotal - expenseTotal)}.`,
    [table("Income", income, incomeTotal), table("Expenditure", expense, expenseTotal)],
    "income-expenditure",
  );
};

// Money that came into and went out of cash and bank, by the account on the
// other side. Moves between cash and bank are left out.
const receiptsPaymentsReport = (books: Books): AccountingReport => {
  const cashAccounts = books.accounts.filter(isCashOrBank);
  const cashIds = new Set(cashAccounts.map((account) => account.id));
  const receipts = new Map<string, number>();
  const payments = new Map<string, number>();
  const byVoucher = new Map<string, PostedLine[]>();
  for (const line of books.lines)
    byVoucher.set(line.voucherId, [...(byVoucher.get(line.voucherId) ?? []), line]);
  for (const lines of byVoucher.values()) {
    if (!lines.some((line) => cashIds.has(line.accountId))) continue;
    for (const line of lines) {
      if (cashIds.has(line.accountId)) continue;
      if (line.credit)
        receipts.set(line.accountId, (receipts.get(line.accountId) ?? 0) + cents(line.credit));
      if (line.debit)
        payments.set(line.accountId, (payments.get(line.accountId) ?? 0) + cents(line.debit));
    }
  }
  const listOf = (map: Map<string, number>) =>
    books.accounts
      .filter((account) => map.has(account.id))
      .map((account) => ({ account, amount: map.get(account.id) ?? 0 }));
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const opening = sum(cashAccounts.map((account) => books.startBalance(account.id)));
  const closing = sum(cashAccounts.map((account) => books.endBalance(account.id)));
  const receiptList = listOf(receipts);
  const paymentList = listOf(payments);
  const receiptTotal = sum(receiptList.map((entry) => entry.amount));
  const paymentTotal = sum(paymentList.map((entry) => entry.amount));
  const balances = (
    title: string,
    pick: (accountId: string) => number,
    total: number,
  ): ReportTable => ({
    title,
    columns: ["Code", "Account", "Balance"],
    rows: [
      ...cashAccounts.map((account) => [account.code, account.name, balanceText(pick(account.id))]),
      ["", "Total", balanceText(total)],
    ],
  });
  const amounts = (
    title: string,
    list: { account: AccountRow; amount: number }[],
    total: number,
  ): ReportTable => ({
    title,
    columns: ["Code", "Account", "Amount"],
    rows: [
      ...list.map((entry) => [entry.account.code, entry.account.name, money(entry.amount)]),
      ["", "Total", money(total)],
    ],
  });
  return report(
    books,
    "Receipts and payments",
    `Opening cash and bank ${balanceText(opening)} + receipts ${money(receiptTotal).toFixed(2)} − payments ${money(paymentTotal).toFixed(2)} = closing ${balanceText(closing)}.`,
    [
      balances("Opening cash and bank", books.startBalance, opening),
      amounts("Receipts", receiptList, receiptTotal),
      amounts("Payments", paymentList, paymentTotal),
      balances("Closing cash and bank", books.endBalance, closing),
    ],
    "receipts-payments",
  );
};

// Assets against liabilities, fund and this year's surplus, on the last day.
const balanceSheetReport = (books: Books): AccountingReport => {
  const { incomeTotal, expenseTotal } = incomeExpenditure(books);
  const surplus = incomeTotal - expenseTotal;
  const side = (natures: readonly AccountRow["nature"][], sign: 1 | -1) =>
    books.accounts
      .filter(
        (account) =>
          !account.isGroup &&
          natures.includes(account.nature) &&
          books.endBalance(account.id) !== 0,
      )
      .map((account) => ({ account, amount: sign * books.endBalance(account.id) }));
  const assets = side(["ASSET"], 1);
  const claims = side(["LIABILITY", "EQUITY"], -1);
  const sum = (list: { amount: number }[]) =>
    list.reduce((total, entry) => total + entry.amount, 0);
  const assetTotal = sum(assets);
  const claimTotal = sum(claims) + surplus;
  const row = (entry: { account: AccountRow; amount: number }): Cell[] => [
    entry.account.code,
    entry.account.name,
    money(entry.amount),
  ];
  const difference = assetTotal - claimTotal;
  return {
    heading: [
      books.branch.organizationName,
      books.branch.name,
      "Balance sheet",
      `As on ${isoDay(books.to)} · fiscal year ${books.year.name}`,
    ],
    summary:
      difference === 0
        ? `Assets ${money(assetTotal).toFixed(2)} = liabilities, fund and surplus.`
        : `Assets and liabilities differ by ${(Math.abs(difference) / 100).toFixed(2)}; check the opening balances.`,
    tables: [
      {
        title: "Assets",
        columns: ["Code", "Account", "Amount"],
        rows: [...assets.map(row), ["", "Total assets", money(assetTotal)]],
      },
      {
        title: "Liabilities and fund",
        columns: ["Code", "Account", "Amount"],
        rows: [
          ...claims.map(row),
          ["", `${surplus >= 0 ? "Surplus" : "Deficit"} for the year to date`, money(surplus)],
          ["", "Total liabilities and fund", money(claimTotal)],
        ],
        note: "The surplus is this year's income less expenditure up to the date.",
      },
    ],
    fileName: fileName("balance-sheet", books.branch.name, isoDay(books.to)),
    signatures,
  };
};

// ---------------------------------------------------------------- service

type AccountingReportServiceOptions = Readonly<{ repository?: AccountingReportRepository }>;

const createAccountingReportService = (options: AccountingReportServiceOptions = {}) => {
  const repository = options.repository ?? prismaAccountingReportRepository;

  const load = async (branchId: string, from: Date | null, to: Date): Promise<Books> => {
    const branch = await repository.findBranch(branchId);
    if (!branch) throw fail(404, "REPORT_BRANCH_NOT_FOUND", "The branch was not found");
    const anchor = from ?? to;
    const year = (await repository.listFiscalYears(branchId)).find(
      (entry) => entry.startDate <= anchor && anchor <= entry.endDate,
    );
    if (!year) {
      throw fail(
        409,
        "REPORT_NO_FISCAL_YEAR",
        `No fiscal year of this branch covers ${isoDay(anchor)}`,
      );
    }
    if (to > year.endDate) {
      throw fail(
        400,
        "REPORT_RANGE_ACROSS_YEARS",
        `A report stays inside one fiscal year; ${year.name} ends on ${isoDay(year.endDate)}`,
      );
    }
    const start = from ?? year.startDate;
    const [accounts, openings, lines] = await Promise.all([
      repository.listAccounts(branchId),
      repository.listOpenings(year.id),
      repository.postedLines(branchId, year.startDate, to),
    ]);
    return buildBooks(branch, year, start, to, accounts, openings, lines);
  };

  const ledger = async (branchId: string, accountId: string, from: Date, to: Date) => {
    const books = await load(branchId, from, to);
    const account = books.byId.get(accountId);
    if (!account || account.isGroup) {
      throw fail(404, "REPORT_ACCOUNT_NOT_FOUND", "Choose a ledger of this branch");
    }
    return ledgerReport(books, account);
  };

  const book = async (
    branchId: string,
    kind: "cash" | "bank",
    accountId: string | undefined,
    from: Date,
    to: Date,
  ) => {
    const books = await load(branchId, from, to);
    const type = kind === "cash" ? "CASH" : "BANK";
    const all = books.accounts.filter(
      (account) => !account.isGroup && account.accountType === type,
    );
    const chosen =
      accountId === undefined ? all : all.filter((account) => account.id === accountId);
    if (accountId !== undefined && chosen.length === 0) {
      throw fail(404, "REPORT_ACCOUNT_NOT_FOUND", `Choose a ${kind} ledger of this branch`);
    }
    if (chosen.length === 0) {
      throw fail(
        409,
        "REPORT_NO_BOOK",
        `This branch has no ${kind} ledger; add one in the chart of accounts`,
      );
    }
    return bookReport(books, kind, chosen);
  };

  return {
    ledger,
    cashBook: (branchId: string, accountId: string | undefined, from: Date, to: Date) =>
      book(branchId, "cash", accountId, from, to),
    bankBook: (branchId: string, accountId: string | undefined, from: Date, to: Date) =>
      book(branchId, "bank", accountId, from, to),
    trialBalance: async (branchId: string, date: Date) =>
      trialBalanceReport(await load(branchId, null, date)),
    incomeExpenditure: async (branchId: string, from: Date, to: Date) =>
      incomeExpenditureReport(await load(branchId, from, to)),
    receiptsPayments: async (branchId: string, from: Date, to: Date) =>
      receiptsPaymentsReport(await load(branchId, from, to)),
    balanceSheet: async (branchId: string, date: Date) =>
      balanceSheetReport(await load(branchId, null, date)),
  };
};

const accountingReportService = createAccountingReportService();

export {
  accountingReportService,
  balanceText,
  buildBooks,
  createAccountingReportService,
  prismaAccountingReportRepository,
};
export type { AccountingReportServiceOptions };
