import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { natureOf } from "../../../src/modules/accounting/accounting.chart";
import type { Account, FiscalYear } from "../../../src/modules/accounting/accounting.interface";
import * as controller from "../../../src/modules/vouchers/voucher.controller";
import type {
  LineInput,
  VoucherRecord,
  VoucherRepository,
  VoucherType,
} from "../../../src/modules/vouchers/voucher.interface";
import router from "../../../src/modules/vouchers/voucher.routes";
import {
  createVoucherService,
  lineProblems,
  voucherNumber,
} from "../../../src/modules/vouchers/voucher.service";
import { createVoucherSchema } from "../../../src/modules/vouchers/voucher.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const BRANCH = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const account = (code: string, overrides: Partial<Account> = {}): Account => {
  const nature = natureOf(code) ?? "ASSET";
  return {
    id: `a${code}`,
    branchId: BRANCH,
    parentId: null,
    code,
    name: `Account ${code}`,
    nature,
    isGroup: false,
    accountType: nature === "INCOME" ? "INCOME" : nature === "EXPENSE" ? "EXPENSE" : "OTHER",
    isActive: true,
    childCount: 0,
    usageCount: 0,
    ...overrides,
  };
};

const cash = account("1100", { accountType: "CASH" });
const bank = account("1210", { accountType: "BANK" });
const receivable = account("1300", { accountType: "RECEIVABLE" });
const payable = account("2100", { accountType: "PAYABLE" });
const tuition = account("4100");
const rent = account("5200");
const group = account("5000", { isGroup: true, accountType: null });
const old = account("5900", { isActive: false });
const ACCOUNTS = [cash, bank, receivable, payable, tuition, rent, group, old];

const dr = (target: Account, amount: number): LineInput => ({
  accountId: target.id,
  description: null,
  debit: amount,
  credit: 0,
});
const cr = (target: Account, amount: number): LineInput => ({
  accountId: target.id,
  description: null,
  debit: 0,
  credit: amount,
});

const year = (
  id: string,
  name: string,
  start: string,
  end: string,
  isClosed = false,
): FiscalYear => ({
  id,
  branchId: BRANCH,
  name,
  startDate: d(start),
  endDate: d(end),
  isClosed,
  voucherCount: 0,
  openingCount: 0,
});

const harness = (years: FiscalYear[] = [year("fy26", "2026", "2026-01-01", "2026-12-31")]) => {
  const accounts = ACCOUNTS.map((entry) => ({ ...entry }));
  const vouchers = new Map<string, VoucherRecord & { status: VoucherRecord["status"] }>();
  const serials = new Map<string, number>();
  const events: PersistedAuditEvent[] = [];
  let id = 0;

  const make = (
    data: Parameters<VoucherRepository["createDraft"]>[0],
    reversalOfId: string | null,
  ) => {
    const key = `${data.type}:${data.branchId}:${data.fiscalYear.id}`;
    const serial = (serials.get(key) ?? 0) + 1;
    serials.set(key, serial);
    const voucherId = `v${++id}`;
    const byId = new Map(accounts.map((entry) => [entry.id, entry]));
    vouchers.set(voucherId, {
      id: voucherId,
      branchId: data.branchId,
      fiscalYearId: data.fiscalYear.id,
      fiscalYearName: data.fiscalYear.name,
      voucherNo: voucherNumber(data.type, data.fiscalYear.name, serial),
      type: data.type,
      date: data.date,
      narration: data.narration,
      partyName: data.partyName,
      reference: data.reference,
      status: "DRAFT",
      totalDebit: data.total,
      totalCredit: data.total,
      reason: null,
      createdAt: new Date(),
      createdByName: "Clerk",
      postedAt: null,
      postedByName: null,
      cancelledAt: null,
      cancelledByName: null,
      reversalOf: reversalOfId
        ? { id: reversalOfId, voucherNo: vouchers.get(reversalOfId)?.voucherNo ?? "" }
        : null,
      reversedBy: null,
      lines: data.lines.map((line, index) => ({
        id: `${voucherId}-l${index}`,
        accountId: line.accountId,
        code: byId.get(line.accountId)?.code ?? "",
        name: byId.get(line.accountId)?.name ?? "",
        description: line.description,
        debit: line.debit,
        credit: line.credit,
      })),
    });
    return voucherId;
  };
  const set = (voucherId: string, changes: Partial<VoucherRecord>) => {
    const current = vouchers.get(voucherId);
    if (current) vouchers.set(voucherId, { ...current, ...changes });
  };

  const repository: VoucherRepository = {
    listAccounts: async (branchId) => accounts.filter((entry) => entry.branchId === branchId),
    listFiscalYears: async (branchId) => years.filter((entry) => entry.branchId === branchId),
    list: async () => ({ items: [], total: 0 }),
    find: async (voucherId) => vouchers.get(voucherId) ?? null,
    createDraft: async (data) => make(data, null),
    updateDraft: async (voucherId, data) => {
      const current = vouchers.get(voucherId);
      if (current?.status !== "DRAFT") return false;
      const names = new Map(accounts.map((entry) => [entry.id, entry]));
      set(voucherId, {
        date: data.date,
        narration: data.narration,
        totalDebit: data.total,
        totalCredit: data.total,
        lines: data.lines.map((line, index) => ({
          id: `${voucherId}-u${index}`,
          accountId: line.accountId,
          code: names.get(line.accountId)?.code ?? "",
          name: names.get(line.accountId)?.name ?? "",
          description: line.description,
          debit: line.debit,
          credit: line.credit,
        })),
      });
      return true;
    },
    cancelDraft: async (voucherId, _actor, reason) => {
      if (vouchers.get(voucherId)?.status !== "DRAFT") return false;
      set(voucherId, { status: "CANCELLED", reason, cancelledAt: new Date() });
      return true;
    },
    post: async (voucherId) => {
      if (vouchers.get(voucherId)?.status !== "DRAFT") return false;
      set(voucherId, { status: "POSTED", postedAt: new Date() });
      return true;
    },
    reverse: async (originalId, reversal, reason) => {
      if (vouchers.get(originalId)?.status !== "POSTED") return null;
      const reversalId = make(reversal, originalId);
      set(originalId, { status: "REVERSED", reason });
      set(reversalId, { status: "POSTED", postedAt: new Date() });
      const created = vouchers.get(reversalId);
      if (created)
        set(originalId, { reversedBy: { id: reversalId, voucherNo: created.voucherNo } });
      return reversalId;
    },
  };
  const service = createVoucherService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => d("2026-06-15"),
  });
  return { service, accounts, vouchers, events };
};

