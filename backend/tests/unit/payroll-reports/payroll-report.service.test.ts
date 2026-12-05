import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/payroll-reports/payroll-report.controller";
import type {
  PaymentRecord,
  PayrollReportRepository,
  ReportItem,
  ReportRun,
} from "../../../src/modules/payroll-reports/payroll-report.interface";
import router from "../../../src/modules/payroll-reports/payroll-report.routes";
import { createPayrollReportService } from "../../../src/modules/payroll-reports/payroll-report.service";
import type { AdvanceRow } from "../../../src/modules/salary-advances/salary-advance.interface";

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const item = (id: string, net: number, extra: Partial<ReportItem> = {}): ReportItem => ({
  employeeId: id,
  employeeNo: id.toUpperCase(),
  fullName: `Employee ${id}`,
  designationName: "Teacher",
  employedDays: 31,
  absenceDays: 0,
  basicSalary: 12000,
  grossSalary: 18000,
  totalDeduction: 18000 - net,
  netSalary: net,
  lines: [
    {
      lineType: "COMPONENT",
      componentId: "basic",
      componentName: "Basic salary",
      amount: 12000,
      isAddition: true,
    },
    {
      lineType: "COMPONENT",
      componentId: "house",
      componentName: "House rent",
      amount: 6000,
      isAddition: true,
    },
    {
      lineType: "COMPONENT",
      componentId: "pf",
      componentName: "Provident fund",
      amount: 1200,
      isAddition: false,
    },
  ],
  payment: null,
  ...extra,
});

// March: e1 paid by bank (with an absence and an advance), e2 unpaid.
const march: ReportRun = {
  periodYear: 2027,
  periodMonth: 3,
  status: "FINALIZED",
  items: [
    item("e1", 15400, {
      lines: [
        {
          lineType: "COMPONENT",
          componentId: "basic",
          componentName: "Basic salary",
          amount: 12000,
          isAddition: true,
        },
        {
          lineType: "COMPONENT",
          componentId: "house",
          componentName: "House rent",
          amount: 6000,
          isAddition: true,
        },
        {
          lineType: "COMPONENT",
          componentId: "pf",
          componentName: "Provident fund",
          amount: 1200,
          isAddition: false,
        },
        {
          lineType: "ABSENCE",
          componentId: null,
          componentName: "Absence (1 day)",
          amount: 400,
          isAddition: false,
        },
        {
          lineType: "ADVANCE",
          componentId: null,
          componentName: "Advance ADV-2027-0001",
          amount: 1000,
          isAddition: false,
        },
      ],
      payment: { method: "BANK", paidOn: "2027-04-05", reference: "TX-1" },
    }),
    item("e2", 16800),
  ],
};
const april: ReportRun = {
  periodYear: 2027,
  periodMonth: 4,
  status: "PAID",
  items: [
    item("e1", 16800, { payment: { method: "CASH", paidOn: "2027-05-04", reference: null } }),
  ],
};

const payment = (overrides: Partial<PaymentRecord>): PaymentRecord => ({
  paidOn: "2027-04-05",
  month: "2027-03",
  employeeNo: "E1",
  fullName: "Employee e1",
  method: "BANK",
  reference: "TX-1",
  amount: 15400,
  status: "COMPLETED",
  paidByName: "Accounts",
  reversedOn: null,
  reverseReason: null,
  ...overrides,
});

const advance = (overrides: Partial<AdvanceRow>): AdvanceRow => ({
  id: "a1",
  branchId: "b1",
  employeeId: "e1",
  employeeNo: "E1",
  employeeName: "Employee e1",
  advanceNo: "ADV-2027-0001",
  amount: 3000,
  givenOn: new Date("2027-02-10T00:00:00.000Z"),
  method: "CASH",
  reference: null,
  reason: "Need",
  status: "ACTIVE",
  repaidOn: null,
  repaidAmount: null,
  repaidMethod: null,
  repaidReference: null,
  repaidByName: null,
  cancelReason: null,
  cancelledByName: null,
  cancelledAt: null,
  createdByName: null,
  createdAt: new Date("2027-02-10T00:00:00.000Z"),
  instalments: [
    {
      id: "i1",
      instalmentNo: 1,
      month: new Date("2027-03-01T00:00:00.000Z"),
      amount: 1000,
      status: "DEDUCTED",
    },
    {
      id: "i2",
      instalmentNo: 2,
      month: new Date("2027-04-01T00:00:00.000Z"),
      amount: 1000,
      status: "PENDING",
    },
    {
      id: "i3",
      instalmentNo: 3,
      month: new Date("2027-05-01T00:00:00.000Z"),
      amount: 1000,
      status: "PENDING",
    },
  ],
  ...overrides,
});

