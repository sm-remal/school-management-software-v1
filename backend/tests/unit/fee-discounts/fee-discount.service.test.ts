import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/fee-discounts/fee-discount.controller";
import type {
  DiscountRepository,
  DiscountRow,
  DiscountStudent,
} from "../../../src/modules/fee-discounts/fee-discount.interface";
import router from "../../../src/modules/fee-discounts/fee-discount.routes";
import {
  createFeeDiscountService,
  discountAmount,
  discountFor,
  overlaps,
} from "../../../src/modules/fee-discounts/fee-discount.service";
import type { FeeHead, FeeRateRow } from "../../../src/modules/fees/fee.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const clerk = { actorId: "clerk", requestId: "r1", ipAddress: null, userAgent: null };
const admin = { ...clerk, actorId: "admin" };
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
  rateCount: 1,
  usedCount: 0,
  ...overrides,
});

const row = (id: string, overrides: Partial<DiscountRow> = {}): DiscountRow => ({
  id,
  branchId: "b1",
  student: { id: "s1", studentNumber: "N-1", name: "Karim" },
  feeCategoryId: null,
  kind: "DISCOUNT",
  type: "PERCENTAGE",
  value: 50,
  validFrom: d("2027-01-01"),
  validTo: null,
  reason: "Poor family",
  status: "APPROVED",
  requestedById: "clerk",
  requestedByName: "Clerk",
  decidedByName: null,
  decidedAt: null,
  decisionNote: null,
  endedByName: null,
  endedAt: null,
  endReason: null,
  createdAt: d("2026-12-01"),
  ...overrides,
});

describe("discount helpers", () => {
  it("finds overlaps by head and dates", () => {
    const all = row("a", { validTo: d("2027-06-30") });
    assert.equal(overlaps(all, row("b", { feeCategoryId: "t", validFrom: d("2027-06-30") })), true);
    assert.equal(
      overlaps(all, row("b", { feeCategoryId: "t", validFrom: d("2027-07-01") })),
      false,
    );
    const tuition = row("c", { feeCategoryId: "t" });
    assert.equal(overlaps(tuition, row("d", { feeCategoryId: "x" })), false);
    assert.equal(
      overlaps(tuition, row("d", { feeCategoryId: "t", validFrom: d("2030-01-01") })),
      true,
    );
  });

  it("takes a percentage or a capped fixed amount off a fee", () => {
    assert.equal(discountAmount(1500, { type: "PERCENTAGE", value: 50 }), 750);
    assert.equal(discountAmount(1000, { type: "PERCENTAGE", value: 33.33 }), 333.3);
    assert.equal(discountAmount(1000, { type: "PERCENTAGE", value: 100 }), 1000);
    assert.equal(discountAmount(1000, { type: "FIXED_AMOUNT", value: 300 }), 300);
    assert.equal(discountAmount(200, { type: "FIXED_AMOUNT", value: 300 }), 200);
  });

  it("uses an approved discount in effect, the head's own first", () => {
    const discounts = [
      row("all", { validFrom: d("2027-01-01") }),
      row("tuition", { feeCategoryId: "t", validFrom: d("2027-01-01") }),
      row("pending", { feeCategoryId: "x", status: "PENDING" }),
      row("later", { feeCategoryId: "y", validFrom: d("2028-01-01") }),
    ];
    assert.equal(discountFor(discounts, "t", d("2027-03-01"))?.id, "tuition");
    assert.equal(discountFor(discounts, "x", d("2027-03-01"))?.id, "all");
    assert.equal(discountFor(discounts.slice(2), "x", d("2027-03-01")), null);
    assert.equal(discountFor(discounts.slice(2), "y", d("2027-03-01")), null);
  });
});

