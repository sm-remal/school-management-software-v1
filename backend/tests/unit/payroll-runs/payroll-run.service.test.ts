import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/payroll-runs/payroll-run.controller";
import type {
  AttendanceCounts,
  ItemRow,
  PayrollEmployee,
  PayrollRunRepository,
  PendingInstalment,
  RunRow,
} from "../../../src/modules/payroll-runs/payroll-run.interface";
import router from "../../../src/modules/payroll-runs/payroll-run.routes";
import {
  calculateEmployee,
  createPayrollRunService,
} from "../../../src/modules/payroll-runs/payroll-run.service";
import type { AssignmentRow } from "../../../src/modules/salary-assignments/salary-assignment.interface";
import type {
  SalaryComponent,
  SalaryValueRow,
} from "../../../src/modules/salary-setup/salary-setup.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const component = (id: string, overrides: Partial<SalaryComponent> = {}): SalaryComponent => ({
  id,
  code: id.toUpperCase(),
  name: id,
  isAddition: true,
  isProvidentFund: false,
  calculation: "FIXED",
  displayOrder: 0,
  status: "ACTIVE",
  valueCount: 0,
  payrollCount: 0,
  ...overrides,
});

const components = [
  component("basic", { code: "BASIC", name: "Basic salary" }),
  component("house", { name: "House rent", calculation: "PERCENT_OF_BASIC", displayOrder: 1 }),
  component("pf", {
    name: "Provident fund",
    isAddition: false,
    isProvidentFund: true,
    calculation: "PERCENT_OF_BASIC",
  }),
];

const scaleValues: SalaryValueRow[] = [
  {
    id: "v1",
    structureId: "s1",
    componentId: "basic",
    value: 12000,
    effectiveFrom: d("2027-01-01"),
    createdByName: null,
    updatedAt: d("2027-01-01"),
  },
  {
    id: "v2",
    structureId: "s1",
    componentId: "house",
    value: 50,
    effectiveFrom: d("2027-01-01"),
    createdByName: null,
    updatedAt: d("2027-01-01"),
  },
  {
    id: "v3",
    structureId: "s1",
    componentId: "pf",
    value: 10,
    effectiveFrom: d("2027-01-01"),
    createdByName: null,
    updatedAt: d("2027-01-01"),
  },
];

const employee = (id: string, overrides: Partial<PayrollEmployee> = {}): PayrollEmployee => ({
  id,
  employeeNo: id.toUpperCase(),
  fullName: `Employee ${id}`,
  employeeType: "TEACHER",
  designationName: "Teacher",
  joiningDate: d("2026-01-01"),
  leavingDate: null,
  ...overrides,
});

const assignment = (
  id: string,
  employeeId: string,
  from: string,
  items: AssignmentRow["items"] = [],
): AssignmentRow => ({
  id,
  employeeId,
  structureId: "s1",
  effectiveFrom: d(from),
  note: null,
  createdByName: null,
  createdAt: d(from),
  items,
});

const counts = (overrides: Partial<AttendanceCounts> = {}): AttendanceCounts => ({
  workingDays: 26,
  absent: 0,
  late: 0,
  unpaidLeaveDays: 0,
  absentOnUnpaidLeave: 0,
  unmarked: 0,
  ...overrides,
});

const instalment = (employeeId: string, amount: number): PendingInstalment => ({
  id: `i-${employeeId}`,
  advanceNo: "ADV-2027-0001",
  employeeId,
  instalmentNo: 2,
  amount,
});

const calc = (
  emp: PayrollEmployee,
  assignments: readonly AssignmentRow[],
  attendance: AttendanceCounts | null,
  instalments: readonly PendingInstalment[] = [],
) =>
  calculateEmployee({
    employee: emp,
    month: "2027-03",
    assignments,
    components,
    scaleValues,
    payScaleName: () => "Teacher scale",
    attendance,
    instalments,
  });

const lineList = (item: NonNullable<ReturnType<typeof calc>>) =>
  item.lines.map((line) => [line.lineType, line.componentName, line.amount]);

