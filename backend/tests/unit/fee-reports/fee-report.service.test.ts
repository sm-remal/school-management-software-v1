import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/fee-reports/fee-report.controller";
import type {
  CollectionPaymentRow,
  DueBillRow,
  DueStudentRow,
  FeeReportRepository,
  LedgerBillRow,
  LedgerPaymentRow,
  MonthlyBillRow,
  ReportBranch,
} from "../../../src/modules/fee-reports/fee-report.interface";
import router from "../../../src/modules/fee-reports/fee-report.routes";
import {
  bucketOf,
  buildAging,
  createFeeReportService,
  dhakaDay,
  dhakaStart,
} from "../../../src/modules/fee-reports/fee-report.service";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const at = (value: string) => new Date(value);
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const mugda: ReportBranch = { id: "b1", name: "Mugda", code: "MUGDA", organizationName: "Org" };
const uttara: ReportBranch = { id: "b2", name: "Uttara", code: "UTTARA", organizationName: "Org" };

const dueBill = (
  id: string,
  studentId: string,
  month: string,
  balance: number,
  overrides: Partial<DueBillRow> = {},
): DueBillRow => ({
  id,
  studentId,
  kind: "MONTHLY",
  billingMonth: d(`${month}-01`),
  dueDate: d(`${month}-10`),
  issueDate: d(`${month}-01`),
  balance,
  ...overrides,
});

const student = (
  id: string,
  className: string,
  classOrder: number,
  roll: string,
  overrides: Partial<DueStudentRow> = {},
): DueStudentRow => ({
  id,
  name: `Student ${id}`,
  studentNumber: `N-${id}`,
  classId: `c-${className}`,
  className,
  classOrder,
  sectionId: "sec-a",
  sectionName: "A",
  rollNumber: roll,
  guardianName: `Guardian ${id}`,
  guardianPhone: "01700000000",
  ...overrides,
});

const payment = (
  id: string,
  paidAt: string,
  amount: number,
  overrides: Partial<CollectionPaymentRow> = {},
): CollectionPaymentRow => ({
  id,
  branchId: "b1",
  receiptNo: `MUGDA-27-${id}`,
  amount,
  method: "CASH",
  status: "COMPLETED",
  paidAt: at(paidAt),
  refundedAt: null,
  refundMethod: null,
  receivedByName: "Cashier",
  allocations: [{ amount, className: "Class 5" }],
  ...overrides,
});

const ledgerBill = (
  id: string,
  issued: string,
  subtotal: number,
  overrides: Partial<LedgerBillRow> = {},
): LedgerBillRow => ({
  id,
  invoiceNo: `INV-${id}`,
  title: "Monthly fee",
  kind: "MONTHLY",
  billingMonth: d(`${issued.slice(0, 7)}-01`),
  issueDate: at(issued),
  subtotal,
  discountTotal: 0,
  total: subtotal,
  balance: subtotal,
  status: "ISSUED",
  cancelledAt: null,
  cancelReason: null,
  fines: [],
  ...overrides,
});

const ledgerPayment = (
  id: string,
  paidAt: string,
  amount: number,
  overrides: Partial<LedgerPaymentRow> = {},
): LedgerPaymentRow => ({
  id,
  receiptNo: `R-${id}`,
  amount,
  method: "CASH",
  reference: null,
  status: "COMPLETED",
  paidAt: at(paidAt),
  reversedAt: null,
  reversalReason: null,
  refundedAt: null,
  refundMethod: null,
  refundReference: null,
  invoiceNos: ["INV-x"],
  ...overrides,
});

const monthBill = (
  branchId: string,
  className: string,
  amounts: Readonly<{ fee: number; discount?: number; fine?: number; paid?: number }>,
  overrides: Partial<MonthlyBillRow> = {},
): MonthlyBillRow => {
  const net = amounts.fee - (amounts.discount ?? 0) + (amounts.fine ?? 0);
  return {
    branchId,
    className,
    classOrder: className === "Class 5" ? 5 : 6,
    status: "ISSUED",
    subtotal: amounts.fee,
    discountTotal: amounts.discount ?? 0,
    fineTotal: amounts.fine ?? 0,
    total: net,
    paidTotal: amounts.paid ?? 0,
    balance: net - (amounts.paid ?? 0),
    items: [
      {
        headName: "Tuition",
        headOrder: 1,
        amount: amounts.fee,
        discountAmount: amounts.discount ?? 0,
      },
    ],
    ...overrides,
  };
};

