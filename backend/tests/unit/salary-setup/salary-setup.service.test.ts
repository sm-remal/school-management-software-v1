import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/salary-setup/salary-setup.controller";
import type {
  PayScale,
  SalaryComponent,
  SalarySetupRepository,
  SalaryValueRow,
} from "../../../src/modules/salary-setup/salary-setup.interface";
import router from "../../../src/modules/salary-setup/salary-setup.routes";
import {
  createSalarySetupService,
  percentOf,
  salaryOn,
  valueOn,
} from "../../../src/modules/salary-setup/salary-setup.service";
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

const value = (
  id: string,
  componentId: string,
  amount: number,
  from: string,
  structureId = "scale",
): SalaryValueRow => ({
  id,
  structureId,
  componentId,
  value: amount,
  effectiveFrom: d(from),
  createdByName: null,
  updatedAt: d(from),
});

const basic = component("basic", { code: "BASIC", name: "Basic salary" });
const house = component("house", {
  name: "House rent",
  calculation: "PERCENT_OF_BASIC",
  displayOrder: 2,
});
const medical = component("medical", { name: "Medical", displayOrder: 1 });
const pf = component("pf", {
  name: "Provident fund",
  isAddition: false,
  isProvidentFund: true,
  calculation: "PERCENT_OF_BASIC",
});
const old = component("old", { name: "Old allowance", status: "INACTIVE" });

describe("salary helpers", () => {
  it("finds the value in effect and rounds a percent of basic to whole taka", () => {
    const values = [
      value("v1", "basic", 10000, "2027-01-01"),
      value("v2", "basic", 11000, "2027-07-01"),
    ];
    assert.equal(valueOn(values, "basic", d("2026-12-31")), null);
    assert.equal(valueOn(values, "basic", d("2027-06-30"))?.value, 10000);
    assert.equal(valueOn(values, "basic", d("2027-07-01"))?.value, 11000);
    assert.equal(percentOf(12345, 50), 6173);
    assert.equal(percentOf(10001, 7.5), 750);
    assert.equal(percentOf(0, 50), 0);
  });

  it("orders basic first, then additions, then deductions, and totals the active ones", () => {
    const values = [
      value("v1", "basic", 12000, "2027-01-01"),
      value("v2", "house", 50, "2027-01-01"),
      value("v3", "medical", 1500, "2027-01-01"),
      value("v4", "pf", 10, "2027-01-01"),
      value("v5", "old", 700, "2027-01-01"),
      value("v6", "basic", 15000, "2028-01-01"),
    ];
    const unused = component("unused", { status: "INACTIVE" });
    const breakdown = salaryOn([pf, old, house, medical, basic, unused], values, d("2027-03-01"));
    assert.deepEqual(
      breakdown.lines.map((line) => [line.component.id, line.cell?.value ?? null, line.amount]),
      [
        ["basic", 12000, 12000],
        ["old", 700, 0],
        ["medical", 1500, 1500],
        ["house", 50, 6000],
        ["pf", 10, 1200],
      ],
    );
    assert.deepEqual(breakdown.totals, {
      basic: 12000,
      additions: 19500,
      deductions: 1200,
      net: 18300,
    });
    assert.equal(salaryOn([basic, house], values, d("2028-02-01")).totals.additions, 22500);
    assert.deepEqual(salaryOn([basic], [], d("2027-01-01")).totals, {
      basic: 0,
      additions: 0,
      deductions: 0,
      net: 0,
    });
  });
});

const payScale = (id: string, overrides: Partial<PayScale> = {}): PayScale => ({
  id,
  name: `Scale ${id}`,
  description: null,
  status: "ACTIVE",
  valueCount: 0,
  assignmentCount: 0,
  ...overrides,
});