const service = createPayrollReportService({
  today: () => "2027-04-20",
  repository: {
    findBranch: async (branchId) =>
      branchId === "b1" ? { id: "b1", name: "Mugda", organizationName: "School Management System" } : null,
    listBranches: async () => [
      { id: "b1", name: "Mugda", organizationName: "School Management System" },
      { id: "b2", name: "Banasree", organizationName: "School Management System" },
      { id: "b3", name: "Uttara", organizationName: "School Management System" },
    ],
    approvedRuns: async (_branchId, from, to) =>
      [march, april].filter((run) => {
        const key = `${run.periodYear}-${String(run.periodMonth).padStart(2, "0")}`;
        return key >= from && key <= to;
      }),
    monthRuns: async () => [
      {
        branchId: "b1",
        status: "FINALIZED",
        employeeCount: 2,
        totalGross: 36000,
        totalDeduction: 3800,
        totalNet: 32200,
        paidTotal: 15400,
      },
      {
        branchId: "b2",
        status: "SUBMITTED",
        employeeCount: 5,
        totalGross: 90000,
        totalDeduction: 9000,
        totalNet: 81000,
        paidTotal: 0,
      },
    ],
    payments: async () => [
      payment({}),
      payment({
        paidOn: "2027-04-03",
        employeeNo: "E2",
        fullName: "Employee e2",
        method: "CASH",
        reference: null,
        amount: 16800,
        status: "REVERSED",
        reversedOn: "2027-04-04",
        reverseReason: "Wrong person",
      }),
      payment({
        paidOn: "2027-04-06",
        employeeNo: "E3",
        fullName: "Employee e3",
        method: "CASH",
        reference: null,
        amount: 9000,
      }),
    ],
    findEmployee: async (employeeId) =>
      employeeId === "e1"
        ? {
            id: "e1",
            branchId: "b1",
            employeeNo: "E1",
            fullName: "Employee e1",
            designationName: "Teacher",
          }
        : employeeId === "x1"
          ? { id: "x1", branchId: "b2", employeeNo: "X1", fullName: "Other", designationName: null }
          : null,
    componentName: async (componentId) => (componentId === "pf" ? "Provident fund" : null),
    listAdvances: async () => [
      advance({}),
      advance({
        id: "a2",
        advanceNo: "ADV-2026-0004",
        givenOn: new Date("2026-11-01T00:00:00.000Z"),
        status: "CLOSED",
        instalments: [],
      }),
    ],
  } satisfies PayrollReportRepository,
});