const input = (type: VoucherType, lines: LineInput[], date = "2026-06-01") => ({
  type,
  date: d(date),
  narration: null,
  partyName: "Landlord",
  reference: null,
  lines,
});

const byId = new Map(ACCOUNTS.map((entry) => [entry.id, entry]));

describe("voucher rules", () => {
  it("numbers vouchers by type and fiscal year", () => {
    assert.equal(voucherNumber("PAYMENT", "2026", 1), "PV-2026-0001");
    assert.equal(voucherNumber("RECEIVE", "2026-27", 42), "RV-2026-27-0042");
    assert.equal(voucherNumber("EXPENSE", "2026", 12345), "EV-2026-12345");
  });

  it("accepts each type's usual shape", () => {
    assert.deepEqual(lineProblems("PAYMENT", [dr(payable, 500), cr(bank, 500)], byId), []);
    assert.deepEqual(lineProblems("RECEIVE", [dr(cash, 300), cr(tuition, 300)], byId), []);
    assert.deepEqual(lineProblems("CONTRA", [dr(bank, 1000), cr(cash, 1000)], byId), []);
    assert.deepEqual(lineProblems("JOURNAL", [dr(receivable, 200), cr(tuition, 200)], byId), []);
    assert.deepEqual(
      lineProblems("EXPENSE", [dr(rent, 150.5), cr(cash, 100), cr(bank, 50.5)], byId),
      [],
    );
  });

  it("refuses shapes that belong to another type", () => {
    assert.equal(lineProblems("PAYMENT", [dr(rent, 5), cr(payable, 5)], byId).length, 1);
    assert.equal(lineProblems("PAYMENT", [dr(bank, 5), cr(cash, 5)], byId).length, 1);
    assert.equal(lineProblems("RECEIVE", [dr(receivable, 5), cr(tuition, 5)], byId).length, 1);
    assert.equal(lineProblems("CONTRA", [dr(rent, 5), cr(cash, 5)], byId).length, 1);
    assert.equal(lineProblems("JOURNAL", [dr(rent, 5), cr(cash, 5)], byId).length, 1);
    assert.equal(lineProblems("EXPENSE", [dr(payable, 5), cr(cash, 5)], byId).length, 1);
    assert.equal(lineProblems("EXPENSE", [dr(rent, 5), cr(payable, 5)], byId).length, 1);
  });

  it("lists account and balance problems", () => {
    const problems = lineProblems(
      "JOURNAL",
      [
        dr(group, 10),
        dr(old, 5),
        { accountId: "missing", description: null, debit: 1, credit: 0 },
        cr(tuition, 10),
      ],
      byId,
    );
    assert.equal(problems.length, 4);
    assert.match(problems.at(-1) ?? "", /16\.00.*10\.00/);
  });

  it("validates line amounts", () => {
    const parse = (lines: unknown) =>
      createVoucherSchema.body.safeParse({ type: "PAYMENT", date: "2026-06-01", lines }).success;
    const id = "33333333-3333-4333-8333-333333333333";
    assert.equal(
      parse([
        { accountId: id, debit: 1, credit: 0 },
        { accountId: id, debit: 0, credit: 1 },
      ]),
      true,
    );
    assert.equal(
      parse([
        { accountId: id, debit: 1, credit: 1 },
        { accountId: id, debit: 0, credit: 1 },
      ]),
      false,
    );
    assert.equal(parse([{ accountId: id, debit: 1, credit: 0 }]), false);
    assert.equal(
      parse([
        { accountId: id, debit: 0, credit: 0 },
        { accountId: id, debit: 0, credit: 1 },
      ]),
      false,
    );
  });
});

