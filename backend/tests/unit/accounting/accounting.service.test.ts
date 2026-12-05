import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  natureOf,
  STANDARD_CHART,
  treeOrder,
  typeFits,
} from "../../../src/modules/accounting/accounting.chart";
import * as controller from "../../../src/modules/accounting/accounting.controller";
import type {
  Account,
  AccountingRepository,
  FiscalYear,
  OpeningEntry,
} from "../../../src/modules/accounting/accounting.interface";
import router from "../../../src/modules/accounting/accounting.routes";
import {
  createAccountingService,
  lastAllowedEnd,
} from "../../../src/modules/accounting/accounting.service";
import { saveOpeningsSchema } from "../../../src/modules/accounting/accounting.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const BRANCH = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

type MutableAccount = { -readonly [K in keyof Account]: Account[K] };
type MutableYear = { -readonly [K in keyof FiscalYear]: FiscalYear[K] };

const harness = () => {
  const accounts: MutableAccount[] = [];
  const years: MutableYear[] = [];
  const openings = new Map<string, OpeningEntry[]>();
  const vouchersOutside = { count: 0 };
  const moved: { list: OpeningEntry[] } = { list: [] };
  const drafts = { count: 0 };
  const events: PersistedAuditEvent[] = [];
  let sequence = 0;
  const nextId = (prefix: string) => `${prefix}-${++sequence}`;
  const withCounts = (account: MutableAccount): Account => ({
    ...account,
    childCount: accounts.filter((entry) => entry.parentId === account.id).length,
  });

  const repository: AccountingRepository = {
    listAccounts: async (branchId) =>
      accounts.filter((a) => a.branchId === branchId).map(withCounts),
    findAccount: async (id) => {
      const account = accounts.find((a) => a.id === id);
      return account ? withCounts(account) : null;
    },
    findAccountByCode: async (branchId, code) => {
      const account = accounts.find((a) => a.branchId === branchId && a.code === code);
      return account ? withCounts(account) : null;
    },
    createAccount: async (branchId, data) => {
      const account: MutableAccount = {
        id: nextId("acc"),
        branchId,
        ...data,
        isActive: true,
        childCount: 0,
        usageCount: 0,
      };
      accounts.push(account);
      return withCounts(account);
    },
    updateAccount: async (id, data) => {
      const account = accounts.find((a) => a.id === id);
      if (!account) throw new Error("missing");
      Object.assign(account, data);
      return withCounts(account);
    },
    deleteAccount: async (id) => {
      accounts.splice(
        accounts.findIndex((a) => a.id === id),
        1,
      );
    },
    createAccounts: async (branchId, list, parentCodes) => {
      const ids = new Map<string, string>();
      list.forEach((data, index) => {
        const parentCode = parentCodes[index] ?? null;
        const id = nextId("acc");
        accounts.push({
          id,
          branchId,
          ...data,
          parentId: parentCode === null ? null : (ids.get(parentCode) ?? null),
          isActive: true,
          childCount: 0,
          usageCount: 0,
        });
        ids.set(data.code, id);
      });
      return list.length;
    },
    listFiscalYears: async (branchId) =>
      years.filter((y) => y.branchId === branchId).map((y) => ({ ...y })),
    findFiscalYear: async (id) => {
      const year = years.find((y) => y.id === id);
      return year ? { ...year } : null;
    },
    createFiscalYear: async (branchId, data) => {
      const year: MutableYear = {
        id: nextId("fy"),
        branchId,
        ...data,
        isClosed: false,
        voucherCount: 0,
        openingCount: 0,
      };
      years.push(year);
      return { ...year };
    },
    updateFiscalYear: async (id, data) => {
      const year = years.find((y) => y.id === id);
      if (!year) throw new Error("missing");
      for (const [key, value] of Object.entries(data)) {
        if (value !== undefined) Object.assign(year, { [key]: value });
      }
      return { ...year };
    },
    deleteFiscalYear: async (id) => {
      years.splice(
        years.findIndex((y) => y.id === id),
        1,
      );
    },
    countVouchersOutside: async () => vouchersOutside.count,
    listOpenings: async (fiscalYearId) => [...(openings.get(fiscalYearId) ?? [])],
    saveOpenings: async (_branchId, fiscalYearId, entries) => {
      const current = new Map(
        (openings.get(fiscalYearId) ?? []).map((entry) => [entry.accountId, entry]),
      );
      for (const entry of entries) {
        if (entry.debit === 0 && entry.credit === 0) current.delete(entry.accountId);
        else current.set(entry.accountId, entry);
      }
      openings.set(fiscalYearId, [...current.values()]);
    },
    replaceOpenings: async (_branchId, fiscalYearId, entries) => {
      openings.set(fiscalYearId, [...entries]);
      const year = years.find((entry) => entry.id === fiscalYearId);
      if (year) year.openingCount = entries.length;
    },
    movements: async () => moved.list,
    countDraftVouchers: async () => drafts.count,
  };

  const service = createAccountingService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, accounts, years, openings, vouchersOutside, moved, drafts, events };
};