type Data = {
  dueBills?: DueBillRow[];
  students?: DueStudentRow[];
  payments?: CollectionPaymentRow[];
  ledgerBills?: LedgerBillRow[];
  ledgerPayments?: LedgerPaymentRow[];
  monthBills?: MonthlyBillRow[];
};

const harness = (data: Data = {}) => {
  const calls: { collection?: [readonly string[] | null, Date, Date]; month?: [Date, Date] } = {};
  const repository: FeeReportRepository = {
    findBranch: async (id) => [mugda, uttara].find((branch) => branch.id === id) ?? null,
    findBranches: async () => [mugda, uttara],
    findDueBills: async () => data.dueBills ?? [],
    findDueStudents: async (_branch, ids) =>
      (data.students ?? []).filter((entry) => ids.includes(entry.id)),
    findCollection: async (ids, from, to) => {
      calls.collection = [ids, from, to];
      return (data.payments ?? []).filter((entry) => !ids || ids.includes(entry.branchId));
    },
    findLedgerStudent: async (id) =>
      id === "s1"
        ? {
            id,
            branchId: "b1",
            name: "Karim",
            studentNumber: "N-1",
            className: "Class 5",
            sectionName: "A",
            rollNumber: "1",
          }
        : null,
    findLedgerBills: async () => data.ledgerBills ?? [],
    findLedgerPayments: async () => data.ledgerPayments ?? [],
    findYears: async () => [
      {
        id: "y27",
        name: "2027",
        startDate: d("2027-01-01"),
        endDate: d("2027-12-31"),
        isCurrent: true,
      },
    ],
    findMonthBills: async (ids, start, next) => {
      calls.month = [start, next];
      return (data.monthBills ?? []).filter((entry) => !ids || ids.includes(entry.branchId));
    },
  };
  return { service: createFeeReportService({ repository, today: () => "2027-03-15" }), calls };
};

describe("Dhaka days", () => {
  it("turns moments into days in Dhaka and back", () => {
    assert.equal(dhakaDay(at("2027-03-14T18:30:00.000Z")), "2027-03-15");
    assert.equal(dhakaDay(at("2027-03-14T17:59:59.000Z")), "2027-03-14");
    assert.equal(dhakaStart("2027-03-15").toISOString(), "2027-03-14T18:00:00.000Z");
  });
});

describe("dues list", () => {
  const data: Data = {
    dueBills: [
      dueBill("1", "s1", "2027-02", 500),
      dueBill("2", "s1", "2027-03", 500, { dueDate: d("2027-03-20") }),
      dueBill("3", "s2", "2027-03", 700),
      dueBill("4", "s3", "2027-04", 300, { dueDate: d("2027-04-10") }),
      dueBill("5", "s4", "2027-01", 100.5, {
        kind: "ONE_TIME",
        billingMonth: null,
        dueDate: d("2027-01-20"),
      }),
    ],
    students: [
      student("s1", "Class 6", 6, "2"),
      student("s2", "Class 5", 5, "10"),
      student("s3", "Class 5", 5, "2"),
      student("s4", "Class 5", 5, "1", {
        classId: null,
        className: null,
        classOrder: null,
        guardianPhone: null,
      }),
    ],
  };

  it("lists each student once, in class order, with overdue money and class totals", async () => {
    const { service } = harness(data);
    const report = await service.dues("b1", {});
    assert.deepEqual(
      report.rows.map((row) => [
        row.studentId,
        row.className,
        row.bills,
        row.oldestMonth,
        row.due,
        row.overdue,
      ]),
      [
        ["s3", "Class 5", 1, "2027-04", 300, 0],
        ["s2", "Class 5", 1, "2027-03", 700, 700],
        ["s1", "Class 6", 2, "2027-02", 1000, 500],
        ["s4", null, 1, "2027-01", 100.5, 100.5],
      ],
    );
    assert.deepEqual(report.byClass, [
      { className: "Class 5", students: 2, due: 1000, overdue: 700 },
      { className: "Class 6", students: 1, due: 1000, overdue: 500 },
      { className: "No class", students: 1, due: 100.5, overdue: 100.5 },
    ]);
    assert.deepEqual(report.totals, { students: 4, bills: 5, due: 2100.5, overdue: 1300.5 });
    assert.equal(report.rows[0]?.guardianPhone, "01700000000");
  });

  it("filters by month, class, overdue and the smallest amount", async () => {
    const { service } = harness(data);
    const upToMarch = await service.dues("b1", { upToMonth: "2027-03" });
    assert.deepEqual(
      upToMarch.rows.map((row) => row.studentId),
      ["s2", "s1", "s4"],
    );
    const february = await service.dues("b1", { upToMonth: "2027-02" });
    assert.deepEqual(
      february.rows.map((row) => [row.studentId, row.due]),
      [
        ["s1", 500],
        ["s4", 100.5],
      ],
    );
    const classFive = await service.dues("b1", { classId: "c-Class 5" });
    assert.deepEqual(
      classFive.rows.map((row) => row.studentId),
      ["s3", "s2"],
    );
    const overdue = await service.dues("b1", { overdueOnly: true, minDue: 600 });
    assert.deepEqual(
      overdue.rows.map((row) => row.studentId),
      ["s2", "s1"],
    );
    await assert.rejects(service.dues("b9", {}), hasCode("FEE_REPORT_BRANCH_NOT_FOUND"));
  });
});

