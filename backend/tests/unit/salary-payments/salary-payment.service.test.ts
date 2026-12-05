import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { RunStatus } from "../../../src/modules/payroll-runs/payroll-run.interface";
import * as controller from "../../../src/modules/salary-payments/salary-payment.controller";
import type {
  PayableItem,
  PayableRun,
  PaymentRow,
  SalaryPaymentRepository,
} from "../../../src/modules/salary-payments/salary-payment.interface";
import router from "../../../src/modules/salary-payments/salary-payment.routes";
import {
  createSalaryPaymentService,
  statusFor,
} from "../../../src/modules/salary-payments/salary-payment.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

describe("payroll status from payments", () => {
  it("is PAID when every line above 0 is paid, FINALIZED when some are, APPROVED when none", () => {
    assert.equal(
      statusFor([
        { net: 100, paid: true },
        { net: 0, paid: false },
      ]),
      "PAID",
    );
    assert.equal(
      statusFor([
        { net: 100, paid: true },
        { net: 50, paid: false },
      ]),
      "FINALIZED",
    );
    assert.equal(
      statusFor([
        { net: 100, paid: false },
        { net: 0, paid: false },
      ]),
      "APPROVED",
    );
  });
});

const harness = (status: RunStatus = "APPROVED") => {
  const run: { value: PayableRun } = {
    value: {
      id: "run1",
      branchId: "b1",
      periodYear: 2027,
      periodMonth: 3,
      status,
      approvedAt: new Date("2027-04-03T06:00:00.000Z"),
    },
  };
  const state = {
    items: [
      {
        id: "i1",
        employeeId: "e1",
        employeeNo: "E1",
        fullName: "Employee 1",
        netSalary: 16400,
        paid: false,
      },
      {
        id: "i2",
        employeeId: "e2",
        employeeNo: "E2",
        fullName: "Employee 2",
        netSalary: 15800.5,
        paid: false,
      },
      {
        id: "i3",
        employeeId: "e3",
        employeeNo: "E3",
        fullName: "Employee 3",
        netSalary: 0,
        paid: false,
      },
    ] as PayableItem[],
    payments: [] as PaymentRow[],
    recorded: 0,
  };
  const events: PersistedAuditEvent[] = [];
  const recompute = (): RunStatus =>
    statusFor(state.items.map((item) => ({ net: item.netSalary, paid: item.paid })));
  const repository: SalaryPaymentRepository = {
    listPayableRuns: async () => [
      {
        month: "2027-02",
        status: "PAID",
        employeeCount: 3,
        totalNet: 30000,
        paidCount: 3,
        unpaidCount: 0,
        unpaidTotal: 0,
      },
      {
        month: "2027-03",
        status: "FINALIZED",
        employeeCount: 3,
        totalNet: 32200.5,
        paidCount: 1,
        unpaidCount: 1,
        unpaidTotal: 15800.5,
      },
      {
        month: "2027-01",
        status: "PAID",
        employeeCount: 3,
        totalNet: 29000,
        paidCount: 3,
        unpaidCount: 0,
        unpaidTotal: 0,
      },
      {
        month: "2026-12",
        status: "APPROVED",
        employeeCount: 3,
        totalNet: 28000,
        paidCount: 0,
        unpaidCount: 3,
        unpaidTotal: 28000,
      },
    ],
    findRun: async (branchId, year, month) =>
      branchId === "b1" && year === 2027 && month === 3 ? run.value : null,
    listItems: async () => state.items,
    recordPayments: async (_runId, payments, details) => {
      if (!["APPROVED", "FINALIZED", "PAID"].includes(run.value.status)) return null;
      state.recorded += 1;
      for (const payment of payments) {
        state.items = state.items.map((item) =>
          item.id === payment.itemId ? { ...item, paid: true } : item,
        );
        const item = state.items.find((entry) => entry.id === payment.itemId) as PayableItem;
        state.payments.push({
          id: `p-${payment.itemId}`,
          branchId: "b1",
          runId: "run1",
          periodYear: 2027,
          periodMonth: 3,
          employeeNo: item.employeeNo,
          fullName: item.fullName,
          amount: payment.amount,
          method: details.method,
          reference: details.reference,
          paidOn: details.paidOn,
          status: "COMPLETED",
        });
      }
      run.value = { ...run.value, status: recompute() };
      return run.value.status;
    },
    findPayment: async (paymentId) =>
      state.payments.find((payment) => payment.id === paymentId) ?? null,
    reversePayment: async (paymentId) => {
      const payment = state.payments.find((entry) => entry.id === paymentId);
      if (payment?.status !== "COMPLETED") return null;
      state.payments = state.payments.map((entry) =>
        entry.id === paymentId ? { ...entry, status: "REVERSED" } : entry,
      );
      state.items = state.items.map((item) =>
        `p-${item.id}` === paymentId ? { ...item, paid: false } : item,
      );
      run.value = { ...run.value, status: recompute() };
      return run.value.status;
    },
  };
  const service = createSalaryPaymentService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => "2027-04-10",
  });
  return { service, state, events, run };
};