const ledger = (
  code: string,
  parentId: string | null = null,
  accountType: Account["accountType"] = null,
) => ({
  code,
  name: `Ledger ${code}`,
  parentId,
  isGroup: false,
  accountType,
});
const group = (code: string, parentId: string | null = null) => ({
  code,
  name: `Group ${code}`,
  parentId,
  isGroup: true,
  accountType: null,
});

describe("chart helpers", () => {
  it("reads the nature from the first digit and checks ledger types", () => {
    assert.equal(natureOf("1100"), "ASSET");
    assert.equal(natureOf("2100"), "LIABILITY");
    assert.equal(natureOf("3100"), "EQUITY");
    assert.equal(natureOf("4100"), "INCOME");
    assert.equal(natureOf("5100"), "EXPENSE");
    assert.equal(natureOf("6100"), null);
    assert.equal(typeFits("ASSET", "BANK"), true);
    assert.equal(typeFits("INCOME", "CASH"), false);
    assert.equal(typeFits("LIABILITY", "PAYABLE"), true);
    assert.equal(typeFits("EXPENSE", "OTHER"), false);
  });

  it("keeps the standard chart consistent", () => {
    const codes = new Set<string>();
    for (const entry of STANDARD_CHART) {
      assert.ok(/^[1-5]\d{3}$/.test(entry.code), entry.code);
      assert.equal(codes.has(entry.code), false, `${entry.code} repeats`);
      if (entry.parentCode !== null) {
        assert.ok(codes.has(entry.parentCode), `${entry.code} comes before its parent`);
        assert.equal(natureOf(entry.parentCode), natureOf(entry.code));
      }
      const nature = natureOf(entry.code);
      assert.ok(nature);
      if (entry.isGroup) assert.equal(entry.accountType, null);
      else assert.ok(entry.accountType !== null && typeFits(nature, entry.accountType), entry.code);
      codes.add(entry.code);
    }
    assert.equal(STANDARD_CHART.length, 31);
    assert.equal(STANDARD_CHART.filter((entry) => entry.accountType === "CASH").length, 1);
  });

  it("orders accounts as a tree with depths", () => {
    const account = (id: string, code: string, parentId: string | null): Account => ({
      id,
      branchId: BRANCH,
      parentId,
      code,
      name: code,
      nature: "ASSET",
      isGroup: true,
      accountType: null,
      isActive: true,
      childCount: 0,
      usageCount: 0,
    });
    const rows = treeOrder([
      account("c", "1210", "b"),
      account("a", "1000", null),
      account("d", "2000", null),
      account("b", "1200", "a"),
      account("e", "1100", "a"),
    ]);
    assert.deepEqual(
      rows.map((row) => `${row.code}:${row.depth}`),
      ["1000:1", "1100:2", "1200:2", "1210:3", "2000:1"],
    );
  });

  it("allows a fiscal year of at most twelve months", () => {
    assert.equal(lastAllowedEnd(d("2026-01-01")).toISOString().slice(0, 10), "2026-12-31");
    assert.equal(lastAllowedEnd(d("2026-07-01")).toISOString().slice(0, 10), "2027-06-30");
    assert.equal(lastAllowedEnd(d("2028-02-29")).toISOString().slice(0, 10), "2029-02-28");
  });
});

