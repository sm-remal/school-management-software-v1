import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { MeRepository, MyEmployee } from "../../../src/modules/me/me.interface";
import router from "../../../src/modules/me/me.routes";
import { createMeService, type LeaveDependency } from "../../../src/modules/me/me.service";
import { applySchema } from "../../../src/modules/me/me.validation";

const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;
const d = (value: string) => new Date(`${value}T00:00:00.000Z`);

const me: MyEmployee = {
  id: "e1",
  branchId: "b1",
  branchName: "Mugda",
  employeeNo: "T-1001",
  fullName: "Abdul Hai",
  employeeType: "TEACHER",
  designationName: "Assistant Teacher",
};

const request = (id: string, status: string) => ({
  id,
  employee: { id: "e1", employeeNo: "T-1001", fullName: "Abdul Hai", employeeType: "TEACHER" },
  leaveType: { id: "t1", name: "Casual", code: "CASUAL" },
  fromDate: "2026-12-06",
  toDate: "2026-12-07",
  days: 2,
  reason: null,
  status,
  createdByName: "Abdul Hai",
  reviewedByName: null,
  reviewedAt: null,
  reviewRemarks: null,
  createdAt: new Date(),
});

const setup = (linked: MyEmployee | null = me) => {
  const calls: unknown[][] = [];
  const ranges: string[] = [];
  const repository: MeRepository = {
    findEmployee: async (userId) => (userId === "u1" ? linked : null),
    currentYear: async () => ({ id: "y1", name: "2026" }),
    findRoutine: async (_branchId, yearId, employeeId) => [
      {
        dayOfWeek: "SUNDAY",
        periodNo: 1,
        periodName: "1st",
        startTime: "08:00",
        endTime: "08:45",
        className: `Class 4 ${yearId} ${employeeId}`,
        sectionName: "A",
        subjectName: "English",
        subjectCode: "ENG",
        room: null,
      },
    ],
    findSubstitutes: async (_branchId, _employeeId, from, to) => {
      ranges.push(from.toISOString().slice(0, 10), to.toISOString().slice(0, 10));
      return [];
    },
  };
  const leave = {
    getBalances: async (branchId: string, year: number) => {
      calls.push(["getBalances", branchId, year]);
      return {
        year,
        leaveTypes: [{ id: "t1", name: "Casual", code: "CASUAL", isPaid: true, annualQuota: 10 }],
        employees: [
          {
            employeeId: "other",
            employeeNo: "S-1",
            fullName: "Other",
            employeeType: "STAFF",
            balances: [],
          },
          {
            employeeId: "e1",
            employeeNo: "T-1001",
            fullName: "Abdul Hai",
            employeeType: "TEACHER",
            balances: [{ leaveTypeId: "t1", quota: 10, approved: 2, pending: 2, remaining: 8 }],
          },
        ],
      };
    },
    listRequests: async (branchId: string, filters: unknown) => {
      calls.push(["listRequests", branchId, filters]);
      return [request("lr1", "PENDING"), request("lr2", "APPROVED")];
    },
    previewDays: async (...args: unknown[]) => {
      calls.push(["previewDays", ...args]);
      return { days: 2, calendarDays: 2, workingDates: [] };
    },
    createRequest: async (...args: unknown[]) => {
      calls.push(["createRequest", ...args]);
      return request("new", "PENDING");
    },
    cancelRequest: async (...args: unknown[]) => {
      calls.push(["cancelRequest", ...args]);
      return request(String(args[2]), "CANCELLED");
    },
  } as unknown as LeaveDependency;
  const service = createMeService({ repository, leave, today: () => "2026-12-01" });
  return { service, calls, ranges };
};

describe("my work", () => {
  it("refuses users who are not linked to an active employee", async () => {
    const { service } = setup(null);
    assert.equal(await service.employee("u1"), null);
    await assert.rejects(service.leaveOverview("u1", 2026), hasCode("ME_NOT_AN_EMPLOYEE"));
    await assert.rejects(service.routine("u1"), hasCode("ME_NOT_AN_EMPLOYEE"));
  });

  it("shows only my balances and applications", async () => {
    const { service, calls } = setup();
    const overview = await service.leaveOverview("u1", 2026);
    assert.equal(overview.employee.id, "e1");
    assert.deepEqual(overview.balances, [
      { leaveTypeId: "t1", quota: 10, approved: 2, pending: 2, remaining: 8 },
    ]);
    assert.deepEqual(
      calls.find((call) => call[0] === "listRequests"),
      ["listRequests", "b1", { employeeId: "e1", year: 2026 }],
    );
  });

  it("applies for myself only, marked as self-service", async () => {
    const { service, calls } = setup();
    await service.applyLeave(
      "u1",
      { leaveTypeId: "t1", fromDate: d("2026-12-06"), toDate: d("2026-12-07"), reason: null },
      context,
    );
    const call = calls.find((entry) => entry[0] === "createRequest");
    assert.equal(call?.[1], "u1");
    assert.equal(call?.[2], "b1");
    assert.equal((call?.[3] as { employeeId: string } | undefined)?.employeeId, "e1");
    assert.equal(call?.[5], true);
  });

  it("withdraws only my own pending application", async () => {
    const { service, calls } = setup();
    await service.withdrawLeave("u1", "lr1", context);
    const call = calls.find((entry) => entry[0] === "cancelRequest");
    assert.deepEqual(call?.slice(1, 5), ["u1", "b1", "lr1", null]);
    assert.equal(call?.[6], true);
    await assert.rejects(
      service.withdrawLeave("u1", "lr2", context),
      hasCode("ME_LEAVE_NOT_PENDING"),
    );
    await assert.rejects(
      service.withdrawLeave("u1", "someone-else", context),
      hasCode("ME_LEAVE_NOT_FOUND"),
    );
  });

  it("gives my weekly routine and the next seven days of substitutes", async () => {
    const { service, ranges } = setup();
    const routine = await service.routine("u1");
    assert.equal(routine.academicYear?.name, "2026");
    assert.equal(routine.entries[0]?.className, "Class 4 y1 e1");
    assert.deepEqual([routine.from, routine.to], ["2026-12-01", "2026-12-07"]);
    assert.deepEqual(ranges, ["2026-12-01", "2026-12-07"]);
  });

  it("does not take an employee from the request", () => {
    const parsed = applySchema.body.parse({
      leaveTypeId: "11111111-1111-4111-8111-111111111111",
      fromDate: "2026-12-06",
      toDate: "2026-12-07",
      employeeId: "22222222-2222-4222-8222-222222222222",
    });
    assert.equal("employeeId" in parsed, false);
    assert.equal(parsed.reason, null);
    assert.equal(router.stack.length, 6);
  });
});