const harness = () => {
  const students: DiscountStudent[] = [
    {
      id: "s1",
      branchId: "b1",
      studentNumber: "N-1",
      name: "Karim",
      status: "ACTIVE",
      className: "Class 5",
      sectionName: "A",
      rollNumber: "1",
    },
    {
      id: "s2",
      branchId: "b2",
      studentNumber: "N-2",
      name: "Other branch",
      status: "ACTIVE",
      className: "Class 5",
      sectionName: "A",
      rollNumber: "2",
    },
  ];
  const heads = [
    head("t", { name: "Tuition", displayOrder: 1 }),
    head("m", { name: "Meal", displayOrder: 2 }),
    head("adm", { name: "Admission", frequency: "ONE_TIME" }),
    head("old", { status: "INACTIVE" }),
  ];
  const rates: FeeRateRow[] = ["t", "m", "adm"].map((headId, index) => ({
    id: `r${index}`,
    feeCategoryId: headId,
    classKey: "class 5",
    className: "Class 5",
    amount: [1500, 800, 5000][index] as number,
    effectiveFrom: d("2027-01-01"),
    createdByName: null,
    updatedAt: d("2027-01-01"),
  }));
  const state = { rows: [] as DiscountRow[] };
  const events: PersistedAuditEvent[] = [];
  const repository: DiscountRepository = {
    findStudent: async (id) => students.find((entry) => entry.id === id) ?? null,
    searchStudents: async (branchId) => students.filter((entry) => entry.branchId === branchId),
    list: async (branchId, filter) =>
      state.rows.filter(
        (entry) =>
          entry.branchId === branchId && (!filter.status || entry.status === filter.status),
      ),
    find: async (id) => state.rows.find((entry) => entry.id === id) ?? null,
    findLive: async (studentId) =>
      state.rows.filter(
        (entry) =>
          entry.student.id === studentId &&
          (entry.status === "PENDING" || entry.status === "APPROVED"),
      ),
    create: async (branchId, input, requestedById) => {
      const id = `x${state.rows.length + 1}`;
      state.rows.push(
        row(id, {
          branchId,
          feeCategoryId: input.feeCategoryId,
          kind: input.kind,
          type: input.type,
          value: input.value,
          validFrom: d(input.validFrom),
          validTo: input.validTo ? d(input.validTo) : null,
          reason: input.reason,
          status: "PENDING",
          requestedById,
        }),
      );
      return id;
    },
    decide: async (id, decision, actorId) => {
      state.rows = state.rows.map((entry) =>
        entry.id === id
          ? {
              ...entry,
              status: decision.status,
              decisionNote: decision.note,
              decidedByName: actorId,
              decidedAt: d("2027-01-05"),
            }
          : entry,
      );
    },
    end: async (id, endDate, reason, actorId) => {
      state.rows = state.rows.map((entry) =>
        entry.id === id
          ? {
              ...entry,
              validTo: endDate,
              endReason: reason,
              endedByName: actorId,
              endedAt: d("2027-03-01"),
            }
          : entry,
      );
    },
    listHeads: async () => heads,
    listRates: async (classKey) => rates.filter((entry) => entry.classKey === classKey),
  };
  const service = createFeeDiscountService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => d("2027-02-15"),
  });
  return { service, state, events };
};

const request = {
  studentId: "s1",
  feeCategoryId: "t",
  kind: "SCHOLARSHIP" as const,
  type: "PERCENTAGE" as const,
  value: 50,
  validFrom: "2027-01-01",
  validTo: null,
  reason: "Top of the class",
};