describe("accounts", () => {
  it("creates accounts with the nature of the code and the nature's default type", async () => {
    const { service, events } = harness();
    const assets = await service.createAccount(BRANCH, group("1000"), context);
    const cash = await service.createAccount(BRANCH, ledger("1100", assets.id, "CASH"), context);
    const fee = await service.createAccount(BRANCH, ledger("4100"), context);
    const fund = await service.createAccount(BRANCH, ledger("3100"), context);
    assert.equal(cash.nature, "ASSET");
    assert.equal(cash.accountType, "CASH");
    assert.equal(fee.nature, "INCOME");
    assert.equal(fee.accountType, "INCOME");
    assert.equal(fund.accountType, "OTHER");
    assert.equal(assets.accountType, null);
    assert.deepEqual(
      events.map((event) => [event.action, event.module, event.branchId]),
      Array.from({ length: 4 }, () => ["ACCOUNT_CREATED", "accounting", BRANCH]),
    );
  });

  it("refuses wrong types, codes and parents", async () => {
    const { service } = harness();
    const assets = await service.createAccount(BRANCH, group("1000"), context);
    const cash = await service.createAccount(BRANCH, ledger("1100", assets.id, "CASH"), context);
    const income = await service.createAccount(BRANCH, group("4000"), context);

    await assert.rejects(
      service.createAccount(BRANCH, ledger("4100", null, "BANK"), context),
      hasCode("ACCOUNT_TYPE_MISMATCH"),
    );
    await assert.rejects(
      service.createAccount(BRANCH, ledger("1100"), context),
      hasCode("ACCOUNT_CODE_EXISTS"),
    );
    await assert.rejects(
      service.createAccount(BRANCH, ledger("1300", cash.id), context),
      hasCode("ACCOUNT_PARENT_NOT_GROUP"),
    );
    await assert.rejects(
      service.createAccount(BRANCH, ledger("1300", income.id), context),
      hasCode("ACCOUNT_NATURE_MISMATCH"),
    );
    await assert.rejects(
      service.createAccount(BRANCH, ledger("1300", "missing"), context),
      hasCode("ACCOUNT_PARENT_NOT_FOUND"),
    );
    // Another branch's group is not found either.
    const otherGroup = await service.createAccount(OTHER, group("1000"), context);
    await assert.rejects(
      service.createAccount(BRANCH, ledger("1300", otherGroup.id), context),
      hasCode("ACCOUNT_PARENT_NOT_FOUND"),
    );
  });

  it("keeps the tree at most three levels deep", async () => {
    const { service } = harness();
    const top = await service.createAccount(BRANCH, group("1000"), context);
    const middle = await service.createAccount(BRANCH, group("1200", top.id), context);
    await service.createAccount(BRANCH, ledger("1210", middle.id, "BANK"), context);
    const deep = await service.createAccount(BRANCH, group("1220", middle.id), context);
    await assert.rejects(
      service.createAccount(BRANCH, ledger("1221", deep.id), context),
      hasCode("ACCOUNT_TOO_DEEP"),
    );

    // Moving a group with children under another group would make four levels.
    const other = await service.createAccount(BRANCH, group("1500", top.id), context);
    await assert.rejects(
      service.updateAccount(BRANCH, middle.id, { parentId: other.id }, context),
      hasCode("ACCOUNT_TOO_DEEP"),
    );
    await assert.rejects(
      service.updateAccount(BRANCH, top.id, { parentId: middle.id }, context),
      hasCode("ACCOUNT_PARENT_LOOP"),
    );
  });

  it("locks the nature and type of an account in use", async () => {
    const { service, accounts } = harness();
    const bank = await service.createAccount(BRANCH, ledger("1210", null, "BANK"), context);
    const spare = await service.createAccount(BRANCH, ledger("1300"), context);

    // Unused: the code may move to another nature, and the type follows it.
    const moved = await service.updateAccount(BRANCH, spare.id, { code: "5300" }, context);
    assert.equal(moved.nature, "EXPENSE");
    assert.equal(moved.accountType, "EXPENSE");

    const used = accounts.find((account) => account.id === bank.id);
    if (used) used.usageCount = 2;
    await assert.rejects(
      service.updateAccount(BRANCH, bank.id, { code: "2210" }, context),
      hasCode("ACCOUNT_IN_USE"),
    );
    await assert.rejects(
      service.updateAccount(BRANCH, bank.id, { accountType: "CASH" }, context),
      hasCode("ACCOUNT_IN_USE"),
    );
    // Same first digit and a new name are fine.
    const renamed = await service.updateAccount(
      BRANCH,
      bank.id,
      { code: "1220", name: "Sonali Bank" },
      context,
    );
    assert.equal(renamed.code, "1220");
    assert.equal(renamed.name, "Sonali Bank");
    await assert.rejects(
      service.deleteAccount(BRANCH, bank.id, context),
      hasCode("ACCOUNT_IN_USE"),
    );
  });

  it("makes groups inactive only after their accounts, and deletes unused accounts", async () => {
    const { service, accounts, events } = harness();
    const top = await service.createAccount(BRANCH, group("5000"), context);
    const rent = await service.createAccount(BRANCH, ledger("5200", top.id), context);

    await assert.rejects(
      service.updateAccount(BRANCH, top.id, { isActive: false }, context),
      hasCode("ACCOUNT_HAS_ACTIVE_CHILDREN"),
    );
    await service.updateAccount(BRANCH, rent.id, { isActive: false }, context);
    await service.updateAccount(BRANCH, top.id, { isActive: false }, context);
    await assert.rejects(
      service.updateAccount(BRANCH, rent.id, { isActive: true }, context),
      hasCode("ACCOUNT_PARENT_INACTIVE"),
    );
    await assert.rejects(
      service.deleteAccount(BRANCH, top.id, context),
      hasCode("ACCOUNT_HAS_CHILDREN"),
    );
    await service.deleteAccount(BRANCH, rent.id, context);
    assert.equal(accounts.length, 1);
    assert.equal(events.at(-1)?.action, "ACCOUNT_DELETED");
    await assert.rejects(
      service.deleteAccount(OTHER, top.id, context),
      hasCode("ACCOUNT_NOT_FOUND"),
    );
  });

  it("loads the standard chart only into an empty branch", async () => {
    const { service, events } = harness();
    const result = await service.loadStandardChart(BRANCH, context);
    assert.equal(result.created, 31);
    const bank = result.accounts.find((account) => account.code === "1200");
    assert.equal(bank?.isGroup, true);
    assert.equal(bank?.depth, 2);
    assert.deepEqual(
      result.accounts.filter((account) => account.depth === 1).map((account) => account.code),
      ["1000", "2000", "3000", "4000", "5000"],
    );
    assert.equal(events.at(-1)?.action, "STANDARD_CHART_LOADED");
    await assert.rejects(service.loadStandardChart(BRANCH, context), hasCode("ACCOUNTS_EXIST"));
  });
});

