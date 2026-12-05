import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/salary-advances/salary-advance.controller";
import type {
  AdvanceEmployee,
  AdvanceRow,
  SalaryAdvanceRepository,
} from "../../../src/modules/salary-advances/salary-advance.interface";
import router from "../../../src/modules/salary-advances/salary-advance.routes";
import {
  createSalaryAdvanceService,
  splitInstalments,
} from "../../../src/modules/salary-advances/salary-advance.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;
const months = (rows: readonly { month: Date | string }[]) =>
  rows.map((row) =>
    typeof row.month === "string" ? row.month : row.month.toISOString().slice(0, 7),
  );

describe("advance instalments", () => {
  it("splits into equal whole-taka instalments with the rest last", () => {
    const rows = splitInstalments(10000.5, 3, "2027-11");
    assert.deepEqual(
      rows?.map((row) => [row.instalmentNo, row.month.toISOString().slice(0, 10), row.amount]),
      [
        [1, "2027-11-01", 3333],
        [2, "2027-12-01", 3333],
        [3, "2028-01-01", 3334.5],
      ],
    );
    assert.deepEqual(
      splitInstalments(5000, 1, "2027-01")?.map((row) => row.amount),
      [5000],
    );
    assert.equal(splitInstalments(2, 3, "2027-01"), null);
  });
});

const employee = (id: string, overrides: Partial<AdvanceEmployee> = {}): AdvanceEmployee => ({
  id,
  branchId: "b1",
  employeeNo: id.toUpperCase(),
  fullName: `Employee ${id}`,
  status: "ACTIVE",
  joiningDate: d("2026-01-01"),
  ...overrides,
});

const harness = (submitted: readonly string[] = []) => {
  const state = {
    employees: [
      employee("e1"),
      employee("e2"),
      employee("e3", { status: "INACTIVE" }),
      employee("x1", { branchId: "b2" }),
      employee("nosalary"),
    ],
    nets: new Map<string, number>([
      ["e1", 20000],
      ["e2", 15000],
      ["e3", 15000],
    ]),
    advances: [] as AdvanceRow[],
    serial: 0,
  };
  const events: PersistedAuditEvent[] = [];
  const nameOf = (id: string) => state.employees.find((row) => row.id === id);
  const update = (advanceId: string, change: (row: AdvanceRow) => AdvanceRow) => {
    state.advances = state.advances.map((row) => (row.id === advanceId ? change(row) : row));
  };
  const repository: SalaryAdvanceRepository = {
    findEmployee: async (employeeId) => nameOf(employeeId) ?? null,
    netSalaryOn: async (_branchId, employeeId) => state.nets.get(employeeId) ?? null,
    listAdvances: async (filter) =>
      state.advances.filter(
        (row) =>
          row.branchId === filter.branchId &&
          (!filter.employeeId || row.employeeId === filter.employeeId),
      ),
    findAdvance: async (advanceId) => state.advances.find((row) => row.id === advanceId) ?? null,
    createAdvance: async (data) => {
      state.serial += 1;
      const id = `adv${state.serial}`;
      const owner = nameOf(data.employeeId);
      state.advances.push({
        id,
        branchId: data.branchId,
        employeeId: data.employeeId,
        employeeNo: owner?.employeeNo ?? "",
        employeeName: owner?.fullName ?? "",
        advanceNo: `ADV-${data.givenOn.getUTCFullYear()}-${String(state.serial).padStart(4, "0")}`,
        amount: data.amount,
        givenOn: data.givenOn,
        method: data.method,
        reference: data.reference,
        reason: data.reason,
        status: "ACTIVE",
        repaidOn: null,
        repaidAmount: null,
        repaidMethod: null,
        repaidReference: null,
        repaidByName: null,
        cancelReason: null,
        cancelledByName: null,
        cancelledAt: null,
        createdByName: "Admin",
        createdAt: data.givenOn,
        instalments: data.instalments.map((row) => ({
          ...row,
          id: `${id}-i${row.instalmentNo}`,
          status: "PENDING",
        })),
      });
      return id;
    },
    postpone: async (advanceId, ids) => {
      update(advanceId, (row) => ({
        ...row,
        instalments: row.instalments.map((instalment) =>
          ids.includes(instalment.id)
            ? {
                ...instalment,
                month: new Date(
                  Date.UTC(
                    instalment.month.getUTCFullYear(),
                    instalment.month.getUTCMonth() + 1,
                    1,
                  ),
                ),
              }
            : instalment,
        ),
      }));
      return true;
    },
    repay: async (advanceId, data) => {
      update(advanceId, (row) => ({
        ...row,
        status: "CLOSED",
        repaidOn: data.repaidOn,
        repaidAmount: data.repaidAmount,
        repaidMethod: data.method,
        repaidReference: data.reference,
        repaidByName: "Admin",
        instalments: row.instalments.map((instalment) =>
          instalment.status === "PENDING" ? { ...instalment, status: "REPAID" } : instalment,
        ),
      }));
      return true;
    },
    cancel: async (advanceId, reason) => {
      update(advanceId, (row) => ({
        ...row,
        status: "CANCELLED",
        cancelReason: reason,
        cancelledByName: "Admin",
        cancelledAt: d("2027-03-01"),
      }));
      return true;
    },
  };
  const service = createSalaryAdvanceService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    submittedInstalments: async () => submitted,
  });
  return { service, state, events };
};