describe("payroll calculation", () => {
  it("pays a full month and deducts absence, late days, unpaid leave and an advance", () => {
    const item = calc(
      employee("e1"),
      [assignment("a1", "e1", "2027-01-01")],
      counts({ absent: 2, late: 7, unpaidLeaveDays: 1 }),
      [instalment("e1", 3000)],
    );
    assert.ok(item);
    assert.deepEqual(lineList(item), [
      ["COMPONENT", "Basic salary", 12000],
      ["COMPONENT", "House rent", 6000],
      ["COMPONENT", "Provident fund", 1200],
      ["ABSENCE", "Absence (5 days)", 2000],
      ["ADVANCE", "Advance ADV-2027-0001 (instalment 2)", 3000],
    ]);
    assert.deepEqual(
      [item.basicSalary, item.grossSalary, item.totalDeduction, item.netSalary],
      [12000, 18000, 6200, 11800],
    );
    assert.deepEqual(item.snapshot.absence, {
      absentDays: 2,
      unpaidLeaveDays: 1,
      lateDays: 7,
      lateAsAbsence: 2,
      days: 5,
      basic: 12000,
      amount: 2000,
      deducted: 2000,
    });
    assert.deepEqual(item.snapshot.warnings, []);
  });

  it("does not count an absent mark on an unpaid leave day twice", () => {
    const item = calc(
      employee("e1"),
      [assignment("a1", "e1", "2027-01-01")],
      counts({ absent: 3, unpaidLeaveDays: 2, absentOnUnpaidLeave: 2 }),
    );
    assert.equal(item?.snapshot.absence.days, 3);
    assert.equal(item?.snapshot.absence.amount, 1200);
  });

  it("pays by days for joining mid-month and for a mid-month salary change", () => {
    const joined = calc(
      employee("e2", { joiningDate: d("2027-03-17") }),
      [assignment("a1", "e2", "2027-03-17")],
      counts(),
    );
    assert.ok(joined);
    assert.deepEqual(lineList(joined), [
      ["COMPONENT", "Basic salary", 5806],
      ["COMPONENT", "House rent", 2903],
      ["COMPONENT", "Provident fund", 581],
    ]);
    assert.deepEqual(joined.snapshot.employed, { from: "2027-03-17", to: "2027-03-31", days: 15 });

    const changed = calc(
      employee("e3"),
      [
        assignment("a1", "e3", "2027-01-01"),
        assignment("a2", "e3", "2027-03-16", [{ componentId: "basic", value: 15000 }]),
      ],
      counts({ absent: 1 }),
    );
    assert.ok(changed);
    assert.deepEqual(lineList(changed), [
      ["COMPONENT", "Basic salary", 13548],
      ["COMPONENT", "House rent", 6774],
      ["COMPONENT", "Provident fund", 1355],
      ["ABSENCE", "Absence (1 day)", 500],
    ]);
    assert.deepEqual(
      changed.snapshot.segments.map((segment) => [segment.from, segment.to, segment.days]),
      [
        ["2027-03-01", "2027-03-15", 15],
        ["2027-03-16", "2027-03-31", 16],
      ],
    );
  });

  it("keeps the net at 0 or more, leaves an advance pending, and warns", () => {
    const item = calc(
      employee("e1"),
      [assignment("a1", "e1", "2027-01-01")],
      counts({ absent: 45, unmarked: 2 }),
      [instalment("e1", 3000)],
    );
    assert.ok(item);
    assert.equal(item.netSalary, 0);
    assert.equal(item.snapshot.absence.amount, 18000);
    assert.equal(item.snapshot.absence.deducted, 16800);
    assert.deepEqual(item.snapshot.advances, [
      { advanceNo: "ADV-2027-0001", instalmentNo: 2, amount: 3000, deducted: false },
    ]);
    assert.equal(item.snapshot.warnings.length, 3);
    assert.ok(item.lines.every((line) => line.lineType !== "ADVANCE"));
  });

  it("warns without attendance, and leaves out someone with no salary", () => {
    const item = calc(employee("e1"), [assignment("a1", "e1", "2027-03-11")], null);
    assert.equal(item?.snapshot.daysWithoutSalary, 10);
    // 21 of 31 days: basic 8129 + house rent 4065.
    assert.equal(item?.grossSalary, 12194);
    assert.deepEqual(item?.snapshot.warnings.length, 2);
    assert.equal(calc(employee("e9"), [], counts()), null);
    assert.equal(
      calc(
        employee("e8", { leavingDate: d("2027-02-28") }),
        [assignment("a1", "e8", "2027-01-01")],
        counts(),
      ),
      null,
    );
  });
});