describe("fiscal years", () => {
  it("refuses overlaps, long years and repeated names", async () => {
    const { service } = harness();
    await service.createFiscalYear(
      BRANCH,
      { name: "2026", startDate: d("2026-01-01"), endDate: d("2026-12-31") },
      context,
    );
    await assert.rejects(
      service.createFiscalYear(
        BRANCH,
        { name: "2026-27", startDate: d("2026-07-01"), endDate: d("2027-06-30") },
        context,
      ),
      hasCode("FISCAL_YEAR_OVERLAP"),
    );
    await assert.rejects(
      service.createFiscalYear(
        BRANCH,
        { name: "2027", startDate: d("2027-01-01"), endDate: d("2028-01-01") },
        context,
      ),
      hasCode("FISCAL_YEAR_TOO_LONG"),
    );
    await assert.rejects(
      service.createFiscalYear(
        BRANCH,
        { name: "2026", startDate: d("2027-01-01"), endDate: d("2027-12-31") },
        context,
      ),
      hasCode("FISCAL_YEAR_NAME_EXISTS"),
    );
    // Another branch has its own years.
    const other = await service.createFiscalYear(
      OTHER,
      { name: "2026", startDate: d("2026-01-01"), endDate: d("2026-12-31") },
      context,
    );
    assert.equal(other.startDate, "2026-01-01");
  });

  it("locks a closed year until it is reopened", async () => {
    const { service, events, vouchersOutside } = harness();
    const year = await service.createFiscalYear(
      BRANCH,
      { name: "2026", startDate: d("2026-01-01"), endDate: d("2026-12-31") },
      context,
    );
    await assert.rejects(
      service.updateFiscalYear(BRANCH, year.id, { name: "FY 2026", isClosed: true }, context),
      hasCode("FISCAL_YEAR_CLOSED"),
    );
    const closed = await service.updateFiscalYear(BRANCH, year.id, { isClosed: true }, context);
    assert.equal(closed.isClosed, true);
    await assert.rejects(
      service.updateFiscalYear(BRANCH, year.id, { name: "FY 2026" }, context),
      hasCode("FISCAL_YEAR_CLOSED"),
    );
    await service.updateFiscalYear(BRANCH, year.id, { isClosed: false }, context);
    vouchersOutside.count = 1;
    await assert.rejects(
      service.updateFiscalYear(BRANCH, year.id, { endDate: d("2026-06-30") }, context),
      hasCode("FISCAL_YEAR_HAS_VOUCHERS_OUTSIDE"),
    );
    vouchersOutside.count = 0;
    const renamed = await service.updateFiscalYear(BRANCH, year.id, { name: "FY 2026" }, context);
    assert.equal(renamed.name, "FY 2026");
    assert.deepEqual(
      events.map((event) => event.action),
      ["FISCAL_YEAR_CREATED", "FISCAL_YEAR_CLOSED", "FISCAL_YEAR_REOPENED", "FISCAL_YEAR_UPDATED"],
    );
  });

  it("deletes only an unused year", async () => {
    const { service, years } = harness();
    const year = await service.createFiscalYear(
      BRANCH,
      { name: "2026", startDate: d("2026-01-01"), endDate: d("2026-12-31") },
      context,
    );
    const stored = years[0];
    if (stored) stored.openingCount = 1;
    await assert.rejects(
      service.deleteFiscalYear(BRANCH, year.id, context),
      hasCode("FISCAL_YEAR_IN_USE"),
    );
    if (stored) stored.openingCount = 0;
    await service.deleteFiscalYear(BRANCH, year.id, context);
    assert.equal(years.length, 0);
  });
});

