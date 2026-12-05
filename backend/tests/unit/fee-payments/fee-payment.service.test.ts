import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/fee-payments/fee-payment.controller";
import type {
  DueBill,
  FineRow,
  PaymentRepository,
  PaymentRow,
} from "../../../src/modules/fee-payments/fee-payment.interface";
import router from "../../../src/modules/fee-payments/fee-payment.routes";
import {
  allocateOldestFirst,
  createFeePaymentService,
} from "../../../src/modules/fee-payments/fee-payment.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: "cashier", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const bill = (
  id: string,
  due: string,
  balance: number,
  overrides: Partial<DueBill> = {},
): DueBill => ({
  id,
  branchId: "b1",
  studentId: "s1",
  invoiceNo: `INV-${id}`,
  title: `Bill ${id}`,
  billingMonth: d(`${due.slice(0, 7)}-01`),
  dueDate: d(due),
  total: balance,
  fineTotal: 0,
  paidTotal: 0,
  balance,
  status: "ISSUED",
  ...overrides,
});

describe("payment helpers", () => {
  it("spreads money over the oldest bills first", () => {
    const bills = [
      bill("mar", "2027-03-10", 1000),
      bill("jan", "2027-01-10", 700),
      bill("feb", "2027-02-10", 500),
    ];
    assert.deepEqual(allocateOldestFirst(bills, 1000.5), [
      { invoiceId: "jan", amount: 700 },
      { invoiceId: "feb", amount: 300.5 },
    ]);
    assert.deepEqual(allocateOldestFirst(bills, 2200), [
      { invoiceId: "jan", amount: 700 },
      { invoiceId: "feb", amount: 500 },
      { invoiceId: "mar", amount: 1000 },
    ]);
  });
});

const harness = (nowAt = new Date("2027-03-15T05:00:00.000Z")) => {
  const state = {
    bills: [
      bill("jan", "2027-01-10", 700),
      bill("feb", "2027-02-10", 500),
      bill("old", "2026-12-10", 300, { status: "CANCELLED" }),
      bill("other", "2027-01-10", 900, { studentId: "s2" }),
    ],
    payments: [] as (PaymentRow & { key: string })[],
    fines: [] as FineRow[],
  };
  const events: PersistedAuditEvent[] = [];
  const repository: PaymentRepository = {
    findStudent: async (id) =>
      id === "s1" || id === "s2"
        ? {
            id,
            branchId: "b1",
            name: `Student ${id}`,
            studentNumber: `N-${id}`,
            className: "Class 5",
            sectionName: "A",
            rollNumber: "1",
          }
        : null,
    findDueBills: async (studentId) =>
      state.bills.filter(
        (entry) =>
          entry.studentId === studentId && entry.status !== "CANCELLED" && entry.balance > 0,
      ),
    findByKey: async (_branch, idempotencyKey) =>
      state.payments.find((entry) => entry.key === idempotencyKey)?.id ?? null,
    createPayment: async (_branch, prefix, payment, ids, plan) => {
      const locked = state.bills.filter((entry) => ids.includes(entry.id));
      const allocations = plan(locked);
      const id = `p${state.payments.length + 1}`;
      for (const entry of allocations) {
        state.bills = state.bills.map((row) =>
          row.id === entry.invoiceId
            ? {
                ...row,
                paidTotal: row.paidTotal + entry.amount,
                balance: row.balance - entry.amount,
                status: row.balance - entry.amount === 0 ? "PAID" : "PARTIALLY_PAID",
              }
            : row,
        );
      }
      state.payments.push({
        id,
        key: payment.idempotencyKey,
        branchId: "b1",
        receiptNo: `${prefix}-27-${String(state.payments.length + 1).padStart(6, "0")}`,
        student: { id: payment.studentId, name: "x", studentNumber: `N-${payment.studentId}` },
        amount: payment.amount,
        method: payment.method,
        reference: payment.reference,
        status: "COMPLETED",
        paidAt: payment.paidAt,
        createdAt: d("2027-03-15"),
        notes: payment.notes,
        receivedById: "cashier",
        receivedByName: "Cashier",
        reversal: null,
        allocations: allocations.map((entry) => ({
          invoiceId: entry.invoiceId,
          invoiceNo: `INV-${entry.invoiceId}`,
          title: "t",
          amount: entry.amount,
          balanceNow: state.bills.find((row) => row.id === entry.invoiceId)?.balance ?? 0,
        })),
      });
      return id;
    },
    findBranch: async () => ({
      name: "Mugda",
      code: "MUGDA",
      address: null,
      phone: null,
      organizationName: "Org",
    }),
    list: async () => state.payments,
    find: async (id) => state.payments.find((entry) => entry.id === id) ?? null,
    findBill: async (id) => state.bills.find((entry) => entry.id === id) ?? null,
    findFine: async (id) => state.fines.find((entry) => entry.id === id) ?? null,
    addFine: async (target, amount, reason) => {
      state.fines.push({
        id: `f${state.fines.length + 1}`,
        invoiceId: target.id,
        amount,
        reason,
        waivedAt: null,
      });
      state.bills = state.bills.map((row) =>
        row.id === target.id
          ? {
              ...row,
              fineTotal: row.fineTotal + amount,
              total: row.total + amount,
              balance: row.balance + amount,
            }
          : row,
      );
    },
    waiveFine: async (fine) => {
      state.fines = state.fines.map((row) =>
        row.id === fine.id ? { ...row, waivedAt: d("2027-03-15") } : row,
      );
      state.bills = state.bills.map((row) =>
        row.id === fine.invoiceId
          ? {
              ...row,
              fineTotal: row.fineTotal - fine.amount,
              total: row.total - fine.amount,
              balance: row.balance - fine.amount,
            }
          : row,
      );
    },
    reversePayment: async (id, input, check) => {
      const payment = state.payments.find((entry) => entry.id === id) as PaymentRow;
      check(payment);
      for (const entry of payment.allocations) {
        state.bills = state.bills.map((row) => {
          if (row.id !== entry.invoiceId) return row;
          const paidTotal = row.paidTotal - entry.amount;
          const balance = row.balance + entry.amount;
          return {
            ...row,
            paidTotal,
            balance,
            status: balance === 0 ? "PAID" : paidTotal > 0 ? "PARTIALLY_PAID" : "ISSUED",
          };
        });
      }
      state.payments = state.payments.map((row) =>
        row.id === id
          ? {
              ...row,
              status: input.kind,
              reversal: {
                kind: input.kind,
                at: new Date("2027-03-15T06:00:00.000Z"),
                byName: "Head",
                reason: input.reason,
                refundMethod: input.refundMethod,
                refundReference: input.refundReference,
                refundedAt: input.refundedAt,
              },
              allocations: row.allocations.map((entry) => ({
                ...entry,
                balanceNow: state.bills.find((bill) => bill.id === entry.invoiceId)?.balance ?? 0,
              })),
            }
          : row,
      );
    },
  };
  const service = createFeePaymentService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => d("2027-03-15"),
    now: () => nowAt,
  });
  return { service, state, events };
};

