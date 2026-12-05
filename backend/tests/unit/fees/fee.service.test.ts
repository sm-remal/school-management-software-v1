import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/fees/fee.controller";
import type {
  BranchClass,
  FeeHead,
  FeeRateRow,
  FeeRepository,
} from "../../../src/modules/fees/fee.interface";
import router from "../../../src/modules/fees/fee.routes";
import {
  buildFeeList,
  classKeyOf,
  createFeeService,
  rateOn,
} from "../../../src/modules/fees/fee.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const head = (id: string, overrides: Partial<FeeHead> = {}): FeeHead => ({
  id,
  code: id.toUpperCase(),
  name: `Head ${id}`,
  description: null,
  frequency: "MONTHLY",
  displayOrder: 0,
  status: "ACTIVE",
  rateCount: 0,
  usedCount: 0,
  ...overrides,
});

const rate = (
  id: string,
  feeCategoryId: string,
  className: string,
  amount: number,
  from: string,
): FeeRateRow => ({
  id,
  feeCategoryId,
  classKey: classKeyOf(className),
  className,
  amount,
  effectiveFrom: d(from),
  createdByName: null,
  updatedAt: d(from),
});

const classes: BranchClass[] = [
  { name: "Class 5", branchName: "Mugda", displayOrder: 2 },
  { name: "class  5 ", branchName: "Banasree", displayOrder: 5 },
  { name: "Class 12", branchName: "Mugda", displayOrder: 1 },
];

describe("fee helpers", () => {
  it("joins class names across branches and finds the rate in effect", () => {
    assert.equal(classKeyOf("  Class   5 "), "class 5");
    const rates = [
      rate("r1", "tuition", "Class 5", 1000, "2027-01-01"),
      rate("r2", "tuition", "Class 5", 1200, "2027-07-01"),
      rate("r3", "tuition", "Class 12", 2000, "2027-01-01"),
    ];
    assert.equal(rateOn(rates, "tuition", "class 5", d("2026-12-31")), null);
    assert.equal(rateOn(rates, "tuition", "class 5", d("2027-06-30"))?.amount, 1000);
    assert.equal(rateOn(rates, "tuition", "class 5", d("2027-07-01"))?.amount, 1200);
  });

  it("builds the fee list by class order with the monthly total", () => {
    const heads = [
      head("tuition", { displayOrder: 1 }),
      head("admission", { frequency: "ONE_TIME", displayOrder: 2 }),
      head("old", { status: "INACTIVE", displayOrder: 3 }),
    ];
    const rates = [
      rate("r1", "tuition", "Class 5", 1000, "2027-01-01"),
      rate("r2", "admission", "Class 5", 5000, "2027-01-01"),
      rate("r3", "old", "Class 5", 50, "2027-01-01"),
      rate("r4", "tuition", "Class 9", 1500, "2027-01-01"),
    ];
    const list = buildFeeList(d("2027-02-01"), heads, rates, classes);
    assert.deepEqual(
      list.classes.map((entry) => [entry.className, entry.branches, entry.monthlyTotal]),
      [
        ["Class 12", ["Mugda"], 0],
        ["Class 5", ["Banasree", "Mugda"], 1000],
      ],
    );
    assert.deepEqual(list.classes[1]?.cells, [
      { rateId: "r1", amount: 1000, effectiveFrom: "2027-01-01" },
      { rateId: "r2", amount: 5000, effectiveFrom: "2027-01-01" },
      { rateId: "r3", amount: 50, effectiveFrom: "2027-01-01" },
    ]);
    assert.deepEqual(list.unmatched, [{ classKey: "class 9", className: "Class 9", rates: 1 }]);
  });
});

const harness = () => {
  const state = {
    heads: [head("tuition"), head("exam", { frequency: "ONE_TIME", status: "INACTIVE" })],
    rates: [rate("r1", "tuition", "Class 5", 1000, "2027-01-01")] as FeeRateRow[],
    saves: 0,
  };
  const events: PersistedAuditEvent[] = [];
  let next = 0;
  const repository: FeeRepository = {
    listHeads: async () =>
      state.heads.map((entry) => ({
        ...entry,
        rateCount: state.rates.filter((r) => r.feeCategoryId === entry.id).length,
      })),
    createHead: async (data) => {
      const created = head(`h${++next}`, { ...data });
      state.heads.push(created);
      return created;
    },
    updateHead: async (headId, data) => {
      state.heads = state.heads.map((entry) =>
        entry.id === headId
          ? {
              ...entry,
              ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)),
            }
          : entry,
      );
      return state.heads.find((entry) => entry.id === headId) as FeeHead;
    },
    deleteHead: async (headId) => {
      state.heads = state.heads.filter((entry) => entry.id !== headId);
    },
    listRates: async (classKey) =>
      state.rates.filter((entry) => !classKey || entry.classKey === classKey),
    findRate: async (rateId) => state.rates.find((entry) => entry.id === rateId) ?? null,
    saveRates: async (changes) => {
      state.saves += 1;
      for (const change of changes) {
        state.rates = state.rates.filter(
          (entry) =>
            !(
              entry.feeCategoryId === change.feeCategoryId &&
              entry.classKey === change.classKey &&
              entry.effectiveFrom.getTime() === change.effectiveFrom.getTime()
            ),
        );
        state.rates.push({
          ...change,
          id: `r${state.rates.length + 10}`,
          createdByName: "Admin",
          updatedAt: change.effectiveFrom,
        });
      }
    },
    deleteRate: async (rateId) => {
      state.rates = state.rates.filter((entry) => entry.id !== rateId);
    },
    listClasses: async () => classes,
  };
  const service = createFeeService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => d("2027-03-15"),
  });
  return { service, state, events };
};

