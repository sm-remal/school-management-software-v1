import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/fee-invoices/fee-invoice.controller";
import type {
  ApprovedDiscount,
  BillDetailRow,
  BillStudent,
  InvoiceRepository,
  NewBill,
} from "../../../src/modules/fee-invoices/fee-invoice.interface";
import router from "../../../src/modules/fee-invoices/fee-invoice.routes";
import {
  createFeeInvoiceService,
  stateOf,
} from "../../../src/modules/fee-invoices/fee-invoice.service";
import type { FeeHead, FeeRateRow } from "../../../src/modules/fees/fee.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: "clerk", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const head = (id: string, overrides: Partial<FeeHead> = {}): FeeHead => ({
  id,
  code: id.toUpperCase(),
  name: id[0]?.toUpperCase() + id.slice(1),
  description: null,
  frequency: "MONTHLY",
  displayOrder: 0,
  status: "ACTIVE",
  rateCount: 1,
  usedCount: 0,
  ...overrides,
});

const rate = (headId: string, className: string, amount: number, from: string): FeeRateRow => ({
  id: `${headId}-${className}-${from}`,
  feeCategoryId: headId,
  classKey: className.toLowerCase(),
  className,
  amount,
  effectiveFrom: d(from),
  createdByName: null,
  updatedAt: d(from),
});

const student = (id: string, className: string, roll: string): BillStudent => ({
  studentId: id,
  name: `Student ${id}`,
  studentNumber: `N-${id}`,
  rollNumber: roll,
  classId: className === "Class 5" ? "c5" : "c6",
  className,
  sectionId: "sA",
  sectionName: "A",
});

const harness = () => {
  const heads = [
    head("tuition", { displayOrder: 1 }),
    head("meal", { displayOrder: 2 }),
    head("admission", { frequency: "ONE_TIME" }),
    head("exam", { frequency: "ONE_TIME" }),
    head("old", { status: "INACTIVE" }),
  ];
  const rates = [
    rate("tuition", "Class 5", 1000, "2027-01-01"),
    rate("tuition", "Class 5", 1200, "2027-03-01"),
    rate("meal", "Class 5", 500, "2027-01-01"),
    rate("old", "Class 5", 50, "2027-01-01"),
    rate("exam", "Class 5", 300, "2027-01-01"),
  ];
  const students = [
    student("s2", "Class 5", "2"),
    student("s1", "Class 5", "1"),
    student("s3", "Class 6", "1"), // no rates for Class 6
    student("s4", "Class 5", "3"),
  ];
  const discounts: ApprovedDiscount[] = [
    {
      id: "half",
      studentId: "s1",
      status: "APPROVED",
      feeCategoryId: "tuition",
      validFrom: d("2027-01-01"),
      validTo: null,
      type: "PERCENTAGE",
      value: 50,
    },
    {
      id: "free",
      studentId: "s4",
      status: "APPROVED",
      feeCategoryId: null,
      validFrom: d("2027-01-01"),
      validTo: null,
      type: "PERCENTAGE",
      value: 100,
    },
  ];
  const state = {
    bills: [] as (NewBill & { id: string; invoiceNo: string; cancelled: boolean })[],
  };
  const events: PersistedAuditEvent[] = [];
  const repository: InvoiceRepository = {
    findBranch: async (id) =>
      id === "b1"
        ? { id, code: "MUGDA", name: "Mugda", address: null, phone: null, organizationName: "Org" }
        : null,
    findCurrentYear: async () => ({
      id: "y1",
      name: "2027",
      startDate: d("2027-01-01"),
      endDate: d("2027-12-31"),
    }),
    findClasses: async () => [
      { id: "c5", name: "Class 5" },
      { id: "c6", name: "Class 6" },
    ],
    findStudents: async (_year, classId, ids) =>
      students.filter(
        (entry) =>
          (!classId || entry.classId === classId) && (!ids || ids.includes(entry.studentId)),
      ),
    findLiveMonthly: async (ids, month) =>
      state.bills
        .filter(
          (bill) =>
            !bill.cancelled &&
            bill.kind === "MONTHLY" &&
            ids.includes(bill.studentId) &&
            bill.billingMonth?.getTime() === month.getTime(),
        )
        .map((bill) => ({ studentId: bill.studentId, invoiceNo: bill.invoiceNo })),
    findLiveOneTime: async (ids, title) =>
      state.bills
        .filter(
          (bill) =>
            !bill.cancelled &&
            bill.kind === "ONE_TIME" &&
            ids.includes(bill.studentId) &&
            bill.title.toLowerCase() === title.trim().toLowerCase(),
        )
        .map((bill) => ({ studentId: bill.studentId, invoiceNo: bill.invoiceNo })),
    listHeads: async () => heads,
    listRates: async () => rates,
    findApprovedDiscounts: async (ids) =>
      discounts.filter((entry) => ids.includes(entry.studentId)),
    createBills: async (_branch, _year, bills) => {
      const created = bills.map((bill) => {
        const invoiceNo = `MUGDA-INV-27-${String(state.bills.length + 1).padStart(6, "0")}`;
        state.bills.push({
          ...bill,
          id: `i${state.bills.length + 1}`,
          invoiceNo,
          cancelled: false,
        });
        return { studentId: bill.studentId, invoiceNo };
      });
      return { created, skipped: [] };
    },
    list: async () => [],
    find: async (id) => {
      const bill = state.bills.find((entry) => entry.id === id);
      if (!bill) return null;
      const row: BillDetailRow = {
        id: bill.id,
        branchId: "b1",
        invoiceNo: bill.invoiceNo,
        kind: bill.kind,
        title: bill.title,
        billingMonth: bill.billingMonth,
        student: { id: bill.studentId, name: "x", studentNumber: `N-${bill.studentId}` },
        className: "Class 5",
        sectionName: "A",
        rollNumber: "1",
        issueDate: d("2027-03-01"),
        dueDate: bill.dueDate,
        subtotal: bill.subtotal,
        discountTotal: bill.discountTotal,
        fineTotal: 0,
        total: bill.total,
        paidTotal: bill.studentId === "s2" ? 100 : 0,
        balance: bill.total,
        status: bill.cancelled ? "CANCELLED" : bill.total === 0 ? "PAID" : "ISSUED",
        lines: [],
        createdByName: null,
        cancelledByName: null,
        cancelledAt: null,
        cancelReason: null,
        fines: [],
        payments: [],
      };
      return row;
    },
    cancel: async (id) => {
      state.bills = state.bills.map((bill) =>
        bill.id === id ? { ...bill, cancelled: true } : bill,
      );
    },
  };
  const service = createFeeInvoiceService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => d("2027-03-15"),
  });
  return { service, state, events };
};