describe("drafts", () => {
  it("saves a draft with the next number and audits it", async () => {
    const { service, events } = harness();
    const first = await service.create(
      BRANCH,
      input("PAYMENT", [dr(payable, 500), cr(bank, 500)]),
      context,
    );
    const second = await service.create(
      BRANCH,
      input("PAYMENT", [dr(payable, 100), cr(cash, 100)]),
      context,
    );
    const receipt = await service.create(
      BRANCH,
      input("RECEIVE", [dr(cash, 300), cr(tuition, 300)]),
      context,
    );
    assert.equal(first.voucherNo, "PV-2026-0001");
    assert.equal(second.voucherNo, "PV-2026-0002");
    assert.equal(receipt.voucherNo, "RV-2026-0001");
    assert.equal(first.status, "DRAFT");
    assert.equal(first.totalDebit, 500);
    assert.equal(first.date, "2026-06-01");
    assert.deepEqual(
      events.map((event) => [event.action, event.module, event.branchId]),
      Array.from({ length: 3 }, () => ["VOUCHER_CREATED", "accounting", BRANCH]),
    );
  });

  it("refuses future dates, dates outside a year and closed years", async () => {
    const { service } = harness([
      year("fy26", "2026", "2026-01-01", "2026-12-31"),
      year("fy25", "2025", "2025-01-01", "2025-12-31", true),
    ]);
    const lines = [dr(payable, 5), cr(cash, 5)];
    await assert.rejects(
      service.create(BRANCH, input("PAYMENT", lines, "2026-06-16"), context),
      hasCode("VOUCHER_FUTURE_DATE"),
    );
    await assert.rejects(
      service.create(BRANCH, input("PAYMENT", lines, "2024-06-01"), context),
      hasCode("VOUCHER_NO_FISCAL_YEAR"),
    );
    await assert.rejects(
      service.create(BRANCH, input("PAYMENT", lines, "2025-06-01"), context),
      hasCode("FISCAL_YEAR_CLOSED"),
    );
    await assert.rejects(
      service.create(BRANCH, input("PAYMENT", [dr(payable, 5), cr(cash, 4)]), context),
      (error: unknown) =>
        hasCode("VOUCHER_INVALID")(error) &&
        Array.isArray((error as { details?: unknown }).details),
    );
  });

  it("changes a draft within its year and cancels it with a reason", async () => {
    const { service, events } = harness([
      year("fy25", "2025", "2025-01-01", "2025-12-31"),
      year("fy26", "2026", "2026-01-01", "2026-12-31"),
    ]);
    const draft = await service.create(
      BRANCH,
      input("EXPENSE", [dr(rent, 100), cr(cash, 100)]),
      context,
    );
    const changed = await service.update(
      BRANCH,
      draft.id,
      {
        date: d("2026-06-10"),
        narration: "June rent",
        partyName: null,
        reference: null,
        lines: [dr(rent, 120), cr(cash, 120)],
      },
      context,
    );
    assert.equal(changed.totalDebit, 120);
    assert.equal(changed.narration, "June rent");
    await assert.rejects(
      service.update(
        BRANCH,
        draft.id,
        {
          date: d("2025-12-31"),
          narration: null,
          partyName: null,
          reference: null,
          lines: [dr(rent, 1), cr(cash, 1)],
        },
        context,
      ),
      hasCode("VOUCHER_FISCAL_YEAR_CHANGE"),
    );
    const cancelled = await service.cancel(BRANCH, draft.id, "Entered twice", context);
    assert.equal(cancelled.status, "CANCELLED");
    assert.equal(cancelled.reason, "Entered twice");
    await assert.rejects(service.post(BRANCH, draft.id, context), hasCode("VOUCHER_NOT_DRAFT"));
    assert.deepEqual(
      events.map((event) => event.action),
      ["VOUCHER_CREATED", "VOUCHER_UPDATED", "VOUCHER_CANCELLED"],
    );
    await assert.rejects(service.get(OTHER, draft.id), hasCode("VOUCHER_NOT_FOUND"));
  });
});