const harness = () => {
  const state = {
    components: [basic, house, medical, pf, old] as SalaryComponent[],
    payScales: [payScale("scale", { name: "Assistant teacher" })] as PayScale[],
    values: [value("v1", "basic", 12000, "2027-01-01")] as SalaryValueRow[],
    saves: 0,
  };
  const events: PersistedAuditEvent[] = [];
  let next = 0;
  const strip = <T extends Record<string, unknown>>(data: T) =>
    Object.fromEntries(Object.entries(data).filter(([, entry]) => entry !== undefined));
  const repository: SalarySetupRepository = {
    listComponents: async () =>
      state.components.map((entry) => ({
        ...entry,
        valueCount: state.values.filter((row) => row.componentId === entry.id).length,
      })),
    createComponent: async (data) => {
      const created = component(`c${++next}`, { ...data });
      state.components.push(created);
      return created;
    },
    updateComponent: async (componentId, data) => {
      state.components = state.components.map((entry) =>
        entry.id === componentId ? { ...entry, ...strip(data) } : entry,
      );
      return state.components.find((entry) => entry.id === componentId) as SalaryComponent;
    },
    deleteComponent: async (componentId) => {
      state.components = state.components.filter((entry) => entry.id !== componentId);
    },
    listPayScales: async () =>
      state.payScales.map((entry) => ({
        ...entry,
        valueCount: state.values.filter((row) => row.structureId === entry.id).length,
      })),
    createPayScale: async (data) => {
      const created = payScale(`s${++next}`, { ...data });
      state.payScales.push(created);
      return created;
    },
    updatePayScale: async (structureId, data) => {
      state.payScales = state.payScales.map((entry) =>
        entry.id === structureId ? { ...entry, ...strip(data) } : entry,
      );
      return state.payScales.find((entry) => entry.id === structureId) as PayScale;
    },
    deletePayScale: async (structureId) => {
      state.payScales = state.payScales.filter((entry) => entry.id !== structureId);
      state.values = state.values.filter((row) => row.structureId !== structureId);
    },
    listValues: async (structureId) =>
      state.values.filter((row) => row.structureId === structureId),
    findValue: async (valueId) => state.values.find((row) => row.id === valueId) ?? null,
    saveValues: async (changes) => {
      state.saves += 1;
      for (const change of changes) {
        state.values = state.values.filter(
          (row) =>
            !(
              row.structureId === change.structureId &&
              row.componentId === change.componentId &&
              row.effectiveFrom.getTime() === change.effectiveFrom.getTime()
            ),
        );
        state.values.push({
          ...change,
          id: `v${state.values.length + 10}`,
          createdByName: "Admin",
          updatedAt: change.effectiveFrom,
        });
      }
    },
    deleteValue: async (valueId) => {
      state.values = state.values.filter((row) => row.id !== valueId);
    },
  };
  const service = createSalarySetupService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => d("2027-03-15"),
  });
  return { service, state, events };
};