describe("fee service", () => {
  it("creates, changes and deletes fee heads", async () => {
    const { service, events } = harness();
    const created = await service.createHead(
      {
        code: "admission",
        name: " Admission fee ",
        description: null,
        frequency: "ONE_TIME",
        displayOrder: 2,
      },
      context,
    );
    assert.deepEqual([created.code, created.name], ["ADMISSION", "Admission fee"]);
    await assert.rejects(
      service.createHead(
        {
          code: "TUITION",
          name: "Again",
          description: null,
          frequency: "MONTHLY",
          displayOrder: 0,
        },
        context,
      ),
      hasCode("FEE_HEAD_CODE_TAKEN"),
    );
    const changed = await service.updateHead(created.id, { status: "INACTIVE" }, context);
    assert.equal(changed.status, "INACTIVE");
    // A head with rates cannot be deleted.
    await assert.rejects(service.deleteHead("tuition", context), hasCode("FEE_HEAD_IN_USE"));
    await service.deleteHead(created.id, context);
    await assert.rejects(service.deleteHead("nope", context), hasCode("FEE_HEAD_NOT_FOUND"));
    assert.deepEqual(
      events.map((event) => [event.action, event.module, event.branchId]),
      [
        ["FEE_HEAD_CREATED", "fees", null],
        ["FEE_HEAD_UPDATED", "fees", null],
        ["FEE_HEAD_DELETED", "fees", null],
      ],
    );
  });

  it("sets rates from a date, skips unchanged ones and refuses bad entries", async () => {
    const { service, state, events } = harness();
    const result = await service.setRates(
      "2027-07-01",
      [
        { feeCategoryId: "tuition", className: "class 5", amount: 1200 },
        { feeCategoryId: "tuition", className: "Class 12", amount: 2000.5 },
      ],
      context,
    );
    assert.deepEqual([result.saved, result.skipped], [2, 0]);
    assert.equal(result.list.date, "2027-07-01");
    assert.equal(
      result.list.classes.find((entry) => entry.classKey === "class 5")?.cells[1]?.amount, // heads: "Head exam", "Head tuition"
      1200,
    );
    // The earlier rate is kept as history.
    assert.deepEqual(
      (await service.getRateHistory("Class 5")).map((entry) => [entry.effectiveFrom, entry.amount]),
      [
        ["2027-07-01", 1200],
        ["2027-01-01", 1000],
      ],
    );
    // The same amount again changes nothing.
    const again = await service.setRates(
      "2027-08-01",
      [{ feeCategoryId: "tuition", className: "Class 5", amount: 1200 }],
      context,
    );
    assert.deepEqual([again.saved, again.skipped], [0, 1]);
    assert.equal(events.filter((event) => event.action === "FEE_RATES_SET").length, 1);
    const changes = (events[0]?.afterData as { changes?: unknown[] } | null)?.changes;
    assert.deepEqual(changes?.[0], {
      head: "TUITION",
      class: "Class 5",
      before: 1000,
      after: 1200,
    });

    const savesBefore = state.saves;
    await assert.rejects(
      service.setRates(
        "2027-07-01",
        [
          { feeCategoryId: "tuition", className: "Class 9", amount: 1 },
          { feeCategoryId: "exam", className: "Class 5", amount: 1 },
          { feeCategoryId: "missing", className: "Class 5", amount: 1 },
          { feeCategoryId: "tuition", className: "Class 12", amount: 1 },
          { feeCategoryId: "tuition", className: "class 12", amount: 2 },
        ],
        context,
      ),
      (error: unknown) =>
        hasCode("FEE_RATES_INVALID")(error) &&
        (error as { details?: unknown[] }).details?.length === 4,
    );
    assert.equal(state.saves, savesBefore);
  });

  it("shows the list for today by default and deletes a rate", async () => {
    const { service, events } = harness();
    const list = await service.getFeeList(undefined);
    assert.equal(list.date, "2027-03-15");
    await service.deleteRate("r1", context);
    assert.equal((await service.getFeeList(undefined)).classes[1]?.cells[1], null);
    await assert.rejects(service.deleteRate("r1", context), hasCode("FEE_RATE_NOT_FOUND"));
    assert.equal(events.at(-1)?.action, "FEE_RATE_DELETED");
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "GET /heads": "listFeeHeads",
      "POST /heads": "createFeeHead",
      "PATCH /heads/:headId": "updateFeeHead",
      "DELETE /heads/:headId": "deleteFeeHead",
      "GET /list": "getFeeList",
      "GET /rates": "getFeeRateHistory",
      "PUT /rates": "setFeeRates",
      "DELETE /rates/:rateId": "deleteFeeRate",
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