describe("collection report", () => {
  const data: Data = {
    payments: [
      // 01:00 on 15 March in Dhaka: still the 15th.
      payment("1", "2027-03-14T19:00:00.000Z", 1000),
      payment("2", "2027-03-15T05:00:00.000Z", 500, {
        method: "BKASH",
        receivedByName: "Head",
        allocations: [
          { amount: 300, className: "Class 5" },
          { amount: 200, className: "Class 6" },
        ],
      }),
      // Paid before the range, refunded inside it: only the refund counts.
      payment("3", "2027-03-01T05:00:00.000Z", 400, {
        status: "REFUNDED",
        refundedAt: at("2027-03-16T05:00:00.000Z"),
        refundMethod: "CASH",
        allocations: [{ amount: 400, className: "Class 6" }],
      }),
      // Paid and refunded inside the range: counted in and out.
      payment("4", "2027-03-16T05:00:00.000Z", 250, {
        status: "REFUNDED",
        refundedAt: at("2027-03-16T06:00:00.000Z"),
        refundMethod: "NAGAD",
      }),
      payment("5", "2027-03-16T05:00:00.000Z", 50, {
        branchId: "b2",
        receivedByName: "Uttara cashier",
      }),
    ],
  };

  it("counts money in by the day it came and refunds by the day they went back", async () => {
    const { service, calls } = harness(data);
    const report = await service.collection(
      { kind: "branch", branchId: "b1" },
      { from: "2027-03-15", to: "2027-03-16" },
    );
    assert.deepEqual(calls.collection, [
      ["b1"],
      at("2027-03-14T18:00:00.000Z"),
      at("2027-03-16T18:00:00.000Z"),
    ]);
    assert.deepEqual(report.totals, {
      received: { count: 3, amount: 1750 },
      refunded: { count: 2, amount: 650 },
      net: 1100,
      receivedByMethod: { CASH: 1250, BKASH: 500 },
      refundedByMethod: { CASH: 400, NAGAD: 250 },
    });
    assert.deepEqual(report.days, [
      {
        date: "2027-03-15",
        receivedByMethod: { CASH: 1000, BKASH: 500 },
        received: 1500,
        refunded: 0,
        net: 1500,
      },
      {
        date: "2027-03-16",
        receivedByMethod: { CASH: 250 },
        received: 250,
        refunded: 650,
        net: -400,
      },
    ]);
    assert.deepEqual(report.byClass, [
      { className: "Class 5", received: 1550, refunded: 250, net: 1300 },
      { className: "Class 6", received: 200, refunded: 400, net: -200 },
    ]);
    assert.deepEqual(report.byCollector, [
      { name: "Cashier", count: 2, received: 1250 },
      { name: "Head", count: 1, received: 500 },
    ]);
    assert.deepEqual(report.byBranch, [
      { branchId: "b1", branchName: "Mugda", received: 1750, refunded: 650, net: 1100 },
    ]);
  });

  it("covers every branch for all-branch users and checks the dates", async () => {
    const { service, calls } = harness(data);
    const all = await service.collection({ kind: "all" }, { from: "2027-03-15", to: "2027-03-16" });
    assert.equal(calls.collection?.[0], null);
    assert.equal(all.allBranches, true);
    assert.deepEqual(
      all.byBranch.map((row) => [row.branchName, row.received, row.net]),
      [
        ["Mugda", 1750, 1100],
        ["Uttara", 50, 50],
      ],
    );
    await assert.rejects(
      service.collection({ kind: "all" }, { from: "2027-03-16", to: "2027-03-15" }),
      hasCode("FEE_REPORT_INVALID"),
    );
    await assert.rejects(
      service.collection({ kind: "all" }, { from: "2026-01-01", to: "2027-01-02" }),
      hasCode("FEE_REPORT_INVALID"),
    );
    // 366 days is allowed.
    await service.collection({ kind: "all" }, { from: "2027-01-01", to: "2028-01-01" });
  });
});