const harness = (today = "2027-04-05") => {
  const state = {
    runs: [] as RunRow[],
    items: new Map<string, ItemRow[]>(),
    saves: 0,
    instalmentStatus: "PENDING" as "PENDING" | "DEDUCTED",
    instalmentChanged: false,
    paid: false,
  };
  const events: PersistedAuditEvent[] = [];
  const employees = [employee("e1"), employee("e2"), employee("x9", { employeeNo: "X9" })];
  const assignments = [assignment("a1", "e1", "2027-01-01"), assignment("a2", "e2", "2027-01-01")];
  const repository: PayrollRunRepository = {
    findBranch: async (branchId) =>
      branchId === "b1" ? { name: "Mugda", organizationName: "School Management System" } : null,
    listEmployees: async () => employees,
    attendance: async () => new Map([["e1", counts({ absent: 1 })]]),
    listAssignments: async () => assignments,
    listComponents: async () => components,
    listScaleValues: async () => scaleValues,
    listPayScales: async () => [{ id: "s1", name: "Teacher scale" }],
    pendingInstalments: async () => [instalment("e2", 1000)],
    listRuns: async () => state.runs,
    findRun: async (_branchId, year, month) =>
      state.runs.find((run) => run.periodYear === year && run.periodMonth === month) ?? null,
    listItems: async (runId) => state.items.get(runId) ?? [],
    advancesLeft: async () => new Map([["e2", 2000]]),
    saveRun: async (data) => {
      state.saves += 1;
      const existing = state.runs.find(
        (run) => run.periodYear === data.periodYear && run.periodMonth === data.periodMonth,
      );
      if (existing && existing.status !== "CALCULATED" && existing.status !== "DRAFT") return null;
      const id = existing?.id ?? `run${state.runs.length + 1}`;
      state.runs = state.runs.filter((run) => run.id !== id);
      state.runs.push({
        id,
        branchId: data.branchId,
        periodYear: data.periodYear,
        periodMonth: data.periodMonth,
        status: "CALCULATED",
        totalGross: data.totalGross,
        totalDeduction: data.totalDeduction,
        totalNet: data.totalNet,
        employeeCount: data.items.length,
        warningCount: data.warningCount,
        calculatedAt: d(today),
        calculatedByName: "Admin",
        submittedAt: null,
        submittedByName: null,
        submitNote: null,
        returnedAt: existing?.returnedAt ?? null,
        returnedByName: existing?.returnedByName ?? null,
        returnReason: existing?.returnReason ?? null,
        approvedAt: null,
        approvedByName: null,
      });
      state.items.set(
        id,
        data.items.map((item, index) => ({ ...item, id: `${id}-item${index}`, payment: null })),
      );
      return id;
    },
    deleteRun: async (runId) => {
      const run = state.runs.find((entry) => entry.id === runId);
      if (run?.status !== "CALCULATED") return false;
      state.runs = state.runs.filter((entry) => entry.id !== runId);
      return true;
    },
    listSubmitted: async () =>
      state.runs
        .filter((run) => run.status === "SUBMITTED")
        .map((run) => ({ ...run, branchName: "Mugda" })),
    transition: async (runId, from, data) => {
      const run = state.runs.find((entry) => entry.id === runId);
      if (run?.status !== from) return false;
      state.runs = state.runs.map((entry) =>
        entry.id === runId
          ? {
              ...entry,
              status: data.status,
              ...(data.submittedAt !== undefined
                ? { submittedAt: data.submittedAt, submittedByName: "Branch admin" }
                : {}),
              ...(data.submitNote !== undefined ? { submitNote: data.submitNote } : {}),
              ...(data.returnedAt !== undefined
                ? {
                    returnedAt: data.returnedAt,
                    returnedByName: data.returnedAt ? "Head Office" : null,
                  }
                : {}),
              ...(data.returnReason !== undefined ? { returnReason: data.returnReason } : {}),
            }
          : entry,
      );
      return true;
    },
    approve: async (runId) => {
      const run = state.runs.find((entry) => entry.id === runId);
      if (run?.status !== "SUBMITTED") return null;
      if (state.instalmentChanged)
        throw Object.assign(new Error("changed"), { code: "PAYROLL_CHANGED" });
      state.runs = state.runs.map((entry) =>
        entry.id === runId
          ? { ...entry, status: "APPROVED", approvedAt: d(today), approvedByName: "Head Office" }
          : entry,
      );
      state.instalmentStatus = "DEDUCTED";
      return {
        deducted: [{ advanceNo: "ADV-2027-0001", instalmentNo: 2, amount: 1000 }],
        closedAdvances: ["ADV-2027-0001"],
      };
    },
    revokeApproval: async (runId, data) => {
      const run = state.runs.find((entry) => entry.id === runId);
      if (run?.status !== "APPROVED") return null;
      if (state.paid) throw Object.assign(new Error("paid"), { code: "PAYROLL_ALREADY_PAID" });
      state.runs = state.runs.map((entry) =>
        entry.id === runId
          ? {
              ...entry,
              status: "CALCULATED",
              approvedAt: null,
              approvedByName: null,
              returnReason: data.reason,
            }
          : entry,
      );
      state.instalmentStatus = "PENDING";
      return {
        deducted: [{ advanceNo: "ADV-2027-0001", instalmentNo: 2, amount: 1000 }],
        closedAdvances: ["ADV-2027-0001"],
      };
    },
  };
  const service = createPayrollRunService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => d(today),
  });
  return { service, state, events };
};

