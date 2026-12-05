import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { HolidayRule } from "../../../src/modules/holidays/holiday.calendar";
import type {
  LeaveEmployee,
  LeaveRepository,
  LeaveRequestRecord,
  LeaveStatus,
  LeaveTypeRecord,
} from "../../../src/modules/leave/leave.interface";
import { createLeaveService } from "../../../src/modules/leave/leave.service";
import type { BranchScope } from "../../../src/modules/roles-permissions/branch-access.repository";
import type { AccessScope } from "../../../src/modules/users/user.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const otherBranch = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const actorId = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const teacherUserId = "9e0b8f39-2a59-4c3e-9a51-6f1b2a3c4d5e";
const context = { actorId, requestId: "r1", ipAddress: "127.0.0.1", userAgent: "Vitest" };

const teacher: LeaveEmployee = {
  id: "emp-teacher",
  branchId: mugdaId,
  employeeNo: "T-001",
  fullName: "Abdur Rahman",
  employeeType: "TEACHER",
  status: "ACTIVE",
  joiningDate: day("2025-01-01"),
  leavingDate: null,
  userId: teacherUserId,
};

const casual: LeaveTypeRecord = {
  id: "type-casual",
  name: "Casual leave",
  code: "CASUAL",
  isPaid: true,
  annualQuota: 10,
  status: "ACTIVE",
};

// Teachers-only exam break on 2026-11-11.
const teacherBreak: HolidayRule = {
  id: "h1",
  title: "Exam break",
  startDate: day("2026-11-11"),
  endDate: day("2026-11-11"),
  isRecurring: false,
  appliesToStudents: true,
  appliesToTeachers: true,
  appliesToStaff: false,
};

type Fixture = Readonly<{
  employee?: LeaveEmployee | null;
  types?: readonly LeaveTypeRecord[];
  approvedDays?: number;
  pendingDays?: number;
  overlapping?: number;
  request?: Partial<LeaveRequestRecord>;
  rules?: readonly HolidayRule[];
  scope?: BranchScope;
}>;