describe("posting and reversing", () => {
  it("checks the accounts again when posting", async () => {
    const { service, accounts } = harness();
    const draft = await service.create(
      BRANCH,
      input("EXPENSE", [dr(rent, 100), cr(cash, 100)]),
      context,
    );
    const stored = accounts.find((entry) => entry.id === rent.id);
    if (stored) stored.isActive = false;
    await assert.rejects(service.post(BRANCH, draft.id, context), hasCode("VOUCHER_INVALID"));
    if (stored) stored.isActive = true;
    const posted = await service.post(BRANCH, draft.id, context);
    assert.equal(posted.status, "POSTED");
    await assert.rejects(
      service.update(
        BRANCH,
        draft.id,
        {
          date: d("2026-06-01"),
          narration: null,
          partyName: null,
          reference: null,
          lines: [dr(rent, 1), cr(cash, 1)],
        },
        context,
      ),
      hasCode("VOUCHER_NOT_DRAFT"),
    );
  });

  it("reverses a posted voucher with swapped lines on a new posted voucher", async () => {
    const { service, events } = harness();
    const draft = await service.create(
      BRANCH,
      input("PAYMENT", [dr(payable, 500), cr(bank, 500)]),
      context,
    );
    await assert.rejects(
      service.reverse(BRANCH, draft.id, "Wrong bank", d("2026-06-05"), context),
      hasCode("VOUCHER_NOT_POSTED"),
    );
    await service.post(BRANCH, draft.id, context);
    await assert.rejects(
      service.reverse(BRANCH, draft.id, "Wrong bank", d("2026-05-31"), context),
      hasCode("VOUCHER_REVERSAL_DATE"),
    );
    const { voucher, reversal } = await service.reverse(
      BRANCH,
      draft.id,
      "Wrong bank",
      d("2026-06-05"),
      context,
    );
    assert.equal(voucher.status, "REVERSED");
    assert.equal(voucher.reason, "Wrong bank");
    assert.equal(reversal.status, "POSTED");
    assert.equal(reversal.voucherNo, "PV-2026-0002");
    assert.equal(reversal.reversalOf?.voucherNo, "PV-2026-0001");
    assert.match(reversal.narration ?? "", /Reversal of PV-2026-0001\. Reason: Wrong bank/);
    assert.deepEqual(
      reversal.lines.map((line) => [line.code, line.debit, line.credit]),
      [
        ["2100", 0, 500],
        ["1210", 500, 0],
      ],
    );
    await assert.rejects(
      service.reverse(BRANCH, reversal.id, "Again", d("2026-06-05"), context),
      hasCode("VOUCHER_IS_REVERSAL"),
    );
    await assert.rejects(
      service.reverse(BRANCH, draft.id, "Again", d("2026-06-05"), context),
      hasCode("VOUCHER_NOT_POSTED"),
    );
    assert.deepEqual(
      events.map((event) => event.action),
      ["VOUCHER_CREATED", "VOUCHER_POSTED", "VOUCHER_REVERSED", "VOUCHER_REVERSAL_POSTED"],
    );
  });
});

describe("routes", () => {
  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "GET /branches/:branchId": "listVouchers",
      "POST /branches/:branchId": "createVoucher",
      "GET /branches/:branchId/:voucherId": "getVoucher",
      "PATCH /branches/:branchId/:voucherId": "updateVoucher",
      "POST /branches/:branchId/:voucherId/cancel": "cancelVoucher",
      "POST /branches/:branchId/:voucherId/post": "postVoucher",
      "POST /branches/:branchId/:voucherId/reverse": "reverseVoucher",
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
