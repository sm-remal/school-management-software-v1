import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/salary-assignments/salary-assignment.controller";
import type {
  AssignmentRow,
  SalaryAssignmentRepository,
  SalaryEmployee,
} from "../../../src/modules/salary-assignments/salary-assignment.interface";
import router from "../../../src/modules/salary-assignments/salary-assignment.routes";
import {
  assignmentOn,
  createSalaryAssignmentService,
  employeeSalaryOn,
} from "../../../src/modules/salary-assignments/salary-assignment.service";
import type {
  PayScale,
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
  name: `Component ${id}`,
  isAddition: true,
  isProvidentFund: false,
  calculation: "FIXED",
  displayOrder: 0,
  status: "ACTIVE",
  valueCount: 0,
  payrollCount: 0,
  ...overrides,
});

const basic = component("basic", { code: "BASIC", name: "Basic salary" });
const house = component("house", { name: "House rent", calculation: "PERCENT_OF_BASIC" });
const special = component("special", { name: "Special allowance", displayOrder: 3 });
const pf = component("pf", {
  name: "Provident fund",
  isAddition: false,
  isProvidentFund: true,
  calculation: "PERCENT_OF_BASIC",
});
const old = component("old", { name: "Old", status: "INACTIVE" });

const scaleValue = (
  id: string,
  structureId: string,
  componentId: string,
  value: number,
  from: string,
): SalaryValueRow => ({
  id,
  structureId,
  componentId,
  value,
  effectiveFrom: d(from),
  createdByName: null,
  updatedAt: d(from),
});

const scaleValues = [
  scaleValue("v1", "teacher", "basic", 12000, "2027-01-01"),
  scaleValue("v2", "teacher", "house", 50, "2027-01-01"),
  scaleValue("v3", "teacher", "pf", 10, "2027-01-01"),
  scaleValue("v4", "teacher", "basic", 13000, "2028-01-01"),
  scaleValue("v5", "office", "basic", 8000, "2027-01-01"),
];

const payScale = (
  id: string,
  name: string,
  status: "ACTIVE" | "INACTIVE" = "ACTIVE",
): PayScale => ({
  id,
  name,
  description: null,
  status,
  valueCount: 0,
  assignmentCount: 0,
});

const employee = (id: string, overrides: Partial<SalaryEmployee> = {}): SalaryEmployee => ({
  id,
  branchId: "b1",
  employeeNo: id.toUpperCase(),
  fullName: `Employee ${id}`,
  employeeType: "TEACHER",
  designationName: "Assistant teacher",
  departmentName: null,
  status: "ACTIVE",
  joiningDate: d("2026-06-01"),
  ...overrides,
});

const assignment = (
  id: string,
  employeeId: string,
  structureId: string,
  from: string,
  items: AssignmentRow["items"] = [],
): AssignmentRow => ({
  id,
  employeeId,
  structureId,
  effectiveFrom: d(from),
  note: null,
  createdByName: "Admin",
  createdAt: d(from),
  items,
});