describe("opening balances", () => {
  const setup = async () => {
    const h = harness();
    await h.service.loadStandardChart(BRANCH, context);
    const year = await h.service.createFiscalYear(
      BRANCH,
      { name: "2026", startDate: d("2026-01-01"), endDate: d("2026-12-31") },
      context,
    );
    const byCode = (code: string) => {
      const account = h.accounts.find((entry) => entry.code === code);
      if (!account) throw new Error(code);
      return account;
    };
    return { ...h, year, byCode };
  };

  it("lists balance-sheet ledgers and shows the difference", async () => {
    const { service, year, byCode } = await setup();
    const result = await service.saveOpeningBalances(
      BRANCH,
      year.id,
      [
        { accountId: byCode("1100").id, debit: 15000.5, credit: 0 },
        { accountId: byCode("3100").id, debit: 0, credit: 10000 },
      ],
      context,
    );
    assert.equal(result.saved, 2);
    const balances = result.balances;
    assert.ok(
      balances.lines.every((line) => ["ASSET", "LIABILITY", "EQUITY"].includes(line.nature)),
    );
    assert.equal(
      balances.lines.some((line) => line.code === "1000"),
      false,
    );
    assert.equal(
      balances.lines.some((line) => line.code === "4100"),
      false,
    );
    assert.equal(balances.totalDebit, 15000.5);
    assert.equal(balances.totalCredit, 10000);
    assert.equal(balances.difference, 5000.5);
  });

  it("skips unchanged rows, clears zero rows and audits the change", async () => {
    const { service, year, byCode, openings, events } = await setup();
    const cash = byCode("1100").id;
    await service.saveOpeningBalances(
      BRANCH,
      year.id,
      [{ accountId: cash, debit: 500, credit: 0 }],
      context,
    );
    const again = await service.saveOpeningBalances(
      BRANCH,
      year.id,
      [{ accountId: cash, debit: 500, credit: 0 }],
      context,
    );
    assert.equal(again.saved, 0);
    await service.saveOpeningBalances(
      BRANCH,
      year.id,
      [{ accountId: cash, debit: 0, credit: 0 }],
      context,
    );
    assert.deepEqual(openings.get(year.id), []);
    assert.deepEqual(
      events
        .filter((event) => event.action === "OPENING_BALANCES_SAVED")
        .map((event) => event.afterData),
      [
        { fiscalYear: "2026", entries: [{ code: "1100", debit: 500, credit: 0 }] },
        { fiscalYear: "2026", entries: [{ code: "1100", debit: 0, credit: 0 }] },
      ],
    );
  });

  it("lists every problem at once", async () => {
    const { service, year, byCode, accounts } = await setup();
    const inactive = byCode("1500");
    inactive.isActive = false;
    const foreign = await service.createAccount(OTHER, ledger("1100"), context);
    await assert.rejects(
      service.saveOpeningBalances(
        BRANCH,
        year.id,
        [
          { accountId: byCode("1000").id, debit: 1, credit: 0 },
          { accountId: byCode("4100").id, debit: 0, credit: 1 },
          { accountId: inactive.id, debit: 1, credit: 0 },
          { accountId: foreign.id, debit: 1, credit: 0 },
        ],
        context,
      ),
      (error: unknown) =>
        hasCode("OPENING_BALANCES_INVALID")(error) &&
        Array.isArray((error as { details?: unknown }).details) &&
        (error as { details: unknown[] }).details.length === 4,
    );
    assert.ok(accounts.length > 0);
  });

  it("refuses a closed year", async () => {
    const { service, year, byCode } = await setup();
    await service.updateFiscalYear(BRANCH, year.id, { isClosed: true }, context);
    await assert.rejects(
      service.saveOpeningBalances(
        BRANCH,
        year.id,
        [{ accountId: byCode("1100").id, debit: 1, credit: 0 }],
        context,
      ),
      hasCode("FISCAL_YEAR_CLOSED"),
    );
  });

  it("validates entries: one side only, two decimals, no repeats", () => {
    const params = { branchId: BRANCH, fiscalYearId: OTHER };
    const id = "33333333-3333-4333-8333-333333333333";
    const parse = (entries: unknown) => saveOpeningsSchema.body.safeParse({ entries }).success;
    assert.equal(saveOpeningsSchema.params.safeParse(params).success, true);
    assert.equal(parse([{ accountId: id, debit: 10.25, credit: 0 }]), true);
    assert.equal(parse([{ accountId: id, debit: 10, credit: 5 }]), false);
    assert.equal(parse([{ accountId: id, debit: 10.255, credit: 0 }]), false);
    assert.equal(parse([{ accountId: id, debit: -1, credit: 0 }]), false);
    assert.equal(
      parse([
        { accountId: id, debit: 1, credit: 0 },
        { accountId: id, debit: 2, credit: 0 },
      ]),
      false,
    );
  });
});