describe("monthly bills", () => {
  it("plans each student's month from the fee list less approved discounts", async () => {
    const { service } = harness();
    const plan = await service.previewMonthly("b1", { month: "2027-03" });
    assert.equal(plan.dueDate, "2027-03-10");
    assert.equal(plan.title, "Monthly fee — March 2027");
    assert.deepEqual(
      plan.rows.map((row) => [
        row.student.studentId,
        row.status,
        row.subtotal,
        row.discountTotal,
        row.total,
      ]),
      [
        ["s1", "NEW", 1700, 600, 1100],
        ["s2", "NEW", 1700, 0, 1700],
        ["s4", "NEW", 1700, 1700, 0],
        ["s3", "NO_FEES", 0, 0, 0],
      ],
    );
    // Inactive and one-time heads are left out; the March rate applies.
    assert.deepEqual(
      plan.rows[0]?.lines.map((line) => [line.headName, line.amount, line.net]),
      [
        ["Tuition", 1200, 600],
        ["Meal", 500, 500],
      ],
    );
    assert.deepEqual(plan.summary, {
      students: 4,
      toBill: 3,
      alreadyBilled: 0,
      noFees: 1,
      total: 2800,
    });
    // February uses the older rate.
    assert.equal(
      (await service.previewMonthly("b1", { month: "2027-02" })).rows[1]?.subtotal,
      1500,
    );
  });

  it("creates the bills once; running again bills nobody", async () => {
    const { service, state, events } = harness();
    const result = await service.createMonthly("b1", { month: "2027-03", classId: "c5" }, context);
    assert.deepEqual(
      [result.created, result.total, result.first, result.last],
      [3, 2800, "MUGDA-INV-27-000001", "MUGDA-INV-27-000003"],
    );
    const s1 = state.bills.find((bill) => bill.studentId === "s1");
    assert.deepEqual(
      s1?.lines.map((line) => [line.description, line.discountId]),
      [
        ["Tuition — March 2027", "half"],
        ["Meal — March 2027", null],
      ],
    );
    assert.equal(s1?.dueDate.toISOString().slice(0, 10), "2027-03-10");
    const again = await service.previewMonthly("b1", { month: "2027-03", classId: "c5" });
    assert.equal(again.summary.alreadyBilled, 3);
    assert.equal(again.rows[0]?.existingInvoiceNo, "MUGDA-INV-27-000001");
    await assert.rejects(
      service.createMonthly("b1", { month: "2027-03", classId: "c5" }, context),
      hasCode("FEE_BILL_NOTHING_TO_BILL"),
    );
    assert.equal(events[0]?.action, "FEE_BILLS_CREATED");
    assert.equal((events[0]?.afterData as { created?: number } | null)?.created, 3);
  });

  it("refuses a month outside the academic year and an unknown branch", async () => {
    const { service } = harness();
    await assert.rejects(
      service.previewMonthly("b1", { month: "2028-01" }),
      hasCode("FEE_BILL_INVALID"),
    );
    await assert.rejects(
      service.previewMonthly("b9", { month: "2027-03" }),
      hasCode("FEE_BILL_BRANCH_NOT_FOUND"),
    );
  });
});