describe("employee salary helpers", () => {
  it("finds the assignment in effect and puts own values over the pay scale", () => {
    const rows = [
      assignment("a1", "e1", "teacher", "2027-01-01"),
      assignment("a2", "e1", "teacher", "2027-07-01", [{ componentId: "basic", value: 15000 }]),
      assignment("a3", "e2", "office", "2027-01-01"),
    ];
    assert.equal(assignmentOn(rows, "e1", d("2026-12-31")), null);
    assert.equal(assignmentOn(rows, "e1", d("2027-06-30"))?.id, "a1");
    assert.equal(assignmentOn(rows, "e1", d("2027-07-01"))?.id, "a2");

    const components = [basic, house, special, pf, old];
    // Own basic 15000: house 50% and PF 10% follow it.
    const own = employeeSalaryOn(
      rows[1] as AssignmentRow,
      components,
      scaleValues,
      d("2027-08-01"),
    );
    assert.deepEqual(own.totals, { basic: 15000, additions: 22500, deductions: 1500, net: 21000 });
    assert.deepEqual(
      own.lines.map((line) => [
        line.component.id,
        line.cell?.value ?? null,
        line.ownValue,
        line.amount,
      ]),
      [
        ["basic", 12000, 15000, 15000],
        ["house", 50, null, 7500],
        ["special", null, null, 0],
        ["pf", 10, null, 1500],
      ],
    );
    // A raise in the pay scale reaches employees without an own basic only.
    assert.equal(
      employeeSalaryOn(rows[0] as AssignmentRow, components, scaleValues, d("2028-02-01")).totals
        .basic,
      13000,
    );
    assert.equal(
      employeeSalaryOn(rows[1] as AssignmentRow, components, scaleValues, d("2028-02-01")).totals
        .basic,
      15000,
    );
    // An own value for a component the scale does not have.
    const extra = employeeSalaryOn(
      { structureId: "office", items: [{ componentId: "special", value: 500 }] },
      components,
      scaleValues,
      d("2027-03-01"),
    );
    assert.deepEqual(extra.totals, { basic: 8000, additions: 8500, deductions: 0, net: 8500 });
  });
});

const harness = (locked: readonly string[] = []) => {
  const state = {
    employees: [
      employee("e1"),
      employee("e2", { employeeType: "STAFF", designationName: "Office assistant" }),
      employee("e3", { status: "INACTIVE" }),
      employee("e4", { joiningDate: d("2027-05-01") }),
      employee("x1", { branchId: "b2" }),
    ],
    assignments: [assignment("a1", "e1", "teacher", "2027-01-01")] as AssignmentRow[],
    payScales: [
      payScale("teacher", "Assistant teacher"),
      payScale("office", "Office assistant"),
      payScale("closed", "Closed scale", "INACTIVE"),
    ],
    saves: 0,
  };
  const events: PersistedAuditEvent[] = [];
  let next = 0;
  const repository: SalaryAssignmentRepository = {
    listEmployees: async (branchId) => state.employees.filter((row) => row.branchId === branchId),
    findEmployee: async (employeeId) =>
      state.employees.find((row) => row.id === employeeId) ?? null,
    listAssignments: async (filter) =>
      state.assignments.filter((row) => {
        const owner = state.employees.find((entry) => entry.id === row.employeeId);
        return (
          owner?.branchId === filter.branchId &&
          (!filter.employeeId || row.employeeId === filter.employeeId)
        );
      }),
    findAssignment: async (assignmentId) => {
      const row = state.assignments.find((entry) => entry.id === assignmentId);
      if (!row) return null;
      const owner = state.employees.find((entry) => entry.id === row.employeeId);
      return { ...row, branchId: owner?.branchId ?? "" };
    },
    listComponents: async () => [basic, house, special, pf, old],
    listPayScales: async () => state.payScales,
    listScaleValues: async () => scaleValues,
    saveAssignment: async (row) => {
      state.saves += 1;
      const existing = state.assignments.find(
        (entry) =>
          entry.employeeId === row.employeeId &&
          entry.effectiveFrom.getTime() === row.effectiveFrom.getTime(),
      );
      const id = existing?.id ?? `n${++next}`;
      state.assignments = state.assignments.filter((entry) => entry.id !== id);
      state.assignments.push({ ...row, id, createdByName: "Admin", createdAt: row.effectiveFrom });
      return id;
    },
    createAssignments: async (rows) => {
      state.saves += 1;
      for (const row of rows) {
        state.assignments.push({
          ...row,
          id: `n${++next}`,
          createdByName: "Admin",
          createdAt: row.effectiveFrom,
        });
      }
    },
    deleteAssignment: async (assignmentId) => {
      state.assignments = state.assignments.filter((entry) => entry.id !== assignmentId);
    },
  };
  const service = createSalaryAssignmentService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => d("2027-03-15"),
    payrollLocks: async () => locked,
  });
  return { service, state, events };
};

