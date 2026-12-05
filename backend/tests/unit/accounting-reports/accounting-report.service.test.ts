import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/accounting-reports/accounting-report.controller";
import type {
  AccountingReportRepository,
  PostedLine,
} from "../../../src/modules/accounting-reports/accounting-report.interface";
import router from "../../../src/modules/accounting-reports/accounting-report.routes";
import {
  balanceText,
  createAccountingReportService,
} from "../../../src/modules/accounting-reports/accounting-report.service";
import { natureOf } from "../../../src/modules/accounting/accounting.chart";
import type { Account, FiscalYear } from "../../../src/modules/accounting/accounting.interface";

const BRANCH = "11111111-1111-4111-8111-111111111111";
const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const account = (
  code: string,
  parentCode: string | null,
  overrides: Partial<Account> = {},
): Account => ({
  id: `a${code}`,
  branchId: BRANCH,
  parentId: parentCode ? `a${parentCode}` : null,
  code,
  name: `Name ${code}`,
  nature: natureOf(code) ?? "ASSET",
  isGroup: false,
  accountType: "OTHER",
  isActive: true,
  childCount: 0,
  usageCount: 0,
  ...overrides,
});
const group = (code: string) => account(code, null, { isGroup: true, accountType: null });

const ACCOUNTS: Account[] = [
  group("1000"),
  account("1100", "1000", { accountType: "CASH", name: "Cash" }),
  account("1210", "1000", { accountType: "BANK", name: "Bank" }),
  account("1300", "1000", { accountType: "RECEIVABLE", name: "Receivable" }),
  group("3000"),
  account("3100", "3000", { name: "Fund" }),
  group("4000"),
  account("4100", "4000", { accountType: "INCOME", name: "Tuition" }),
  group("5000"),
  account("5200", "5000", { accountType: "EXPENSE", name: "Rent" }),
];

const year: FiscalYear = {
  id: "fy26",
  branchId: BRANCH,
  name: "2026",
  startDate: d("2026-01-01"),
  endDate: d("2026-12-31"),
  isClosed: false,
  voucherCount: 0,
  openingCount: 2,
};

let serial = 0;
const voucher = (
  date: string,
  no: string,
  entries: [string, number, number][],
  extra: Partial<PostedLine> = {},
) => {
  const voucherId = `v${++serial}`;
  return entries.map(
    ([code, debit, credit]): PostedLine => ({
      voucherId,
      voucherNo: no,
      type: "JOURNAL",
      date: d(date),
      partyName: null,
      narration: null,
      reference: null,
      accountId: `a${code}`,
      description: null,
      debit,
      credit,
      ...extra,
    }),
  );
};

const LINES: PostedLine[] = [
  ...voucher("2026-01-10", "RV-2026-0001", [
    ["1100", 500, 0],
    ["4100", 0, 500],
  ]),
  ...voucher(
    "2026-02-05",
    "EV-2026-0001",
    [
      ["5200", 200, 0],
      ["1100", 0, 200],
    ],
    { partyName: "Landlord" },
  ),
  ...voucher(
    "2026-03-01",
    "CV-2026-0001",
    [
      ["1210", 300, 0],
      ["1100", 0, 300],
    ],
    { reference: "DEP-1" },
  ),
  ...voucher("2026-03-15", "JV-2026-0001", [
    ["1300", 100, 0],
    ["4100", 0, 100],
  ]),
];

const harness = (accounts: Account[] = ACCOUNTS) => {
  const repository: AccountingReportRepository = {
    findBranch: async (branchId) =>
      branchId === BRANCH
        ? { id: BRANCH, name: "Mugda", organizationName: "School Management System" }
        : null,
    listAccounts: async () => accounts,
    listFiscalYears: async () => [year],
    listOpenings: async () => [
      { accountId: "a1100", debit: 1000, credit: 0 },
      { accountId: "a3100", debit: 0, credit: 1000 },
    ],
    postedLines: async (_branchId, from, to) =>
      LINES.filter((line) => line.date >= from && line.date <= to),
  };
  return createAccountingReportService({ repository });
};