const input = {
  employeeId: "e1",
  amount: 12000,
  givenOn: "2027-02-10",
  method: "CASH" as const,
  reference: null,
  reason: "Family need",
  instalmentCount: 4,
  firstMonth: "2027-03",
};

describe("salary advance service", () => {
  it("previews and gives an advance, numbered, with its instalments", async () => {
    const { service, events } = harness();
    const preview = await service.preview("b1", input);
    assert.equal(preview.netSalary, 20000);
    assert.equal(preview.share, 15);
    assert.deepEqual(months(preview.instalments), ["2027-03", "2027-04", "2027-05", "2027-06"]);

    const given = await service.give(
      "b1",
      { ...input, reference: "  ", reason: "  Family need " },
      context,
    );
    assert.equal(given.advanceNo, "ADV-2027-0001");
    assert.equal(given.reason, "Family need");
    assert.equal(given.reference, null);
    assert.deepEqual(given.nextInstalment, { month: "2027-03", amount: 3000 });
    assert.equal(given.left, 12000);
    const event = events.at(-1);
    assert.equal(event?.action, "SALARY_ADVANCE_GIVEN");
    assert.equal(event?.module, "payroll");
    assert.equal(event?.branchId, "b1");
  });

  it("refuses what cannot be given", async () => {
    const { service } = harness();
    await assert.rejects(
      service.give("b1", { ...input, employeeId: "x1" }, context),
      hasCode("SALARY_EMPLOYEE_NOT_FOUND"),
    );
    await assert.rejects(
      service.give("b1", { ...input, employeeId: "e3" }, context),
      hasCode("SALARY_EMPLOYEE_INACTIVE"),
    );
    await assert.rejects(
      service.give("b1", { ...input, givenOn: "2025-12-31", firstMonth: "2026-01" }, context),
      hasCode("SALARY_BEFORE_JOINING"),
    );
    await assert.rejects(
      service.give("b1", { ...input, firstMonth: "2027-01" }, context),
      hasCode("SALARY_ADVANCE_INVALID"),
    );
    await assert.rejects(
      service.give("b1", { ...input, amount: 3, instalmentCount: 4 }, context),
      hasCode("SALARY_ADVANCE_INVALID"),
    );
    await assert.rejects(
      service.give("b1", { ...input, employeeId: "nosalary" }, context),
      hasCode("SALARY_ADVANCE_NO_SALARY"),
    );
    await assert.rejects(
      service.give("b1", { ...input, amount: 50000, instalmentCount: 2 }, context),
      hasCode("SALARY_ADVANCE_TOO_HIGH"),
    );
    await service.give("b1", input, context);
    await assert.rejects(service.give("b1", input, context), hasCode("SALARY_ADVANCE_OPEN_EXISTS"));
  });

  it("postpones an instalment and every later one by a month", async () => {
    const { service, state, events } = harness();
    const given = await service.give("b1", input, context);
    // Pretend the payroll took March.
    state.advances = state.advances.map((row) => ({
      ...row,
      instalments: row.instalments.map((instalment) =>
        instalment.instalmentNo === 1 ? { ...instalment, status: "DEDUCTED" } : instalment,
      ),
    }));
    const moved = await service.postpone(
      "b1",
      given.id,
      { month: "2027-04", reason: "Eid month" },
      context,
    );
    assert.deepEqual(months(moved.instalments), ["2027-03", "2027-05", "2027-06", "2027-07"]);
    assert.equal(moved.recovered, 3000);
    assert.deepEqual(events.at(-1)?.afterData, {
      reason: "Eid month",
      months: ["2027-05", "2027-06", "2027-07"],
    });
    await assert.rejects(
      service.postpone("b1", given.id, { month: "2027-03", reason: "Deducted already" }, context),
      hasCode("SALARY_ADVANCE_INVALID"),
    );
    await assert.rejects(
      service.postpone("b2", given.id, { month: "2027-05", reason: "Other branch" }, context),
      hasCode("SALARY_ADVANCE_NOT_FOUND"),
    );
  });

  it("takes the rest back at once and closes the advance", async () => {
    const { service, state, events } = harness();
    const given = await service.give("b1", input, context);
    state.advances = state.advances.map((row) => ({
      ...row,
      instalments: row.instalments.map((instalment) =>
        instalment.instalmentNo === 1 ? { ...instalment, status: "DEDUCTED" } : instalment,
      ),
    }));
    await assert.rejects(
      service.repay(
        "b1",
        given.id,
        { repaidOn: "2027-01-01", method: "CASH", reference: null, note: null },
        context,
      ),
      hasCode("SALARY_ADVANCE_INVALID"),
    );
    const repaid = await service.repay(
      "b1",
      given.id,
      { repaidOn: "2027-04-05", method: "BANK", reference: "TX1", note: "Bonus" },
      context,
    );
    assert.equal(repaid.status, "CLOSED");
    assert.deepEqual(repaid.repaid, {
      on: "2027-04-05",
      amount: 9000,
      method: "BANK",
      reference: "TX1",
      byName: "Admin",
    });
    assert.equal(repaid.left, 0);
    assert.equal(repaid.nextInstalment, null);
    assert.equal(events.at(-1)?.action, "SALARY_ADVANCE_REPAID");
    await assert.rejects(
      service.repay(
        "b1",
        given.id,
        { repaidOn: "2027-04-05", method: "CASH", reference: null, note: null },
        context,
      ),
      hasCode("SALARY_ADVANCE_NOT_ACTIVE"),
    );
    // A new advance is allowed once the old one is closed.
    assert.equal(
      (
        await service.give(
          "b1",
          { ...input, givenOn: "2027-05-01", firstMonth: "2027-06" },
          context,
        )
      ).status,
      "ACTIVE",
    );
  });

  it("cancels a wrong advance only while nothing is recovered", async () => {
    const { service, state, events } = harness();
    const first = await service.give("b1", input, context);
    const cancelled = await service.cancel("b1", first.id, "Typed the wrong amount", context);
    assert.equal(cancelled.status, "CANCELLED");
    assert.equal(cancelled.left, 0);
    assert.equal(cancelled.cancelled?.reason, "Typed the wrong amount");
    assert.equal(events.at(-1)?.action, "SALARY_ADVANCE_CANCELLED");

    const second = await service.give(
      "b1",
      { ...input, employeeId: "e2", amount: 6000, instalmentCount: 2 },
      context,
    );
    state.advances = state.advances.map((row) =>
      row.id === second.id
        ? {
            ...row,
            instalments: row.instalments.map((i) =>
              i.instalmentNo === 1 ? { ...i, status: "DEDUCTED" } : i,
            ),
          }
        : row,
    );
    await assert.rejects(
      service.cancel("b1", second.id, "Too late", context),
      hasCode("SALARY_ADVANCE_RECOVERED"),
    );

    const list = await service.list("b1", {});
    assert.deepEqual(
      list.map((row) => [row.advanceNo, row.status, row.recovered, row.left]),
      [
        ["ADV-2027-0002", "ACTIVE", 3000, 3000],
        ["ADV-2027-0001", "CANCELLED", 0, 0],
      ],
    );
    assert.equal((await service.list("b1", { status: "CANCELLED" })).length, 1);
    assert.equal((await service.list("b1", { search: "e2" })).length, 1);
  });

  it("keeps an advance as it is while a submitted payroll deducts it", async () => {
    const { service } = harness(["2027-03"]);
    const given = await service.give("b1", input, context);
    await assert.rejects(
      service.postpone("b1", given.id, { month: "2027-04", reason: "Eid month" }, context),
      hasCode("PAYROLL_MONTH_LOCKED"),
    );
    await assert.rejects(
      service.repay(
        "b1",
        given.id,
        { repaidOn: "2027-04-05", method: "CASH", reference: null, note: null },
        context,
      ),
      hasCode("PAYROLL_MONTH_LOCKED"),
    );
    await assert.rejects(
      service.cancel("b1", given.id, "Wrong entry", context),
      hasCode("PAYROLL_MONTH_LOCKED"),
    );
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "GET /branches/:branchId": "listSalaryAdvances",
      "POST /branches/:branchId/preview": "previewSalaryAdvance",
      "POST /branches/:branchId": "giveSalaryAdvance",
      "GET /branches/:branchId/:advanceId": "getSalaryAdvance",
      "POST /branches/:branchId/:advanceId/postpone": "postponeSalaryAdvance",
      "POST /branches/:branchId/:advanceId/repay": "repaySalaryAdvance",
      "POST /branches/:branchId/:advanceId/cancel": "cancelSalaryAdvance",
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