describe("salary assignment service", () => {
  it("lists the branch's employees with the salary in effect", async () => {
    const { service, state } = harness();
    state.assignments.push(assignment("a9", "e1", "teacher", "2028-01-01"));
    const result = await service.overview("b1", undefined);
    assert.equal(result.date, "2027-03-15");
    // e3 is inactive with no salary, and x1 is another branch.
    assert.deepEqual(
      result.rows.map((row) => [
        row.employee.id,
        row.current?.payScaleName ?? null,
        row.current?.totals.net ?? null,
        row.nextFrom,
      ]),
      [
        ["e1", "Assistant teacher", 16800, "2028-01-01"],
        ["e2", null, null, null],
        ["e4", null, null, null],
      ],
    );
    assert.deepEqual(result.summary, {
      employees: 3,
      withSalary: 1,
      withoutSalary: 2,
      totalNet: 16800,
    });
  });

  it("gives an employee a pay scale with own values, and replaces the same date", async () => {
    const { service, events, state } = harness();
    const preview = await service.preview("b1", "e2", {
      structureId: "office",
      effectiveFrom: "2027-04-01",
      note: null,
      values: [{ componentId: "special", value: 750.5 }],
    });
    assert.deepEqual(preview.totals, {
      basic: 8000,
      additions: 8750.5,
      deductions: 0,
      net: 8750.5,
    });
    assert.equal(state.saves, 0);

    const saved = await service.assign(
      "b1",
      "e2",
      {
        structureId: "office",
        effectiveFrom: "2027-04-01",
        note: " Joined late ",
        values: [{ componentId: "special", value: 750.5 }],
      },
      context,
    );
    assert.equal(saved.current?.payScaleName, "Office assistant");
    assert.equal(saved.current?.ownValueCount, 1);
    assert.equal(saved.history[0]?.note, "Joined late");
    assert.deepEqual(saved.history[0]?.ownValues, [
      { componentId: "special", componentName: "Special allowance", text: "750.5 taka" },
    ]);
    const first = events.at(-1);
    assert.equal(first?.action, "SALARY_ASSIGNED");
    assert.equal(first?.module, "payroll");
    assert.equal(first?.branchId, "b1");
    assert.equal(first?.beforeData, undefined);

    // Same date again: replaced, and the audit keeps what it was.
    await service.assign(
      "b1",
      "e2",
      { structureId: "teacher", effectiveFrom: "2027-04-01", note: null, values: [] },
      context,
    );
    assert.equal(state.assignments.filter((row) => row.employeeId === "e2").length, 1);
    assert.deepEqual(events.at(-1)?.beforeData, {
      payScale: "Office assistant",
      note: "Joined late",
      ownValues: [{ component: "SPECIAL", value: 750.5 }],
    });
  });

  it("refuses what cannot be assigned", async () => {
    const { service, state } = harness();
    const input = { structureId: "teacher", effectiveFrom: "2027-06-01", note: null, values: [] };
    await assert.rejects(
      service.assign("b1", "x1", input, context),
      hasCode("SALARY_EMPLOYEE_NOT_FOUND"),
    );
    await assert.rejects(
      service.assign("b1", "e3", input, context),
      hasCode("SALARY_EMPLOYEE_INACTIVE"),
    );
    await assert.rejects(
      service.assign("b1", "e4", { ...input, effectiveFrom: "2027-04-30" }, context),
      hasCode("SALARY_BEFORE_JOINING"),
    );
    await assert.rejects(
      service.assign("b1", "e1", { ...input, structureId: "closed" }, context),
      hasCode("SALARY_PAY_SCALE_INACTIVE"),
    );
    await assert.rejects(
      service.assign("b1", "e1", { ...input, structureId: "nope" }, context),
      hasCode("SALARY_PAY_SCALE_NOT_FOUND"),
    );
    await assert.rejects(
      service.assign(
        "b1",
        "e1",
        {
          ...input,
          values: [
            { componentId: "old", value: 1 },
            { componentId: "house", value: 101 },
            { componentId: "special", value: 1 },
            { componentId: "special", value: 2 },
            { componentId: "missing", value: 1 },
          ],
        },
        context,
      ),
      (error: unknown) =>
        hasCode("SALARY_VALUES_INVALID")(error) &&
        (error as { details?: unknown[] }).details?.length === 4,
    );
    assert.equal(state.saves, 0);
  });

  it("gives one pay scale to many employees, or to none if one cannot take it", async () => {
    const { service, events, state } = harness();
    await assert.rejects(
      service.assignMany(
        "b1",
        {
          employeeIds: ["e1", "e2", "e3", "x1"],
          structureId: "teacher",
          effectiveFrom: "2027-01-01",
          note: null,
        },
        context,
      ),
      (error: unknown) =>
        hasCode("SALARY_ASSIGN_INVALID")(error) &&
        (error as { details?: unknown[] }).details?.length === 3,
    );
    assert.equal(state.saves, 0);
    await assert.rejects(
      service.assignMany(
        "b1",
        { employeeIds: ["e2"], structureId: "closed", effectiveFrom: "2027-01-01", note: null },
        context,
      ),
      hasCode("SALARY_PAY_SCALE_INACTIVE"),
    );
    const result = await service.assignMany(
      "b1",
      {
        employeeIds: ["e2", "e4", "e2"],
        structureId: "office",
        effectiveFrom: "2027-06-01",
        note: "New scales",
      },
      context,
    );
    assert.equal(result.saved, 2);
    assert.equal(state.saves, 1);
    assert.equal(result.overview.summary.withSalary, 3);
    assert.deepEqual(events.at(-1)?.afterData, {
      bulk: true,
      payScale: "Office assistant",
      effectiveFrom: "2027-06-01",
      note: "New scales",
      employees: ["E2", "E4"],
    });
  });

  it("deletes a wrong assignment of its own branch only", async () => {
    const { service, events, state } = harness();
    state.assignments.push(assignment("ax", "x1", "teacher", "2027-01-01"));
    await assert.rejects(
      service.deleteAssignment("b1", "ax", context),
      hasCode("SALARY_ASSIGNMENT_NOT_FOUND"),
    );
    await service.deleteAssignment("b1", "a1", context);
    assert.equal(
      state.assignments.some((row) => row.id === "a1"),
      false,
    );
    assert.equal(events.at(-1)?.action, "SALARY_ASSIGNMENT_DELETED");
    assert.deepEqual(events.at(-1)?.beforeData, {
      employee: "E1",
      payScale: "Assistant teacher",
      effectiveFrom: "2027-01-01",
      note: null,
      ownValues: [],
    });
    const after = await service.employeeSalary("b1", "e1", undefined);
    assert.equal(after.current, null);
    assert.deepEqual(after.lines, []);
  });

  it("refuses salary changes over a month with a submitted or approved payroll", async () => {
    const { service, state } = harness(["2027-03"]);
    const input = { structureId: "teacher", effectiveFrom: "2027-03-01", note: null, values: [] };
    await assert.rejects(
      service.assign("b1", "e2", input, context),
      hasCode("PAYROLL_MONTH_LOCKED"),
    );
    await assert.rejects(
      service.assignMany(
        "b1",
        { employeeIds: ["e2"], structureId: "teacher", effectiveFrom: "2027-03-01", note: null },
        context,
      ),
      hasCode("PAYROLL_MONTH_LOCKED"),
    );
    await assert.rejects(
      service.deleteAssignment("b1", "a1", context),
      hasCode("PAYROLL_MONTH_LOCKED"),
    );
    assert.equal(state.saves, 0);
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "GET /branches/:branchId": "getSalaryOverview",
      "POST /branches/:branchId/bulk": "assignSalaryToMany",
      "GET /branches/:branchId/employees/:employeeId": "getEmployeeSalary",
      "POST /branches/:branchId/employees/:employeeId/preview": "previewSalaryAssignment",
      "POST /branches/:branchId/employees/:employeeId": "assignSalary",
      "DELETE /branches/:branchId/assignments/:assignmentId": "deleteSalaryAssignment",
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