describe("payroll reports", () => {
  it("summarises a month by component and by how it was paid", async () => {
    const report = await service.monthly("b1", "2027-03");
    assert.deepEqual(report.heading, ["School Management System", "Mugda", "Payroll summary — 2027-03"]);
    assert.deepEqual(report.tables[0]?.rows, [
      ["Earning", "Basic salary", 2, 24000],
      ["Earning", "House rent", 2, 12000],
      ["Deduction", "Provident fund", 2, 2400],
      ["Absence", "Absence deduction", 1, 400],
      ["Advance", "Advance instalments", 1, 1000],
      ["", "Gross", 2, 36000],
      ["", "Total deductions", "", 3800],
      ["", "Net salary", 2, 32200],
    ]);
    assert.deepEqual(report.tables[1]?.rows, [
      ["Bank deposit", 1, 15400],
      ["Not paid yet", 1, 16800],
    ]);
    const none = await service.monthly("b1", "2027-06");
    assert.equal(none.tables.length, 0);
    assert.match(none.summary, /no approved payroll/);
    await assert.rejects(service.monthly("b9", "2027-03"), hasCode("BRANCH_NOT_FOUND"));
  });

  it("builds the year register and a component register", async () => {
    const register = await service.yearly("b1", 2027);
    const rows = register.tables[0]?.rows ?? [];
    assert.deepEqual(rows[0], [
      "E1",
      "Employee e1",
      "Teacher",
      null,
      null,
      15400,
      16800,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      32200,
    ]);
    assert.deepEqual(rows[1]?.slice(0, 3), ["E2", "Employee e2", "Teacher"]);
    assert.deepEqual(rows.at(-1)?.slice(-1), [49000]);

    const pf = await service.component("b1", 2027, "pf");
    assert.deepEqual(pf.tables[0]?.rows.at(-1)?.slice(-1), [3600]);
    const absence = await service.component("b1", 2027, "ABSENCE");
    assert.deepEqual(
      absence.tables[0]?.rows.map((row) => row[0]),
      ["E1", ""],
    );
    await assert.rejects(
      service.component("b1", 2027, "nope"),
      hasCode("SALARY_COMPONENT_NOT_FOUND"),
    );
  });

  it("gives an employee's year statement, only within the branch", async () => {
    const statement = await service.employee("b1", "e1", 2027);
    assert.deepEqual(statement.tables[0]?.rows, [
      ["2027-03", 31, 18000, 1200, 400, 1000, 15400, "2027-04-05", "Bank deposit", "TX-1"],
      ["2027-04", 31, 18000, 1200, 0, 0, 16800, "2027-05-04", "Cash", ""],
      ["Total", "", 36000, 2400, 400, 1000, 32200, "", "", ""],
    ]);
    await assert.rejects(service.employee("b1", "x1", 2027), hasCode("SALARY_EMPLOYEE_NOT_FOUND"));
  });

  it("lists payments in a range with totals by method and reversed records apart", async () => {
    const report = await service.payments("b1", "2027-04-01", "2027-04-30");
    assert.deepEqual(
      report.tables[0]?.rows.map((row) => [row[0], row[2], row[6]]),
      [
        ["2027-04-05", "E1", 15400],
        ["2027-04-06", "E3", 9000],
        ["", "", 24400],
      ],
    );
    assert.deepEqual(report.tables[1]?.rows, [
      ["Bank deposit", 1, 15400],
      ["Cash", 1, 9000],
    ]);
    assert.deepEqual(report.tables[2]?.rows, [
      ["2027-04-03", "2027-03", "E2", "Employee e2", 16800, "2027-04-04", "Wrong person"],
    ]);
    await assert.rejects(
      service.payments("b1", "2027-04-30", "2027-04-01"),
      hasCode("PAYROLL_REPORT_RANGE_INVALID"),
    );
    await assert.rejects(
      service.payments("b1", "2026-01-01", "2027-04-01"),
      hasCode("PAYROLL_REPORT_RANGE_INVALID"),
    );
  });

  it("shows running advances today and those given in a year", async () => {
    const report = await service.advances("b1", undefined);
    assert.deepEqual(report.tables[0]?.rows, [
      ["ADV-2027-0001", "2027-02-10", "E1", "Employee e1", 3000, 1000, 2000, "2027-04: 1000"],
      ["", "", "", "Total", 3000, 1000, 2000, ""],
    ]);
    assert.equal(report.tables[1]?.rows.length, 1);
    assert.equal((await service.advances("b1", 2026)).tables[1]?.rows[0]?.[0], "ADV-2026-0004");
  });

  it("summarises every branch, counting approved payrolls only", async () => {
    const report = await service.all("2027-03");
    assert.deepEqual(report.tables[0]?.rows, [
      ["Mugda", "Being paid", 2, 36000, 3800, 32200, 15400, 16800],
      ["Banasree", "Submitted", 5, null, null, null, null, null],
      ["Uttara", "Not made", null, null, null, null, null, null],
      ["Total (approved)", "", 2, 36000, 3800, 32200, 15400, 16800],
    ]);
    assert.match(report.summary, /1 of 3 branch\(es\) approved; 1 not made yet/);
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "GET /branches/:branchId/monthly": "getMonthlyPayrollReport",
      "GET /branches/:branchId/yearly": "getYearlyPayrollReport",
      "GET /branches/:branchId/component": "getComponentPayrollReport",
      "GET /branches/:branchId/employees/:employeeId": "getEmployeePayrollReport",
      "GET /branches/:branchId/payments": "getPaymentPayrollReport",
      "GET /branches/:branchId/advances": "getAdvancePayrollReport",
      "GET /all/monthly": "getAllBranchesPayrollReport",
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