describe("one-time bills and cancelling", () => {
  it("bills chosen one-time heads under a title, once per title", async () => {
    const { service } = harness();
    await assert.rejects(
      service.previewOneTime("b1", {
        title: "Exam",
        headIds: ["tuition", "old"],
        dueDate: "2027-03-20",
        classId: "c5",
      }),
      (error: unknown) =>
        hasCode("FEE_BILL_INVALID")(error) &&
        (error as { details?: unknown[] }).details?.length === 2,
    );
    const input = {
      title: "1st semester exam fee",
      headIds: ["exam"],
      dueDate: "2027-03-20",
      studentIds: ["s1", "s2"],
    };
    const plan = await service.previewOneTime("b1", input);
    assert.deepEqual(
      plan.rows.map((row) => [row.student.studentId, row.status, row.total]),
      [
        ["s1", "NEW", 300],
        ["s2", "NEW", 300],
      ],
    );
    assert.equal((await service.createOneTime("b1", input, context)).created, 2);
    const again = await service.previewOneTime("b1", {
      ...input,
      title: " 1ST SEMESTER EXAM FEE ",
    });
    assert.equal(again.summary.alreadyBilled, 2);
  });

  it("cancels a bill with no payment, with a reason", async () => {
    const { service, state, events } = harness();
    await service.createMonthly("b1", { month: "2027-03", classId: "c5" }, context);
    const s1 = state.bills.find((bill) => bill.studentId === "s1");
    const s2 = state.bills.find((bill) => bill.studentId === "s2");
    const cancelled = await service.cancel("b1", s1?.id ?? "", "Wrong class", context);
    assert.equal(cancelled.state, "CANCELLED");
    await assert.rejects(
      service.cancel("b1", s1?.id ?? "", "Again", context),
      hasCode("FEE_BILL_CANCELLED"),
    );
    await assert.rejects(
      service.cancel("b1", s2?.id ?? "", "Paid", context),
      hasCode("FEE_BILL_HAS_PAYMENTS"),
    );
    await assert.rejects(
      service.cancel("b2", s2?.id ?? "", "Other", context),
      hasCode("FEE_BILL_NOT_FOUND"),
    );
    assert.equal(events.at(-1)?.action, "FEE_BILL_CANCELLED");
    // Once cancelled, the month can be billed again for that student.
    assert.equal(
      (await service.previewMonthly("b1", { month: "2027-03", classId: "c5" })).summary.toBill,
      1,
    );
  });

  it("shows overdue, partly paid, paid and cancelled states", () => {
    const today = d("2027-03-15");
    const row = { status: "ISSUED" as const, dueDate: d("2027-03-10"), balance: 100 };
    assert.equal(stateOf(row, today), "OVERDUE");
    assert.equal(stateOf({ ...row, dueDate: d("2027-03-20") }, today), "UNPAID");
    assert.equal(
      stateOf({ ...row, status: "PARTIALLY_PAID", dueDate: d("2027-03-20") }, today),
      "PARTIALLY_PAID",
    );
    assert.equal(stateOf({ ...row, status: "PAID", balance: 0 }, today), "PAID");
    assert.equal(stateOf({ ...row, status: "CANCELLED" }, today), "CANCELLED");
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const base = "/branches/:branchId";
    const expected: Record<string, string> = {
      [`GET ${base}/setup`]: "getBillSetup",
      [`GET ${base}`]: "listBills",
      [`POST ${base}/monthly/preview`]: "previewMonthlyBills",
      [`POST ${base}/monthly`]: "createMonthlyBills",
      [`POST ${base}/one-time/preview`]: "previewOneTimeBills",
      [`POST ${base}/one-time`]: "createOneTimeBills",
      [`GET ${base}/:invoiceId`]: "getBill",
      [`POST ${base}/:invoiceId/cancel`]: "cancelBill",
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