describe("fee discount service", () => {
  it("checks a request: student, head, type, value, dates and overlaps", async () => {
    const { service } = harness();
    await assert.rejects(
      service.create("b1", { ...request, studentId: "s2" }, clerk),
      hasCode("FEE_DISCOUNT_STUDENT_NOT_FOUND"),
    );
    await assert.rejects(
      service.create(
        "b1",
        {
          ...request,
          feeCategoryId: null,
          type: "FIXED_AMOUNT",
          value: 300,
          validTo: "2026-12-31",
        },
        clerk,
      ),
      (error: unknown) =>
        hasCode("FEE_DISCOUNT_INVALID")(error) &&
        (error as { details?: unknown[] }).details?.length === 2,
    );
    await assert.rejects(
      service.create("b1", { ...request, feeCategoryId: "old", value: 120 }, clerk),
      (error: unknown) => (error as { details?: unknown[] }).details?.length === 2,
    );
    const created = await service.create("b1", request, clerk);
    assert.deepEqual(
      [created.status, created.head?.name, created.timing],
      ["PENDING", "Tuition", null],
    );
    // A discount for every head overlaps the pending tuition one.
    await assert.rejects(
      service.create("b1", { ...request, feeCategoryId: null, validFrom: "2027-05-01" }, clerk),
      hasCode("FEE_DISCOUNT_OVERLAP"),
    );
    // Another head is fine.
    await service.create(
      "b1",
      { ...request, feeCategoryId: "m", type: "FIXED_AMOUNT", value: 300 },
      clerk,
    );
  });

  it("is approved by someone else, rejected or cancelled with a note, and audited", async () => {
    const { service, events } = harness();
    const created = await service.create("b1", request, clerk);
    await assert.rejects(
      service.approve("b1", created.id, null, false, clerk),
      hasCode("FEE_DISCOUNT_SELF_APPROVAL"),
    );
    await assert.rejects(
      service.approve("b2", created.id, null, false, admin),
      hasCode("FEE_DISCOUNT_NOT_FOUND"),
    );
    const approved = await service.approve("b1", created.id, "Checked", false, admin);
    assert.deepEqual(
      [approved.status, approved.timing, approved.decidedByName],
      ["APPROVED", "CURRENT", "admin"],
    );
    await assert.rejects(
      service.reject("b1", created.id, "Too late", admin),
      hasCode("FEE_DISCOUNT_NOT_PENDING"),
    );

    const second = await service.create("b1", { ...request, feeCategoryId: "m" }, clerk);
    // An all-branch approver may approve their own request.
    const self = await service.create(
      "b1",
      { ...request, feeCategoryId: "adm", validFrom: "2027-03-01" },
      admin,
    );
    assert.equal((await service.approve("b1", self.id, null, true, admin)).timing, "UPCOMING");
    assert.equal((await service.reject("b1", second.id, "No proof", admin)).status, "REJECTED");
    const third = await service.create("b1", { ...request, feeCategoryId: "m" }, clerk);
    assert.equal(
      (await service.cancel("b1", third.id, "Asked by mistake", clerk)).status,
      "CANCELLED",
    );
    assert.deepEqual(
      events.map((event) => event.action),
      [
        "FEE_DISCOUNT_REQUESTED",
        "FEE_DISCOUNT_APPROVED",
        "FEE_DISCOUNT_REQUESTED",
        "FEE_DISCOUNT_REQUESTED",
        "FEE_DISCOUNT_APPROVED",
        "FEE_DISCOUNT_REJECTED",
        "FEE_DISCOUNT_REQUESTED",
        "FEE_DISCOUNT_CANCELLED",
      ],
    );
    assert.equal(events[0]?.entityType, "StudentFeePolicy");
    assert.equal((await service.list("b1", { status: "PENDING" })).length, 0);
  });

  it("ends an approved discount within its dates", async () => {
    const { service } = harness();
    const created = await service.create("b1", request, clerk);
    await assert.rejects(
      service.end("b1", created.id, "2027-02-28", "Left", admin),
      hasCode("FEE_DISCOUNT_NOT_APPROVED"),
    );
    await service.approve("b1", created.id, null, false, admin);
    await assert.rejects(
      service.end("b1", created.id, "2026-12-31", "Too early", admin),
      hasCode("FEE_DISCOUNT_INVALID"),
    );
    const ended = await service.end("b1", created.id, "2027-01-31", "Result dropped", admin);
    assert.deepEqual(
      [ended.validTo, ended.timing, ended.endReason],
      ["2027-01-31", "OVER", "Result dropped"],
    );
    // It can be moved earlier, never later.
    await assert.rejects(
      service.end("b1", created.id, "2027-02-28", "Later", admin),
      hasCode("FEE_DISCOUNT_INVALID"),
    );
  });

  it("previews a month: monthly heads of the class less approved discounts", async () => {
    const { service } = harness();
    const tuition = await service.create("b1", request, clerk);
    await service.approve("b1", tuition.id, null, false, admin);
    await service.create(
      "b1",
      { ...request, feeCategoryId: "m", type: "FIXED_AMOUNT", value: 300 },
      clerk,
    );
    const preview = await service.preview("b1", "s1", undefined);
    assert.equal(preview.date, "2027-02-15");
    assert.deepEqual(
      preview.lines.map((line) => [line.headName, line.amount, line.discount, line.net]),
      [
        ["Tuition", 1500, 750, 750],
        ["Meal", 800, 0, 800],
      ],
    );
    assert.deepEqual([preview.total, preview.discountTotal, preview.net], [2300, 750, 1550]);
    assert.equal(preview.pending.length, 1);
    assert.equal((await service.preview("b1", "s1", "2026-12-01")).lines.length, 0);
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const base = "/branches/:branchId";
    const expected: Record<string, string> = {
      [`GET ${base}`]: "listFeeDiscounts",
      [`GET ${base}/students`]: "searchDiscountStudents",
      [`GET ${base}/students/:studentId/preview`]: "previewStudentFees",
      [`POST ${base}`]: "createFeeDiscount",
      [`POST ${base}/:discountId/approve`]: "approveFeeDiscount",
      [`POST ${base}/:discountId/reject`]: "rejectFeeDiscount",
      [`POST ${base}/:discountId/cancel`]: "cancelFeeDiscount",
      [`POST ${base}/:discountId/end`]: "endFeeDiscount",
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