describe("accounting reports", () => {
  it("writes balances with their side", () => {
    assert.equal(balanceText(0), "0.00");
    assert.equal(balanceText(123450), "1,234.50 Dr");
    assert.equal(balanceText(-8000), "80.00 Cr");
  });

  it("shows a ledger with its opening, entries and closing balance", async () => {
    const report = await harness().ledger(BRANCH, "a1100", d("2026-02-01"), d("2026-12-31"));
    assert.deepEqual(report.heading, [
      "School Management System",
      "Mugda",
      "Ledger — 1100 Cash",
      "2026-02-01 to 2026-12-31 · fiscal year 2026",
    ]);
    assert.deepEqual(report.tables[0]?.rows, [
      ["2026-02-01", "", "Opening balance", "", "", "1,500.00 Dr"],
      ["2026-02-05", "EV-2026-0001", "Rent — Landlord", "", 200, "1,300.00 Dr"],
      ["2026-03-01", "CV-2026-0001", "Bank", "", 300, "1,000.00 Dr"],
      ["", "", "Total", 0, 500, ""],
      ["2026-12-31", "", "Closing balance", "", "", "1,000.00 Dr"],
    ]);
    assert.equal(report.fileName, "ledger-1100-Mugda-2026-02-01-2026-12-31.csv");
    await assert.rejects(
      harness().ledger(BRANCH, "a1000", d("2026-01-01"), d("2026-12-31")),
      hasCode("REPORT_ACCOUNT_NOT_FOUND"),
    );
  });

  it("keeps cash and bank books with receipt and payment columns", async () => {
    const bank = await harness().bankBook(BRANCH, undefined, d("2026-01-01"), d("2026-12-31"));
    assert.deepEqual(bank.tables[0]?.columns, [
      "Date",
      "Voucher",
      "Particulars",
      "Cheque / ref.",
      "Receipt",
      "Payment",
      "Balance",
    ]);
    assert.deepEqual(bank.tables[0]?.rows[1], [
      "2026-03-01",
      "CV-2026-0001",
      "Cash",
      "DEP-1",
      300,
      "",
      "300.00 Dr",
    ]);
    const cash = await harness().cashBook(BRANCH, undefined, d("2026-01-01"), d("2026-12-31"));
    assert.match(cash.summary, /Closing cash: 1,000\.00 Dr/);
    await assert.rejects(
      harness(ACCOUNTS.filter((entry) => entry.code !== "1210")).bankBook(
        BRANCH,
        undefined,
        d("2026-01-01"),
        d("2026-12-31"),
      ),
      hasCode("REPORT_NO_BOOK"),
    );
  });

  it("balances the trial balance with group subtotals", async () => {
    const report = await harness().trialBalance(BRANCH, d("2026-12-31"));
    const rows = report.tables[0]?.rows ?? [];
    assert.deepEqual(rows[0], ["1000", "NAME 1000", 1400, 0]);
    assert.ok(rows.some((row) => row[0] === "4100" && row[3] === 600));
    assert.deepEqual(rows.at(-1), ["", "Total", 1600, 1600]);
    assert.match(report.summary, /agree: 1600\.00 each/);
    // In March only the opening and January to March count.
    const early = await harness().trialBalance(BRANCH, d("2026-01-31"));
    assert.deepEqual(early.tables[0]?.rows.at(-1), ["", "Total", 1500, 1500]);
  });

  it("shows income, expenditure and the surplus", async () => {
    const report = await harness().incomeExpenditure(BRANCH, d("2026-01-01"), d("2026-12-31"));
    assert.deepEqual(report.tables[0]?.rows, [
      ["4100", "Tuition", 600],
      ["", "Total", 600],
    ]);
    assert.deepEqual(report.tables[1]?.rows, [
      ["5200", "Rent", 200],
      ["", "Total", 200],
    ]);
    assert.match(report.summary, /Surplus 400\.00/);
  });

  it("lists receipts and payments through cash and bank, leaving out contra and journal", async () => {
    const report = await harness().receiptsPayments(BRANCH, d("2026-01-01"), d("2026-12-31"));
    const [opening, receipts, payments, closing] = report.tables;
    assert.deepEqual(opening?.rows.at(-1), ["", "Total", "1,000.00 Dr"]);
    assert.deepEqual(receipts?.rows, [
      ["4100", "Tuition", 500],
      ["", "Total", 500],
    ]);
    assert.deepEqual(payments?.rows, [
      ["5200", "Rent", 200],
      ["", "Total", 200],
    ]);
    assert.deepEqual(closing?.rows.at(-1), ["", "Total", "1,300.00 Dr"]);
  });

  it("balances the balance sheet with the year's surplus", async () => {
    const report = await harness().balanceSheet(BRANCH, d("2026-12-31"));
    assert.deepEqual(report.tables[0]?.rows.at(-1), ["", "Total assets", 1400]);
    assert.deepEqual(report.tables[1]?.rows, [
      ["3100", "Fund", 1000],
      ["", "Surplus for the year to date", 400],
      ["", "Total liabilities and fund", 1400],
    ]);
    assert.match(report.summary, /Assets 1400\.00 = liabilities/);
  });

  it("stays inside one fiscal year", async () => {
    await assert.rejects(
      harness().incomeExpenditure(BRANCH, d("2025-12-01"), d("2026-01-31")),
      hasCode("REPORT_NO_FISCAL_YEAR"),
    );
    await assert.rejects(
      harness().incomeExpenditure(BRANCH, d("2026-12-01"), d("2027-01-31")),
      hasCode("REPORT_RANGE_ACROSS_YEARS"),
    );
    await assert.rejects(
      harness().trialBalance("other", d("2026-01-31")),
      hasCode("REPORT_BRANCH_NOT_FOUND"),
    );
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "GET /branches/:branchId/ledger": "getLedgerReport",
      "GET /branches/:branchId/cash-book": "getCashBook",
      "GET /branches/:branchId/bank-book": "getBankBook",
      "GET /branches/:branchId/trial-balance": "getTrialBalance",
      "GET /branches/:branchId/income-expenditure": "getIncomeExpenditure",
      "GET /branches/:branchId/receipts-payments": "getReceiptsPayments",
      "GET /branches/:branchId/balance-sheet": "getBalanceSheet",
    };
    const handlers = new Map<unknown, string>(
      Object.entries(controller).map(([name, handler]) => [handler, name]),
    );
    const seen: string[] = [];
    for (const layer of (router as unknown as { stack: Layer[] }).stack) {
      if (!layer.route) continue;
      const routeKey = `${Object.keys(layer.route.methods)[0]?.toUpperCase()} ${layer.route.path}`;
      seen.push(routeKey);
      const names = layer.route.stack
        .map((entry) => handlers.get(entry.handle))
        .filter((name): name is string => name !== undefined);
      assert.deepEqual(names, [expected[routeKey]], routeKey);
    }
    assert.deepEqual([...seen].sort(), Object.keys(expected).sort());
  });
});