describe("payroll run service", () => {
  it("calculates an ended month, lists who has no salary, and recalculates", async () => {
    const { service, events, state } = harness();
    const before = await service.detail("b1", "2027-03");
    assert.equal(before.run, null);
    assert.equal(before.ended, true);
    assert.deepEqual(before.heading, ["School Management System", "Mugda", "Salary sheet — 2027-03"]);

    const result = await service.calculate("b1", "2027-03", context);
    assert.equal(result.run?.status, "CALCULATED");
    assert.equal(result.run?.employeeCount, 2);
    // e1: 18000 - 1200 - 400 = 16400; e2: 18000 - 1200 - 1000 = 15800.
    assert.deepEqual(
      result.items.map((item) => [item.employee.employeeNo, item.netSalary]),
      [
        ["E1", 16400],
        ["E2", 15800],
      ],
    );
    assert.deepEqual(
      [result.run?.totalGross, result.run?.totalDeduction, result.run?.totalNet],
      [36000, 3800, 32200],
    );
    // x9 has no salary; e2 has no attendance.
    assert.deepEqual(
      result.withoutSalary.map((row) => row.employeeNo),
      ["X9"],
    );
    assert.equal(result.run?.warningCount, 2);
    assert.equal(events.at(-1)?.action, "PAYROLL_CALCULATED");
    assert.equal(events.at(-1)?.branchId, "b1");

    await service.calculate("b1", "2027-03", context);
    assert.equal(state.runs.length, 1);
    assert.equal(events.at(-1)?.action, "PAYROLL_RECALCULATED");
    assert.deepEqual(events.at(-1)?.beforeData, {
      month: "2027-03",
      employees: 2,
      gross: 36000,
      deductions: 3800,
      net: 32200,
    });
    assert.deepEqual(
      (await service.list("b1")).map((run) => run.month),
      ["2027-03"],
    );
  });

  it("refuses a month not ended, a locked run, and an unknown branch", async () => {
    const { service, state } = harness("2027-03-31");
    await assert.rejects(
      service.calculate("b1", "2027-03", context),
      hasCode("PAYROLL_MONTH_NOT_ENDED"),
    );
    await assert.rejects(service.calculate("b2", "2027-02", context), hasCode("BRANCH_NOT_FOUND"));
    await service.calculate("b1", "2027-02", context);
    state.runs = state.runs.map((run) => ({ ...run, status: "APPROVED" }));
    await assert.rejects(
      service.calculate("b1", "2027-02", context),
      hasCode("PAYROLL_RUN_LOCKED"),
    );
    await assert.rejects(service.remove("b1", "2027-02", context), hasCode("PAYROLL_RUN_LOCKED"));
  });

  it("deletes an open run", async () => {
    const { service, state, events } = harness();
    await service.calculate("b1", "2027-03", context);
    await service.remove("b1", "2027-03", context);
    assert.equal(state.runs.length, 0);
    assert.equal(events.at(-1)?.action, "PAYROLL_DELETED");
    await assert.rejects(
      service.remove("b1", "2027-03", context),
      hasCode("PAYROLL_RUN_NOT_FOUND"),
    );
  });

  it("submits, withdraws, returns and approves, locking the run", async () => {
    const { service, state, events } = harness();
    await assert.rejects(
      service.submit("b1", "2027-03", null, context),
      hasCode("PAYROLL_RUN_NOT_FOUND"),
    );
    await service.calculate("b1", "2027-03", context);

    const submitted = await service.submit("b1", "2027-03", "  March salaries ", context);
    assert.equal(submitted.run?.status, "SUBMITTED");
    assert.equal(submitted.run?.submitNote, "March salaries");
    assert.equal(events.at(-1)?.action, "PAYROLL_SUBMITTED");
    assert.deepEqual(
      (await service.listSubmitted()).map((run) => [run.branchName, run.month]),
      [["Mugda", "2027-03"]],
    );
    // A submitted payroll cannot be recalculated, deleted or submitted again.
    await assert.rejects(
      service.calculate("b1", "2027-03", context),
      hasCode("PAYROLL_RUN_LOCKED"),
    );
    await assert.rejects(service.remove("b1", "2027-03", context), hasCode("PAYROLL_RUN_LOCKED"));
    await assert.rejects(
      service.submit("b1", "2027-03", null, context),
      hasCode("PAYROLL_WRONG_STATE"),
    );

    assert.equal(
      (await service.withdraw("b1", "2027-03", "Found a mistake", context)).run?.status,
      "CALCULATED",
    );
    assert.equal(events.at(-1)?.action, "PAYROLL_SUBMISSION_WITHDRAWN");
    await service.submit("b1", "2027-03", null, context);

    const returned = await service.returnRun("b1", "2027-03", "Check the late days", context);
    assert.equal(returned.run?.status, "CALCULATED");
    assert.equal(returned.run?.returnReason, "Check the late days");
    assert.equal(events.at(-1)?.action, "PAYROLL_RETURNED");
    await assert.rejects(service.approve("b1", "2027-03", context), hasCode("PAYROLL_WRONG_STATE"));

    // Recalculate and submit again: the return reason is cleared on submit.
    await service.calculate("b1", "2027-03", context);
    assert.equal((await service.submit("b1", "2027-03", null, context)).run?.returnReason, null);
    const approved = await service.approve("b1", "2027-03", context);
    assert.equal(approved.run?.status, "APPROVED");
    assert.equal(approved.run?.approvedByName, "Head Office");
    assert.equal(state.instalmentStatus, "DEDUCTED");
    assert.deepEqual(events.at(-1)?.afterData, {
      month: "2027-03",
      employees: 2,
      gross: 36000,
      deductions: 3800,
      net: 32200,
      status: "APPROVED",
      deducted: [{ advanceNo: "ADV-2027-0001", instalmentNo: 2, amount: 1000 }],
      closedAdvances: ["ADV-2027-0001"],
    });
    await assert.rejects(
      service.calculate("b1", "2027-03", context),
      hasCode("PAYROLL_RUN_LOCKED"),
    );
    await assert.rejects(
      service.returnRun("b1", "2027-03", "Too late", context),
      hasCode("PAYROLL_WRONG_STATE"),
    );
  });

  it("refuses an approval when an advance changed, and revokes an approval before payment", async () => {
    const { service, state, events } = harness();
    await service.calculate("b1", "2027-03", context);
    await service.submit("b1", "2027-03", null, context);
    state.instalmentChanged = true;
    await assert.rejects(service.approve("b1", "2027-03", context), hasCode("PAYROLL_CHANGED"));
    assert.equal(state.runs[0]?.status, "SUBMITTED");
    state.instalmentChanged = false;
    await service.approve("b1", "2027-03", context);

    state.paid = true;
    await assert.rejects(
      service.revoke("b1", "2027-03", "Wrong month", context),
      hasCode("PAYROLL_ALREADY_PAID"),
    );
    state.paid = false;
    const revoked = await service.revoke("b1", "2027-03", "Wrong month", context);
    assert.equal(revoked.run?.status, "CALCULATED");
    assert.equal(revoked.run?.approvedAt, null);
    assert.equal(state.instalmentStatus, "PENDING");
    assert.equal(events.at(-1)?.action, "PAYROLL_APPROVAL_REVOKED");
    assert.deepEqual(
      (events.at(-1)?.afterData as { reopenedAdvances?: string[] } | undefined)?.reopenedAdvances,
      ["ADV-2027-0001"],
    );
    await assert.rejects(
      service.revoke("b1", "2027-03", "Again", context),
      hasCode("PAYROLL_WRONG_STATE"),
    );
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "GET /branches/:branchId": "listPayrollRuns",
      "GET /branches/:branchId/months/:month": "getPayrollRun",
      "POST /branches/:branchId/months/:month/calculate": "calculatePayrollRun",
      "DELETE /branches/:branchId/months/:month": "deletePayrollRun",
      "GET /submitted": "listSubmittedPayrollRuns",
      "POST /branches/:branchId/months/:month/submit": "submitPayrollRun",
      "POST /branches/:branchId/months/:month/withdraw": "withdrawPayrollRun",
      "POST /branches/:branchId/months/:month/approve": "approvePayrollRun",
      "POST /branches/:branchId/months/:month/return": "returnPayrollRun",
      "POST /branches/:branchId/months/:month/revoke": "revokePayrollRun",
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