describe("salary setup service", () => {
  it("creates, changes and deletes components", async () => {
    const { service, events } = harness();
    const created = await service.createComponent(
      {
        code: "transport",
        name: " Transport ",
        isAddition: true,
        isProvidentFund: false,
        calculation: "FIXED",
        displayOrder: 3,
      },
      context,
    );
    assert.equal(created.code, "TRANSPORT");
    assert.equal(created.name, "Transport");
    await assert.rejects(
      service.createComponent(
        {
          code: "TRANSPORT",
          name: "Again",
          isAddition: true,
          isProvidentFund: false,
          calculation: "FIXED",
          displayOrder: 0,
        },
        context,
      ),
      hasCode("SALARY_COMPONENT_CODE_TAKEN"),
    );
    await assert.rejects(
      service.createComponent(
        {
          code: "PF2",
          name: "PF as addition",
          isAddition: true,
          isProvidentFund: true,
          calculation: "FIXED",
          displayOrder: 0,
        },
        context,
      ),
      hasCode("SALARY_COMPONENT_INVALID"),
    );
    // Unused: the kind can change, and it can be deleted.
    const changed = await service.updateComponent(
      created.id,
      { calculation: "PERCENT_OF_BASIC", displayOrder: 4 },
      context,
    );
    assert.equal(changed.calculation, "PERCENT_OF_BASIC");
    await service.deleteComponent(created.id, context);
    assert.deepEqual(
      events.map((event) => event.action),
      ["SALARY_COMPONENT_CREATED", "SALARY_COMPONENT_UPDATED", "SALARY_COMPONENT_DELETED"],
    );
    assert.ok(events.every((event) => event.module === "payroll" && event.branchId === null));
    assert.deepEqual(
      (await service.listComponents()).map((entry) => entry.id),
      ["basic", "old", "medical", "house", "pf"],
    );
  });

  it("keeps the basic salary and used components as they are", async () => {
    const { service, state } = harness();
    await assert.rejects(
      service.updateComponent("basic", { status: "INACTIVE" }, context),
      hasCode("SALARY_BASIC_LOCKED"),
    );
    await assert.rejects(
      service.updateComponent("basic", { calculation: "PERCENT_OF_BASIC" }, context),
      hasCode("SALARY_BASIC_LOCKED"),
    );
    await assert.rejects(service.deleteComponent("basic", context), hasCode("SALARY_BASIC_LOCKED"));
    assert.equal(
      (await service.updateComponent("basic", { name: "Basic pay" }, context)).name,
      "Basic pay",
    );
    state.values.push(value("v9", "medical", 1500, "2027-01-01"));
    await assert.rejects(
      service.updateComponent("medical", { isAddition: false }, context),
      hasCode("SALARY_COMPONENT_IN_USE"),
    );
    await assert.rejects(
      service.deleteComponent("medical", context),
      hasCode("SALARY_COMPONENT_IN_USE"),
    );
    await assert.rejects(
      service.updateComponent("pf", { isAddition: true }, context),
      hasCode("SALARY_COMPONENT_INVALID"),
    );
    assert.equal(
      (await service.updateComponent("medical", { status: "INACTIVE" }, context)).status,
      "INACTIVE",
    );
    await assert.rejects(
      service.deleteComponent("nope", context),
      hasCode("SALARY_COMPONENT_NOT_FOUND"),
    );
  });

  it("creates, renames and deletes pay scales", async () => {
    const { service, state, events } = harness();
    const created = await service.createPayScale(
      { name: "  Hafez   teacher ", description: "Hifz section" },
      context,
    );
    assert.equal(created.name, "Hafez teacher");
    await assert.rejects(
      service.createPayScale({ name: "assistant TEACHER", description: null }, context),
      hasCode("SALARY_PAY_SCALE_NAME_TAKEN"),
    );
    await assert.rejects(
      service.updatePayScale(created.id, { name: "Assistant teacher" }, context),
      hasCode("SALARY_PAY_SCALE_NAME_TAKEN"),
    );
    assert.equal(
      (await service.updatePayScale(created.id, { status: "INACTIVE" }, context)).status,
      "INACTIVE",
    );
    state.payScales = state.payScales.map((entry) =>
      entry.id === "scale" ? { ...entry, assignmentCount: 1 } : entry,
    );
    await assert.rejects(
      service.deletePayScale("scale", context),
      hasCode("SALARY_PAY_SCALE_IN_USE"),
    );
    state.values.push(value("v8", "medical", 900, "2027-01-01", created.id));
    await service.deletePayScale(created.id, context);
    assert.equal(state.values.filter((row) => row.structureId === created.id).length, 0);
    const deleted = events.at(-1);
    assert.equal(deleted?.action, "SALARY_PAY_SCALE_DELETED");
    assert.deepEqual((deleted?.beforeData as { values?: unknown[] } | undefined)?.values, [
      { component: "MEDICAL", value: 900, effectiveFrom: "2027-01-01" },
    ]);
    await assert.rejects(
      service.getPayScale(created.id, undefined),
      hasCode("SALARY_PAY_SCALE_NOT_FOUND"),
    );
  });

  it("sets values from a date, skips unchanged ones and keeps the history", async () => {
    const { service, events, state } = harness();
    const result = await service.setValues(
      "scale",
      "2027-07-01",
      [
        { componentId: "basic", value: 12000 },
        { componentId: "house", value: 50 },
        { componentId: "pf", value: 10 },
      ],
      context,
    );
    assert.equal(result.saved, 2);
    assert.equal(result.skipped, 1);
    assert.equal(result.detail.date, "2027-07-01");
    assert.deepEqual(result.detail.totals, {
      basic: 12000,
      additions: 18000,
      deductions: 1200,
      net: 16800,
    });
    assert.deepEqual(events.at(-1)?.afterData, {
      payScale: "Assistant teacher",
      effectiveFrom: "2027-07-01",
      changes: [
        { component: "HOUSE", calculation: "PERCENT_OF_BASIC", before: null, after: 50 },
        { component: "PF", calculation: "PERCENT_OF_BASIC", before: null, after: 10 },
      ],
    });

    // A raise from next year; this year still shows the old basic.
    await service.setValues(
      "scale",
      "2028-01-01",
      [{ componentId: "basic", value: 15000 }],
      context,
    );
    const now = await service.getPayScale("scale", undefined);
    assert.equal(now.date, "2027-03-15");
    assert.equal(now.totals.basic, 12000);
    assert.equal(now.totals.additions, 12000);
    const later = await service.getPayScale("scale", "2028-02-01");
    assert.equal(later.totals.net, 15000 + 7500 - 1500);
    assert.deepEqual(
      later.history.map((entry) => [entry.effectiveFrom, entry.componentName, entry.value]),
      [
        ["2028-01-01", "Basic salary", 15000],
        ["2027-07-01", "House rent", 50],
        ["2027-07-01", "Provident fund", 10],
        ["2027-01-01", "Basic salary", 12000],
      ],
    );

    const savesBefore = state.saves;
    await assert.rejects(
      service.setValues(
        "scale",
        "2028-01-01",
        [
          { componentId: "old", value: 1 },
          { componentId: "missing", value: 1 },
          { componentId: "house", value: 120 },
          { componentId: "medical", value: 1 },
          { componentId: "medical", value: 2 },
        ],
        context,
      ),
      (error: unknown) =>
        hasCode("SALARY_VALUES_INVALID")(error) &&
        (error as { details?: unknown[] }).details?.length === 4,
    );
    assert.equal(state.saves, savesBefore);

    state.payScales = state.payScales.map((entry) => ({ ...entry, status: "INACTIVE" }));
    await assert.rejects(
      service.setValues("scale", "2028-01-01", [{ componentId: "basic", value: 1 }], context),
      hasCode("SALARY_PAY_SCALE_INACTIVE"),
    );
  });

  it("deletes a wrong value", async () => {
    const { service, events } = harness();
    await service.deleteValue("v1", context);
    assert.equal((await service.getPayScale("scale", undefined)).lines[0]?.cell, null);
    await assert.rejects(service.deleteValue("v1", context), hasCode("SALARY_VALUE_NOT_FOUND"));
    assert.equal(events.at(-1)?.action, "SALARY_VALUE_DELETED");
    assert.deepEqual(events.at(-1)?.beforeData, {
      payScale: "Assistant teacher",
      component: "BASIC",
      value: 12000,
      effectiveFrom: "2027-01-01",
    });
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "GET /components": "listSalaryComponents",
      "POST /components": "createSalaryComponent",
      "PATCH /components/:componentId": "updateSalaryComponent",
      "DELETE /components/:componentId": "deleteSalaryComponent",
      "GET /pay-scales": "listPayScales",
      "POST /pay-scales": "createPayScale",
      "GET /pay-scales/:structureId": "getPayScale",
      "PATCH /pay-scales/:structureId": "updatePayScale",
      "DELETE /pay-scales/:structureId": "deletePayScale",
      "PUT /pay-scales/:structureId/values": "setPayScaleValues",
      "DELETE /values/:valueId": "deleteSalaryValue",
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