describe("student ledger", () => {
  const data: Data = {
    ledgerBills: [
      ledgerBill("jan", "2027-01-01T04:00:00.000Z", 1000, {
        discountTotal: 200,
        total: 850,
        balance: 0,
        status: "PAID",
        fines: [
          {
            id: "f1",
            amount: 50,
            reason: "Late",
            addedAt: at("2027-01-15T04:00:00.000Z"),
            waivedAt: null,
            waiveReason: null,
          },
        ],
      }),
      ledgerBill("feb", "2027-02-01T04:00:00.000Z", 1000, {
        total: 1000,
        balance: 1000,
        fines: [
          {
            id: "f2",
            amount: 30,
            reason: "Late",
            addedAt: at("2027-02-15T04:00:00.000Z"),
            waivedAt: at("2027-02-16T04:00:00.000Z"),
            waiveReason: "First time",
          },
        ],
      }),
      ledgerBill("trip", "2027-02-05T04:00:00.000Z", 300, {
        kind: "ONE_TIME",
        billingMonth: null,
        title: "Study tour",
        status: "CANCELLED",
        cancelledAt: at("2027-02-06T04:00:00.000Z"),
        cancelReason: "Tour called off",
      }),
    ],
    ledgerPayments: [
      ledgerPayment("1", "2027-01-20T04:00:00.000Z", 850, { invoiceNos: ["INV-jan"] }),
      ledgerPayment("2", "2027-02-20T04:00:00.000Z", 1000, {
        status: "REVERSED",
        reversedAt: at("2027-02-21T04:00:00.000Z"),
        reversalReason: "Wrong student",
      }),
      ledgerPayment("3", "2027-02-22T04:00:00.000Z", 1000, {
        method: "BKASH",
        reference: "TX9",
        status: "REFUNDED",
        refundedAt: at("2027-02-25T04:00:00.000Z"),
        refundMethod: "BKASH",
        refundReference: "TX10",
        reversalReason: "Paid twice",
      }),
    ],
  };

  it("runs a balance that ends at what the live bills owe", async () => {
    const { service } = harness(data);
    const ledger = await service.ledger("b1", "s1", undefined);
    assert.deepEqual(
      ledger.entries.map((entry) => [
        entry.date,
        entry.kind,
        entry.reference,
        entry.debit,
        entry.credit,
        entry.balance,
      ]),
      [
        ["2027-01-01", "BILL", "INV-jan", 800, 0, 800],
        ["2027-01-15", "FINE", "INV-jan", 50, 0, 850],
        ["2027-01-20", "PAYMENT", "R-1", 0, 850, 0],
        ["2027-02-01", "BILL", "INV-feb", 1000, 0, 1000],
        ["2027-02-05", "BILL", "INV-trip", 300, 0, 1300],
        ["2027-02-06", "BILL_CANCELLED", "INV-trip", 0, 300, 1000],
        ["2027-02-15", "FINE", "INV-feb", 30, 0, 1030],
        ["2027-02-16", "FINE_WAIVED", "INV-feb", 0, 30, 1000],
        ["2027-02-20", "PAYMENT_REVERSED", "R-2", 0, 1000, null],
        ["2027-02-22", "PAYMENT", "R-3", 0, 1000, 0],
        ["2027-02-25", "REFUND", "R-3", 1000, 0, 1000],
      ],
    );
    // Closing = what the live bills owe (jan 0 + feb 1000).
    assert.equal(ledger.closing, 1000);
    assert.deepEqual(ledger.totals, { debit: 3180, credit: 2180 });
    assert.equal(ledger.opening, 0);
    assert.match(ledger.entries[0]?.description ?? "", /less discount 200/);
    assert.match(ledger.entries[8]?.description ?? "", /reversed on 2027-02-21: Wrong student/);
    assert.match(ledger.entries[10]?.description ?? "", /Refund by bKash TX10: Paid twice/);
  });

  it("starts a year with the balance brought forward", async () => {
    const { service } = harness({
      ...data,
      ledgerBills: [
        ledgerBill("dec", "2026-12-01T04:00:00.000Z", 600),
        ledgerBill("jan", "2027-01-01T04:00:00.000Z", 1000),
      ],
      ledgerPayments: [ledgerPayment("1", "2027-01-05T04:00:00.000Z", 400)],
    });
    const ledger = await service.ledger("b1", "s1", "y27");
    assert.equal(ledger.opening, 600);
    assert.deepEqual(
      ledger.entries.map((entry) => [entry.reference, entry.balance]),
      [
        ["INV-jan", 1600],
        ["R-1", 1200],
      ],
    );
    assert.deepEqual(ledger.period, {
      academicYearId: "y27",
      name: "2027",
      from: "2027-01-01",
      to: "2027-12-31",
    });
    assert.equal(ledger.closing, 1200);
    await assert.rejects(service.ledger("b1", "s1", "y99"), hasCode("FEE_REPORT_YEAR_NOT_FOUND"));
    await assert.rejects(
      service.ledger("b2", "s1", undefined),
      hasCode("FEE_REPORT_STUDENT_NOT_FOUND"),
    );
    await assert.rejects(
      service.ledger("b1", "s9", undefined),
      hasCode("FEE_REPORT_STUDENT_NOT_FOUND"),
    );
  });
});