const input = { itemIds: null, method: "BANK" as const, paidOn: "2027-04-05", reference: " TX-1 " };

describe("salary payment service", () => {
  it("pays chosen employees, then the rest, finalizing and then paying the payroll", async () => {
    const { service, state, events, run } = harness();
    const first = await service.pay("b1", "2027-03", { ...input, itemIds: ["i1"] }, context);
    assert.deepEqual(first, { paid: 1, total: 16400, runStatus: "FINALIZED" });
    assert.equal(state.payments[0]?.reference, "TX-1");
    assert.equal(events.at(-1)?.action, "SALARY_PAID");
    assert.deepEqual(events.at(-1)?.beforeData, { runStatus: "APPROVED" });

    // The rest: e3 has nothing to pay, so only e2.
    const rest = await service.pay("b1", "2027-03", input, context);
    assert.deepEqual(rest, { paid: 1, total: 15800.5, runStatus: "PAID" });
    assert.equal(run.value.status, "PAID");
    await assert.rejects(
      service.pay("b1", "2027-03", input, context),
      hasCode("SALARY_PAY_NOTHING"),
    );
  });

  it("refuses an unapproved payroll, wrong dates and wrong lines", async () => {
    const draft = harness("SUBMITTED");
    await assert.rejects(
      draft.service.pay("b1", "2027-03", input, context),
      hasCode("PAYROLL_NOT_APPROVED"),
    );
    const { service, state } = harness();
    await assert.rejects(
      service.pay("b1", "2027-02", input, context),
      hasCode("PAYROLL_RUN_NOT_FOUND"),
    );
    await assert.rejects(
      service.pay("b1", "2027-03", { ...input, paidOn: "2027-04-02" }, context),
      hasCode("SALARY_PAY_INVALID"),
    );
    await assert.rejects(
      service.pay("b1", "2027-03", { ...input, paidOn: "2027-04-11" }, context),
      hasCode("SALARY_PAY_INVALID"),
    );
    await service.pay("b1", "2027-03", { ...input, itemIds: ["i1"] }, context);
    await assert.rejects(
      service.pay("b1", "2027-03", { ...input, itemIds: ["i1", "i3", "nope"] }, context),
      (error: unknown) =>
        hasCode("SALARY_PAY_INVALID")(error) &&
        (error as { details?: unknown[] }).details?.length === 3,
    );
    assert.equal(state.recorded, 1);
  });

  it("reverses a wrong payment; the payroll goes back as far as nothing is paid", async () => {
    const { service, events, run } = harness();
    await service.pay("b1", "2027-03", input, context);
    assert.equal(run.value.status, "PAID");
    assert.deepEqual(await service.reverse("b1", "p-i2", " Wrong account ", context), {
      runStatus: "FINALIZED",
    });
    assert.equal(events.at(-1)?.action, "SALARY_PAYMENT_REVERSED");
    assert.deepEqual(events.at(-1)?.afterData, {
      status: "REVERSED",
      reason: "Wrong account",
      runStatus: "FINALIZED",
    });
    await assert.rejects(
      service.reverse("b1", "p-i2", "Again", context),
      hasCode("SALARY_PAYMENT_NOT_COMPLETED"),
    );
    await assert.rejects(
      service.reverse("b2", "p-i1", "Other branch", context),
      hasCode("SALARY_PAYMENT_NOT_FOUND"),
    );
    assert.deepEqual(await service.reverse("b1", "p-i1", "Wrong month", context), {
      runStatus: "APPROVED",
    });
    // Paid again after the reversal.
    assert.equal(
      (await service.pay("b1", "2027-03", { ...input, itemIds: ["i2"] }, context)).runStatus,
      "FINALIZED",
    );
  });

  it("lists approved payrolls with the months still owing first", async () => {
    const { service } = harness();
    assert.deepEqual(
      (await service.payableRuns("b1")).map((run) => [run.month, run.unpaidCount]),
      [
        ["2026-12", 3],
        ["2027-03", 1],
        ["2027-02", 0],
        ["2027-01", 0],
      ],
    );
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "POST /branches/:branchId/months/:month/pay": "paySalaries",
      "POST /branches/:branchId/payments/:paymentId/reverse": "reverseSalaryPayment",
      "GET /branches/:branchId/employees/:employeeId/payslips": "listEmployeePayslips",
      "GET /branches/:branchId": "listPayableRuns",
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