describe("carry forward", () => {
  // The standard chart, 2026 with opening cash 1,000 against the fund, and
  // during the year tuition 600 in cash and rent 200 from cash.
  const setup = async () => {
    const h = harness();
    await h.service.loadStandardChart(BRANCH, context);
    const year = await h.service.createFiscalYear(
      BRANCH,
      { name: "2026", startDate: d("2026-01-01"), endDate: d("2026-12-31") },
      context,
    );
    const id = (code: string) => h.accounts.find((entry) => entry.code === code)?.id ?? "";
    await h.service.saveOpeningBalances(
      BRANCH,
      year.id,
      [
        { accountId: id("1100"), debit: 1000, credit: 0 },
        { accountId: id("3100"), debit: 0, credit: 1000 },
      ],
      context,
    );
    h.moved.list = [
      { accountId: id("1100"), debit: 600, credit: 200 },
      { accountId: id("4100"), debit: 0, credit: 600 },
      { accountId: id("5200"), debit: 200, credit: 0 },
    ];
    return { ...h, year, id };
  };

  it("lists what stops it: an open year and drafts", async () => {
    const { service, year, drafts } = await setup();
    drafts.count = 2;
    const plan = await service.planCarryForward(BRANCH, year.id, undefined);
    assert.equal(plan.problems.length, 2);
    assert.deepEqual(plan.target, {
      id: null,
      name: "2027",
      startDate: "2027-01-01",
      endDate: "2027-12-31",
      isClosed: false,
      openingCount: 0,
    });
    await assert.rejects(
      service.carryForward(BRANCH, year.id, undefined, context),
      hasCode("CARRY_FORWARD_BLOCKED"),
    );
  });

  it("carries closing balances and the surplus into a new next year", async () => {
    const { service, year, years, openings, events, id } = await setup();
    await service.updateFiscalYear(BRANCH, year.id, { isClosed: true }, context);
    const plan = await service.planCarryForward(BRANCH, year.id, undefined);
    assert.deepEqual(plan.problems, []);
    assert.equal(plan.surplus, 400);
    assert.equal(plan.surplusAccount?.code, "3200");
    assert.deepEqual(
      plan.lines.map((line) => [line.code, line.debit, line.credit]),
      [
        ["1100", 1400, 0],
        ["3100", 0, 1000],
        ["3200", 0, 400],
      ],
    );
    assert.equal(plan.totalDebit, plan.totalCredit);

    const result = await service.carryForward(BRANCH, year.id, undefined, context);
    assert.equal(result.saved, 3);
    const next = years.find((entry) => entry.name === "2027");
    assert.ok(next);
    assert.deepEqual(openings.get(next.id ?? ""), [
      { accountId: id("1100"), debit: 1400, credit: 0 },
      { accountId: id("3100"), debit: 0, credit: 1000 },
      { accountId: id("3200"), debit: 0, credit: 400 },
    ]);
    assert.equal(result.balances.difference, 0);
    assert.equal(events.at(-1)?.action, "OPENING_BALANCES_CARRIED_FORWARD");

    // Running it again replaces, and warns first.
    const again = await service.planCarryForward(BRANCH, year.id, undefined);
    assert.equal(again.target.id, next.id);
    assert.match(again.warnings.join(" "), /3 opening balances already in 2027 will be replaced/);
    await service.carryForward(BRANCH, year.id, undefined, context);
    assert.equal(openings.get(next.id ?? "")?.length, 3);
  });

  it("uses another fund ledger for the surplus when asked, and refuses other accounts", async () => {
    const { service, year, id } = await setup();
    await service.updateFiscalYear(BRANCH, year.id, { isClosed: true }, context);
    const plan = await service.planCarryForward(BRANCH, year.id, id("3100"));
    assert.deepEqual(
      plan.lines.map((line) => [line.code, line.debit, line.credit]),
      [
        ["1100", 1400, 0],
        ["3100", 0, 1400],
      ],
    );
    await assert.rejects(
      service.planCarryForward(BRANCH, year.id, id("4100")),
      hasCode("CARRY_FORWARD_SURPLUS_ACCOUNT"),
    );
  });
});