describe("monthly summary", () => {
  const data: Data = {
    monthBills: [
      monthBill("b1", "Class 5", { fee: 1000, discount: 100, paid: 900 }),
      monthBill("b1", "Class 5", { fee: 1000, fine: 50, paid: 500 }),
      monthBill("b1", "Class 6", { fee: 1200 }),
      monthBill("b1", "Class 6", { fee: 1200 }, { status: "CANCELLED" }),
      monthBill("b2", " class 5 ", { fee: 1000, paid: 1000 }),
    ],
  };

  it("sums the month's bills by class, branch and fee head", async () => {
    const { service, calls } = harness(data);
    const summary = await service.monthly({ kind: "branch", branchId: "b1" }, "2027-12");
    assert.deepEqual(calls.month, [d("2027-12-01"), d("2028-01-01")]);
    assert.deepEqual(summary.totals, {
      bills: 3,
      cancelled: 1,
      fee: 3200,
      discount: 100,
      fine: 50,
      net: 3150,
      paid: 1400,
      due: 1750,
      rate: 44.4,
    });
    assert.deepEqual(
      summary.byClass.map((row) => [
        row.className,
        row.bills,
        row.cancelled,
        row.net,
        row.paid,
        row.rate,
      ]),
      [
        ["Class 5", 2, 0, 1950, 1400, 71.8],
        ["Class 6", 1, 1, 1200, 0, 0],
      ],
    );
    assert.deepEqual(summary.byHead, [{ head: "Tuition", amount: 3200, discount: 100, net: 3100 }]);
    assert.deepEqual(
      summary.byBranch.map((row) => row.branchName),
      ["Mugda"],
    );
  });

  it("joins classes by name across branches", async () => {
    const { service } = harness(data);
    const summary = await service.monthly({ kind: "all" }, "2027-12");
    assert.deepEqual(
      summary.byClass.map((row) => [row.className, row.bills, row.paid]),
      [
        ["Class 5", 3, 2400],
        ["Class 6", 1, 0],
      ],
    );
    assert.deepEqual(
      summary.byBranch.map((row) => [row.branchName, row.bills, row.paid, row.rate]),
      [
        ["Mugda", 3, 1400, 44.4],
        ["Uttara", 1, 1000, 100],
      ],
    );
    const empty = await harness().service.monthly({ kind: "branch", branchId: "b1" }, "2027-12");
    assert.equal(empty.totals.rate, null);
  });
});