const createService = (fixture: Fixture = {}) => {
  const created: unknown[] = [];
  const reviews: { status: LeaveStatus; reviewRemarks: string | null }[] = [];
  const events: PersistedAuditEvent[] = [];
  const types = fixture.types ?? [casual];
  const request: LeaveRequestRecord = {
    id: "req-1",
    branchId: mugdaId,
    employee: {
      id: teacher.id,
      employeeNo: teacher.employeeNo,
      fullName: teacher.fullName,
      employeeType: "TEACHER",
      userId: teacherUserId,
    },
    leaveType: { id: casual.id, name: casual.name, code: casual.code, isPaid: true },
    fromDate: day("2026-11-22"),
    toDate: day("2026-11-24"),
    days: 3,
    reason: null,
    status: "PENDING",
    createdByName: "Clerk",
    reviewedByName: null,
    reviewedAt: null,
    reviewRemarks: null,
    createdAt: day("2026-11-18"),
    ...fixture.request,
  };
  const repository: LeaveRepository = {
    listTypes: async () => types,
    findType: async (id) => types.find((type) => type.id === id) ?? null,
    findTypeByCode: async (code) => types.find((type) => type.code === code) ?? null,
    createType: async (fields) => ({ id: "type-new", status: "ACTIVE", ...fields }),
    updateType: async (id, fields) =>
      ({ ...(types.find((t) => t.id === id) as LeaveTypeRecord), ...fields }) as LeaveTypeRecord,
    findEmployee: async () => (fixture.employee === undefined ? teacher : fixture.employee),
    listEmployees: async () => [teacher],
    listRequests: async () => [request],
    findRequest: async () => request,
    countOverlapping: async () => fixture.overlapping ?? 0,
    sumDays: async (_employee, _type, _year, status) =>
      status === "APPROVED" ? (fixture.approvedDays ?? 0) : (fixture.pendingDays ?? 0),
    sumDaysForBranch: async () => [
      {
        employeeId: teacher.id,
        leaveTypeId: casual.id,
        status: "APPROVED",
        days: fixture.approvedDays ?? 0,
      },
      {
        employeeId: teacher.id,
        leaveTypeId: casual.id,
        status: "PENDING",
        days: fixture.pendingDays ?? 0,
      },
    ],
    createRequest: async (data) => {
      created.push(data);
      return { ...request, days: data.days, fromDate: data.fromDate, toDate: data.toDate };
    },
    review: async (_id, review) => {
      reviews.push(review);
      return { ...request, status: review.status, reviewRemarks: review.reviewRemarks };
    },
  };
  const access: AccessScope = {
    scopeFor: async () => fixture.scope ?? { kind: "assigned", branchIds: [mugdaId] },
    permissionsAt: async () => new Set(),
  };
  const service = createLeaveService({
    repository,
    access,
    holidayRules: async () => fixture.rules ?? [],
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, created, reviews, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const application = (overrides: Record<string, unknown> = {}) => ({
  employeeId: teacher.id,
  leaveTypeId: casual.id,
  fromDate: day("2026-11-22"),
  toDate: day("2026-11-24"),
  reason: "Family event",
  ...overrides,
});

describe("leave types", () => {
  it("needs organization-wide scope to create a type", async () => {
    const branchOnly = createService();
    await assert.rejects(
      () =>
        branchOnly.service.createType(
          actorId,
          { name: "Sick", code: "SICK", isPaid: true, annualQuota: 14 },
          context,
        ),
      hasCode("LEAVE_TYPES_REQUIRE_ORGANIZATION_SCOPE"),
    );
    const admin = createService({ scope: { kind: "all", branchIds: [] } });
    const created = await admin.service.createType(
      actorId,
      { name: "Sick", code: "SICK", isPaid: true, annualQuota: 14 },
      context,
    );
    assert.equal(created.code, "SICK");
    assert.equal(admin.events[0]?.action, "LEAVE_TYPE_CREATED");
  });

  it("refuses a duplicate code", async () => {
    const { service } = createService({ scope: { kind: "all", branchIds: [] } });
    await assert.rejects(
      () =>
        service.createType(
          actorId,
          { name: "Casual 2", code: "CASUAL", isPaid: true, annualQuota: null },
          context,
        ),
      hasCode("LEAVE_TYPE_CODE_TAKEN"),
    );
  });
});

describe("leave applications", () => {
  it("counts working days only (Friday and the teachers' holiday excluded)", async () => {
    const { service, created, events } = createService({ rules: [teacherBreak] });
    // 9â€“15 November 2026: Fri 13 and the 11 November exam break are excluded.
    const result = await service.createRequest(
      actorId,
      mugdaId,
      application({ fromDate: day("2026-11-09"), toDate: day("2026-11-15") }),
      context,
    );
    assert.equal(result.days, 5);
    assert.equal((created[0] as { days: number }).days, 5);
    assert.equal(events[0]?.action, "LEAVE_REQUESTED");
  });

  it("previews the working dates", async () => {
    const { service } = createService();
    const preview = await service.previewDays(
      mugdaId,
      teacher.id,
      day("2026-11-12"),
      day("2026-11-14"),
    );
    assert.deepEqual(preview, {
      days: 2,
      calendarDays: 3,
      workingDates: ["2026-11-12", "2026-11-14"],
    });
  });

  it("refuses dates that are all holidays", async () => {
    const { service } = createService();
    await assert.rejects(
      () =>
        service.createRequest(
          actorId,
          mugdaId,
          application({ fromDate: day("2026-11-13"), toDate: day("2026-11-13") }),
          context,
        ),
      hasCode("LEAVE_NO_WORKING_DAYS"),
    );
  });

  it("hides an employee from another branch", async () => {
    const { service } = createService({ employee: { ...teacher, branchId: otherBranch } });
    await assert.rejects(
      () => service.createRequest(actorId, mugdaId, application(), context),
      hasCode("LEAVE_EMPLOYEE_NOT_FOUND"),
    );
  });

  it("refuses overlap, a year crossing, dates before joining, and an inactive type", async () => {
    await assert.rejects(
      () =>
        createService({ overlapping: 1 }).service.createRequest(
          actorId,
          mugdaId,
          application(),
          context,
        ),
      hasCode("LEAVE_OVERLAP"),
    );
    await assert.rejects(
      () =>
        createService().service.createRequest(
          actorId,
          mugdaId,
          application({ fromDate: day("2026-12-30"), toDate: day("2027-01-02") }),
          context,
        ),
      hasCode("LEAVE_CROSSES_YEAR"),
    );
    await assert.rejects(
      () =>
        createService().service.createRequest(
          actorId,
          mugdaId,
          application({ fromDate: day("2024-12-30"), toDate: day("2024-12-31") }),
          context,
        ),
      hasCode("LEAVE_OUTSIDE_EMPLOYMENT"),
    );
    await assert.rejects(
      () =>
        createService({ types: [{ ...casual, status: "INACTIVE" }] }).service.createRequest(
          actorId,
          mugdaId,
          application(),
          context,
        ),
      hasCode("LEAVE_TYPE_INACTIVE"),
    );
  });

  it("refuses an application beyond the yearly quota (approved + pending)", async () => {
    const { service } = createService({ approvedDays: 6, pendingDays: 2 });
    await assert.rejects(
      () => service.createRequest(actorId, mugdaId, application(), context),
      (error: unknown) =>
        hasCode("LEAVE_QUOTA_EXCEEDED")(error) &&
        (error as { details?: { requested?: number } }).details?.requested === 3,
    );
  });
});

describe("reviewing leave", () => {
  it("approves a pending application", async () => {
    const { service, reviews, events } = createService();
    const result = await service.reviewRequest(
      actorId,
      mugdaId,
      "req-1",
      "APPROVED",
      null,
      context,
    );
    assert.equal(result.status, "APPROVED");
    assert.equal(reviews[0]?.status, "APPROVED");
    assert.equal(events[0]?.action, "LEAVE_APPROVED");
  });

  it("does not let employees approve their own leave", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.reviewRequest(teacherUserId, mugdaId, "req-1", "APPROVED", null, context),
      hasCode("LEAVE_SELF_REVIEW"),
    );
  });

  it("needs remarks to reject and only reviews pending applications", async () => {
    await assert.rejects(
      () =>
        createService().service.reviewRequest(actorId, mugdaId, "req-1", "REJECTED", null, context),
      hasCode("LEAVE_REMARKS_REQUIRED"),
    );
    await assert.rejects(
      () =>
        createService({ request: { status: "APPROVED" } }).service.reviewRequest(
          actorId,
          mugdaId,
          "req-1",
          "REJECTED",
          "No",
          context,
        ),
      hasCode("LEAVE_NOT_PENDING"),
    );
  });

  it("re-checks the quota on approval", async () => {
    const { service } = createService({ approvedDays: 8 });
    await assert.rejects(
      () => service.reviewRequest(actorId, mugdaId, "req-1", "APPROVED", null, context),
      hasCode("LEAVE_QUOTA_EXCEEDED"),
    );
  });

  it("hides an application from another branch", async () => {
    const { service } = createService({ request: { branchId: otherBranch } });
    await assert.rejects(
      () => service.reviewRequest(actorId, mugdaId, "req-1", "APPROVED", null, context),
      hasCode("LEAVE_REQUEST_NOT_FOUND"),
    );
  });
});

describe("cancelling leave", () => {
  it("withdraws a pending application", async () => {
    const { service, events } = createService();
    const result = await service.cancelRequest(actorId, mugdaId, "req-1", null, context);
    assert.equal(result.status, "CANCELLED");
    assert.equal(events[0]?.action, "LEAVE_CANCELLED");
  });

  it("needs leave.approve and remarks to cancel an approved leave", async () => {
    await assert.rejects(
      () =>
        createService({
          request: { status: "APPROVED" },
          scope: { kind: "assigned", branchIds: [] },
        }).service.cancelRequest(actorId, mugdaId, "req-1", "Plans changed", context),
      hasCode("LEAVE_CANCEL_FORBIDDEN"),
    );
    await assert.rejects(
      () =>
        createService({ request: { status: "APPROVED" } }).service.cancelRequest(
          actorId,
          mugdaId,
          "req-1",
          null,
          context,
        ),
      hasCode("LEAVE_REMARKS_REQUIRED"),
    );
    const ok = await createService({ request: { status: "APPROVED" } }).service.cancelRequest(
      actorId,
      mugdaId,
      "req-1",
      "Plans changed",
      context,
    );
    assert.equal(ok.status, "CANCELLED");
  });

  it("refuses to cancel a rejected application", async () => {
    await assert.rejects(
      () =>
        createService({ request: { status: "REJECTED" } }).service.cancelRequest(
          actorId,
          mugdaId,
          "req-1",
          null,
          context,
        ),
      hasCode("LEAVE_NOT_CANCELLABLE"),
    );
  });
});

describe("leave balances", () => {
  it("reports quota, approved, pending and remaining per type", async () => {
    const { service } = createService({ approvedDays: 4, pendingDays: 2 });
    const balances = await service.getBalances(mugdaId, 2026);
    assert.deepEqual(balances.employees[0]?.balances, [
      { leaveTypeId: casual.id, quota: 10, approved: 4, pending: 2, remaining: 6 },
    ]);
  });
});