const pay = {
  studentId: "s1",
  invoiceIds: ["jan", "feb"],
  amount: 1000,
  method: "CASH" as const,
  idempotencyKey: key(1),
};

describe("fee payment service", () => {
  it("lists the student's dues, oldest first", async () => {
    const { service } = harness();
    const dues = await service.dues("b1", "s1");
    assert.deepEqual(
      dues.bills.map((entry) => [entry.invoiceNo, entry.overdue, entry.balance]),
      [
        ["INV-jan", true, 700],
        ["INV-feb", true, 500],
      ],
    );
    assert.equal(dues.totalDue, 1200);
    await assert.rejects(service.dues("b1", "s9"), hasCode("FEE_PAYMENT_STUDENT_NOT_FOUND"));
  });

  it("takes money once per form, oldest bill first, and makes a receipt", async () => {
    const { service, state, events } = harness();
    const receipt = await service.collect("b1", pay, context);
    assert.deepEqual(
      [receipt.receiptNo, receipt.duplicate, receipt.paidOn, receipt.amount],
      ["MUGDA-27-000001", false, "2027-03-15", 1000],
    );
    assert.deepEqual(
      receipt.allocations.map((entry) => [entry.invoiceNo, entry.amount, entry.balanceNow]),
      [
        ["INV-jan", 700, 0],
        ["INV-feb", 300, 200],
      ],
    );
    assert.deepEqual(
      state.bills
        .filter((entry) => entry.studentId === "s1" && entry.id !== "old")
        .map((entry) => entry.status),
      ["PAID", "PARTIALLY_PAID"],
    );
    // Pressing Save again gives the same receipt and takes nothing more.
    const again = await service.collect("b1", pay, context);
    assert.deepEqual([again.receiptNo, again.duplicate], ["MUGDA-27-000001", true]);
    assert.equal(state.payments.length, 1);
    assert.equal(events.filter((event) => event.action === "FEE_PAYMENT_RECEIVED").length, 1);
  });

  it("refuses too much money, wrong bills, a missing reference and bad dates", async () => {
    const { service, state } = harness();
    await assert.rejects(
      service.collect("b1", { ...pay, amount: 1200.01 }, context),
      hasCode("FEE_PAYMENT_TOO_MUCH"),
    );
    await assert.rejects(
      service.collect(
        "b1",
        { ...pay, invoiceIds: ["jan", "old", "other"], idempotencyKey: key(2) },
        context,
      ),
      (error: unknown) =>
        hasCode("FEE_PAYMENT_INVALID")(error) &&
        (error as { details?: unknown[] }).details?.length === 2,
    );
    await assert.rejects(
      service.collect(
        "b1",
        { ...pay, method: "BANK", reference: " ", idempotencyKey: key(3) },
        context,
      ),
      hasCode("FEE_PAYMENT_INVALID"),
    );
    await assert.rejects(
      service.collect("b1", { ...pay, paidOn: "2027-03-16", idempotencyKey: key(4) }, context),
      hasCode("FEE_PAYMENT_INVALID"),
    );
    await assert.rejects(
      service.collect("b1", { ...pay, paidOn: "2026-12-01", idempotencyKey: key(5) }, context),
      hasCode("FEE_PAYMENT_INVALID"),
    );
    assert.equal(state.payments.length, 0);
    // A back-dated bank payment is stored at noon in Dhaka.
    const back = await service.collect(
      "b1",
      {
        ...pay,
        amount: 100,
        method: "BANK",
        reference: "SLIP-9",
        paidOn: "2027-03-01",
        idempotencyKey: key(6),
      },
      context,
    );
    assert.deepEqual([back.paidOn, back.reference], ["2027-03-01", "SLIP-9"]);
    assert.equal(state.payments[0]?.paidAt.toISOString(), "2027-03-01T06:00:00.000Z");
  });

  it("adds a fine by hand and waives it while it is unpaid", async () => {
    const { service, events } = harness();
    const withFine = await service.addFine("b1", "feb", 50, "Paid after the 10th", context);
    assert.deepEqual([withFine.fineTotal, withFine.balance], [50, 550]);
    await assert.rejects(
      service.addFine("b1", "old", 50, "Late", context),
      hasCode("FEE_FINE_INVALID"),
    );
    await assert.rejects(
      service.addFine("b2", "feb", 50, "Late", context),
      hasCode("FEE_PAYMENT_BILL_NOT_FOUND"),
    );
    const waived = await service.waiveFine("b1", "f1", "First time", context);
    assert.deepEqual([waived.fineTotal, waived.balance], [0, 500]);
    await assert.rejects(
      service.waiveFine("b1", "f1", "Again", context),
      hasCode("FEE_FINE_INVALID"),
    );
    // A fine the money already covers cannot be waived.
    await service.addFine("b1", "jan", 30, "Late", context);
    await service.collect("b1", { ...pay, invoiceIds: ["jan"], amount: 730 }, context);
    await assert.rejects(service.waiveFine("b1", "f2", "Sorry", context), hasCode("FEE_FINE_PAID"));
    assert.deepEqual(
      events.map((event) => event.action),
      ["FEE_FINE_ADDED", "FEE_FINE_WAIVED", "FEE_FINE_ADDED", "FEE_PAYMENT_RECEIVED"],
    );
  });

  it("reverses a whole receipt: the bills get the money back and nothing is deleted", async () => {
    const { service, state, events } = harness();
    const head = { ...context, actorId: "head" };
    await service.collect("b1", pay, context);
    // The cashier who took the money cannot reverse it without all-branch access.
    await assert.rejects(
      service.reverse("b1", "p1", "Wrong student", false, context),
      hasCode("FEE_PAYMENT_SELF_REVERSAL"),
    );
    await assert.rejects(
      service.reverse("b2", "p1", "Wrong student", false, head),
      hasCode("FEE_PAYMENT_NOT_FOUND"),
    );
    const reversed = await service.reverse("b1", "p1", "  Wrong student  ", false, head);
    assert.equal(reversed.status, "REVERSED");
    assert.deepEqual(reversed.reversal, {
      kind: "REVERSED",
      at: "2027-03-15T06:00:00.000Z",
      byName: "Head",
      reason: "Wrong student",
      refundMethod: null,
      refundReference: null,
      refundedOn: null,
    });
    assert.deepEqual(
      reversed.allocations.map((entry) => [entry.invoiceNo, entry.amount, entry.balanceNow]),
      [
        ["INV-jan", 700, 700],
        ["INV-feb", 300, 500],
      ],
    );
    assert.deepEqual(
      state.bills
        .filter((entry) => entry.id === "jan" || entry.id === "feb")
        .map((entry) => [entry.status, entry.paidTotal, entry.balance]),
      [
        ["ISSUED", 0, 700],
        ["ISSUED", 0, 500],
      ],
    );
    assert.equal(state.payments.length, 1);
    await assert.rejects(
      service.reverse("b1", "p1", "Again", true, head),
      hasCode("FEE_PAYMENT_NOT_REVERSIBLE"),
    );
    // With all-branch access the cashier may undo their own payment.
    await service.collect("b1", { ...pay, amount: 200, idempotencyKey: key(2) }, context);
    assert.equal(
      (await service.reverse("b1", "p2", "Typed twice", true, context)).status,
      "REVERSED",
    );
    const audit = events.find((event) => event.action === "FEE_PAYMENT_REVERSED");
    assert.deepEqual(audit?.afterData?.bills, [
      { invoiceNo: "INV-jan", amountBack: 700, balanceNow: 700 },
      { invoiceNo: "INV-feb", amountBack: 300, balanceNow: 500 },
    ]);
  });

  it("refunds a receipt with how and when the money went back", async () => {
    const { service, state, events } = harness();
    const head = { ...context, actorId: "head" };
    await service.collect(
      "b1",
      { ...pay, invoiceIds: ["jan"], amount: 700, paidOn: "2027-03-10" },
      context,
    );
    const refund = { reason: "Admission cancelled", method: "BKASH" as const };
    await assert.rejects(
      service.refund("b1", "p1", { ...refund, reference: " " }, false, head),
      hasCode("FEE_PAYMENT_REVERSAL_INVALID"),
    );
    await assert.rejects(
      service.refund(
        "b1",
        "p1",
        { ...refund, reference: "TX1", refundedOn: "2027-03-16" },
        false,
        head,
      ),
      hasCode("FEE_PAYMENT_REVERSAL_INVALID"),
    );
    // The money cannot go back before the day it came in.
    await assert.rejects(
      service.refund(
        "b1",
        "p1",
        { ...refund, reference: "TX1", refundedOn: "2027-03-09" },
        false,
        head,
      ),
      hasCode("FEE_PAYMENT_REVERSAL_INVALID"),
    );
    assert.equal(state.payments[0]?.status, "COMPLETED");
    const refunded = await service.refund(
      "b1",
      "p1",
      { ...refund, reference: " TX1 ", refundedOn: "2027-03-12" },
      false,
      head,
    );
    assert.equal(refunded.status, "REFUNDED");
    assert.deepEqual(
      [
        refunded.reversal?.refundMethod,
        refunded.reversal?.refundReference,
        refunded.reversal?.refundedOn,
      ],
      ["BKASH", "TX1", "2027-03-12"],
    );
    assert.deepEqual(state.bills.find((entry) => entry.id === "jan")?.balance, 700);
    const audit = events.find((event) => event.action === "FEE_PAYMENT_REFUNDED");
    assert.deepEqual(
      [audit?.afterData?.refundMethod, audit?.afterData?.refundedOn, audit?.afterData?.amount],
      ["BKASH", "2027-03-12", 700],
    );
  });

  it("lets a paid fine be waived once its payment is reversed", async () => {
    const { service } = harness();
    await service.addFine("b1", "jan", 30, "Late", { ...context, actorId: "head" });
    await service.collect("b1", { ...pay, invoiceIds: ["jan"], amount: 730 }, context);
    await assert.rejects(service.waiveFine("b1", "f1", "Sorry", context), hasCode("FEE_FINE_PAID"));
    await service.reverse("b1", "p1", "Fine was a mistake", false, { ...context, actorId: "head" });
    const waived = await service.waiveFine("b1", "f1", "Sorry", context);
    assert.deepEqual([waived.fineTotal, waived.balance], [0, 700]);
  });

  it("shows the payment day in Dhaka, even just after midnight", async () => {
    // 01:30 on 15 March in Dhaka is 19:30 UTC on the 14th.
    const { service, state } = harness(new Date("2027-03-14T19:30:00.000Z"));
    const receipt = await service.collect("b1", pay, context);
    assert.equal(state.payments[0]?.paidAt.toISOString(), "2027-03-14T19:30:00.000Z");
    assert.equal(receipt.paidOn, "2027-03-15");
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const base = "/branches/:branchId";
    const expected: Record<string, string> = {
      [`GET ${base}/students/:studentId/dues`]: "getStudentDues",
      [`GET ${base}`]: "listPayments",
      [`POST ${base}`]: "collectPayment",
      [`POST ${base}/bills/:invoiceId/fines`]: "addBillFine",
      [`POST ${base}/fines/:fineId/waive`]: "waiveBillFine",
      [`POST ${base}/:paymentId/reverse`]: "reversePayment",
      [`POST ${base}/:paymentId/refund`]: "refundPayment",
      [`GET ${base}/:paymentId`]: "getReceipt",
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