describe("dues by age", () => {
  // Today is 2026-12-02 (Dhaka). Monthly bills fall due on the 10th.
  const bills = [
    dueBill("b-dec", "s1", "2026-12", 500), // due 12-10: not due yet
    dueBill("b-nov", "s1", "2026-11", 500), // 22 days overdue
    dueBill("b-sep", "s2", "2026-09", 300), // 83 days
    dueBill("b-jun", "s2", "2026-06", 200.5), // 175 days
    dueBill("b-oct", "s3", "2026-10", 100), // 53 days
    // A one-time bill without a due date counts from its issue day in Dhaka:
    // 2026-11-30 18:30 UTC is 2026-12-01 in Dhaka, 1 day ago.
    dueBill("b-one", "s3", "2026-12", 50, {
      kind: "ONE_TIME",
      billingMonth: null,
      dueDate: null,
      issueDate: at("2026-11-30T18:30:00.000Z"),
    }),
  ];
  const students = [
    student("s1", "Class 6", 6, "3"),
    student("s2", "Class 5", 5, "1"),
    student("s3", "Class 6", 6, "1", { sectionId: "sec-b", sectionName: "B" }),
  ];

  it("puts each bill in its age band and sorts the oldest first", async () => {
    const report = buildAging(mugda, bills, students, {}, "2026-12-02");
    assert.deepEqual(
      report.rows.map((row) => [row.studentId, row.oldestDays, row.total]),
      [
        ["s2", 175, 500.5],
        ["s3", 53, 150],
        ["s1", 22, 1000],
      ],
    );
    assert.deepEqual(report.rows[0]?.amounts, {
      notDue: 0,
      days1to30: 0,
      days31to60: 0,
      days61to90: 300,
      over90: 200.5,
    });
    assert.deepEqual(report.rows[1]?.amounts, {
      notDue: 0,
      days1to30: 50,
      days31to60: 100,
      days61to90: 0,
      over90: 0,
    });
    assert.deepEqual(report.rows[2]?.amounts.notDue, 500);
    assert.deepEqual(
      report.byClass.map((entry) => [entry.className, entry.students, entry.total]),
      [
        ["Class 5", 1, 500.5],
        ["Class 6", 2, 1150],
      ],
    );
    assert.deepEqual(report.totals, {
      students: 3,
      total: 1650.5,
      amounts: { notDue: 500, days1to30: 550, days31to60: 100, days61to90: 300, over90: 200.5 },
    });
  });

  it("filters and sorts by class when asked", () => {
    const byClass = buildAging(mugda, bills, students, { sort: "class" }, "2026-12-02");
    assert.deepEqual(
      byClass.rows.map((row) => row.studentId),
      ["s2", "s1", "s3"],
    );
    const onlyNotDue = buildAging(
      mugda,
      [dueBill("x", "s1", "2026-12", 10)],
      students,
      { overdueOnly: true },
      "2026-12-02",
    );
    assert.equal(onlyNotDue.rows.length, 0);
    const big = buildAging(mugda, bills, students, { minDue: 600 }, "2026-12-02");
    assert.deepEqual(
      big.rows.map((row) => row.studentId),
      ["s1"],
    );
    const sectionB = buildAging(mugda, bills, students, { sectionId: "sec-b" }, "2026-12-02");
    assert.deepEqual(
      sectionB.rows.map((row) => row.studentId),
      ["s3"],
    );
  });

  it("draws the band edges at 0, 30, 60 and 90 days", () => {
    assert.deepEqual([0, 1, 30, 31, 60, 61, 90, 91].map(bucketOf), [
      "notDue",
      "days1to30",
      "days1to30",
      "days31to60",
      "days31to60",
      "days61to90",
      "days61to90",
      "over90",
    ]);
  });
});

describe("fee report routes", () => {
  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const base = "/branches/:branchId";
    const expected: Record<string, string> = {
      [`GET ${base}/dues`]: "getDues",
      [`GET ${base}/dues-aging`]: "getAging",
      [`GET ${base}/collection`]: "getCollection",
      [`GET ${base}/students/:studentId/ledger`]: "getLedger",
      [`GET ${base}/monthly`]: "getMonthly",
      "GET /all/collection": "getAllCollection",
      "GET /all/monthly": "getAllMonthly",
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