describe("routes", () => {
  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "GET /branches/:branchId/accounts": "listAccounts",
      "POST /branches/:branchId/accounts": "createAccount",
      "POST /branches/:branchId/accounts/standard": "loadStandardChart",
      "PATCH /branches/:branchId/accounts/:accountId": "updateAccount",
      "POST /branches/:branchId/accounts/:accountId/status": "setAccountStatus",
      "DELETE /branches/:branchId/accounts/:accountId": "deleteAccount",
      "GET /branches/:branchId/fiscal-years": "listFiscalYears",
      "POST /branches/:branchId/fiscal-years": "createFiscalYear",
      "PATCH /branches/:branchId/fiscal-years/:fiscalYearId": "updateFiscalYear",
      "DELETE /branches/:branchId/fiscal-years/:fiscalYearId": "deleteFiscalYear",
      "GET /branches/:branchId/fiscal-years/:fiscalYearId/opening-balances": "getOpeningBalances",
      "PUT /branches/:branchId/fiscal-years/:fiscalYearId/opening-balances": "saveOpeningBalances",
      "GET /branches/:branchId/fiscal-years/:fiscalYearId/carry-forward": "previewCarryForward",
      "POST /branches/:branchId/fiscal-years/:fiscalYearId/carry-forward": "carryForward",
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
