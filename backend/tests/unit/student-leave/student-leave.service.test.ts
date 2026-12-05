import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { HolidayRule } from "../../../src/modules/holidays/holiday.calendar";
import type { BranchScope } from "../../../src/modules/roles-permissions/branch-access.repository";
import type {
  LeaveStudent,
  StudentLeaveRecord,
  StudentLeaveRepository,
} from "../../../src/modules/student-leave/student-leave.interface";
import { createStudentLeaveService } from "../../../src/modules/student-leave/student-leave.service";
import type { AccessScope } from "../../../src/modules/users/user.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const otherBranch = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const actorId = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const context = { actorId, requestId: "r1", ipAddress: "127.0.0.1", userAgent: "Vitest" };

const student: LeaveStudent = {
  id: "st-1",
  branchId: mugdaId,
  studentNumber: "MUGDA-26-0001",
  fullName: "Hossain Ahmed",
  status: "ACTIVE",
  className: "Class 12",
  sectionName: "A",
  rollNumber: "112",
};

// Students-only holiday on 2026-11-11 (staff still work).
const studentBreak: HolidayRule = {
  id: "h1",
  title: "Sports day off",
  startDate: day("2026-11-11"),
  endDate: day("2026-11-11"),
  isRecurring: false,
  appliesToStudents: true,
  appliesToTeachers: false,
  appliesToStaff: false,
};

type Fixture = Readonly<{
  student?: LeaveStudent | null;
  overlapping?: number;
  request?: Partial<StudentLeaveRecord>;
  rules?: readonly HolidayRule[];
  scope?: BranchScope;
}>;

const createService = (fixture: Fixture = {}) => {
  const created: { days: number; requestedBy: string | null }[] = [];
  const events: PersistedAuditEvent[] = [];
  const current = fixture.student === undefined ? student : fixture.student;
  const request: StudentLeaveRecord = {
    id: "sl-1",
    branchId: mugdaId,
    studentId: student.id,
    fromDate: day("2026-11-22"),
    toDate: day("2026-11-23"),
    days: 2,
    reason: "Fever",
    requestedBy: "Father, by phone",
    status: "PENDING",
    createdByName: "Clerk",
    reviewedByName: null,
    reviewedAt: null,
    reviewRemarks: null,
    createdAt: day("2026-11-18"),
    ...fixture.request,
  };
  const repository: StudentLeaveRepository = {
    findStudent: async () => current,
    findStudents: async () => (current ? [current] : []),
    searchStudents: async () => (current ? [current] : []),
    listSections: async () => [
      {
        id: "sec-a",
        name: "A",
        classId: "c12",
        className: "Class 12",
        classOrder: 12,
        academicYearId: "y26",
        academicYearName: "2026",
        isCurrentYear: true,
      },
    ],
    listSectionStudents: async () => (current ? [current] : []),
    findSectionBranch: async (sectionId) => (sectionId === "sec-a" ? mugdaId : otherBranch),
    listRequests: async () => [request],
    findRequest: async () => request,
    countOverlapping: async () => fixture.overlapping ?? 0,
    createRequest: async (data) => {
      created.push(data);
      return { ...request, days: data.days };
    },
    review: async (_id, review) => ({
      ...request,
      status: review.status,
      reviewRemarks: review.reviewRemarks,
    }),
  };
  const access: AccessScope = {
    scopeFor: async () => fixture.scope ?? { kind: "assigned", branchIds: [mugdaId] },
    permissionsAt: async () => new Set(),
  };
  const service = createStudentLeaveService({
    repository,
    access,
    holidayRules: async () => fixture.rules ?? [],
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, created, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const application = (overrides: Record<string, unknown> = {}) => ({
  studentId: student.id,
  fromDate: day("2026-11-22"),
  toDate: day("2026-11-23"),
  reason: "Fever",
  requestedBy: "Father, by phone",
  ...overrides,
});

describe("recording student leave", () => {
  it("counts school days only (Friday and the students' holiday excluded)", async () => {
    const { service, created, events } = createService({ rules: [studentBreak] });
    const result = await service.createRequest(
      actorId,
      mugdaId,
      application({ fromDate: day("2026-11-09"), toDate: day("2026-11-15") }),
      context,
    );
    assert.equal(created[0]?.days, 5);
    assert.equal(created[0]?.requestedBy, "Father, by phone");
    assert.equal(result.student?.className, "Class 12");
    assert.equal(events[0]?.action, "STUDENT_LEAVE_REQUESTED");
  });

  it("previews the school days", async () => {
    const { service } = createService({ rules: [studentBreak] });
    const preview = await service.previewDays(
      mugdaId,
      student.id,
      day("2026-11-10"),
      day("2026-11-13"),
    );
    assert.deepEqual(preview, {
      days: 2,
      calendarDays: 4,
      workingDates: ["2026-11-10", "2026-11-12"],
    });
  });

  it("hides a student from another branch", async () => {
    const { service } = createService({ student: { ...student, branchId: otherBranch } });
    await assert.rejects(
      () => service.createRequest(actorId, mugdaId, application(), context),
      hasCode("STUDENT_LEAVE_STUDENT_NOT_FOUND"),
    );
  });

  it("refuses an inactive or unenrolled student", async () => {
    for (const changed of [{ status: "INACTIVE" }, { className: null }]) {
      const { service } = createService({ student: { ...student, ...changed } });
      await assert.rejects(
        () => service.createRequest(actorId, mugdaId, application(), context),
        hasCode("STUDENT_LEAVE_STUDENT_INACTIVE"),
      );
    }
  });

  it("refuses overlap and dates that are all holidays", async () => {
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
          application({ fromDate: day("2026-11-13"), toDate: day("2026-11-13") }),
          context,
        ),
      hasCode("LEAVE_NO_WORKING_DAYS"),
    );
  });
});

describe("reviewing and cancelling student leave", () => {
  it("approves a pending application", async () => {
    const { service, events } = createService();
    const result = await service.reviewRequest(actorId, mugdaId, "sl-1", "APPROVED", null, context);
    assert.equal(result.status, "APPROVED");
    assert.equal(events[0]?.action, "STUDENT_LEAVE_APPROVED");
  });

  it("needs remarks to reject, and only reviews pending applications", async () => {
    await assert.rejects(
      () =>
        createService().service.reviewRequest(actorId, mugdaId, "sl-1", "REJECTED", null, context),
      hasCode("LEAVE_REMARKS_REQUIRED"),
    );
    await assert.rejects(
      () =>
        createService({ request: { status: "CANCELLED" } }).service.reviewRequest(
          actorId,
          mugdaId,
          "sl-1",
          "APPROVED",
          null,
          context,
        ),
      hasCode("LEAVE_NOT_PENDING"),
    );
  });

  it("hides an application from another branch", async () => {
    await assert.rejects(
      () =>
        createService({ request: { branchId: otherBranch } }).service.reviewRequest(
          actorId,
          mugdaId,
          "sl-1",
          "APPROVED",
          null,
          context,
        ),
      hasCode("LEAVE_REQUEST_NOT_FOUND"),
    );
  });

  it("withdraws pending leave; cancelling approved leave needs approve rights and a reason", async () => {
    const pending = await createService().service.cancelRequest(
      actorId,
      mugdaId,
      "sl-1",
      null,
      context,
    );
    assert.equal(pending.status, "CANCELLED");
    await assert.rejects(
      () =>
        createService({
          request: { status: "APPROVED" },
          scope: { kind: "assigned", branchIds: [] },
        }).service.cancelRequest(actorId, mugdaId, "sl-1", "Came to school", context),
      hasCode("LEAVE_CANCEL_FORBIDDEN"),
    );
    await assert.rejects(
      () =>
        createService({ request: { status: "APPROVED" } }).service.cancelRequest(
          actorId,
          mugdaId,
          "sl-1",
          null,
          context,
        ),
      hasCode("LEAVE_REMARKS_REQUIRED"),
    );
    await assert.rejects(
      () =>
        createService({ request: { status: "REJECTED" } }).service.cancelRequest(
          actorId,
          mugdaId,
          "sl-1",
          "x",
          context,
        ),
      hasCode("LEAVE_NOT_CANCELLABLE"),
    );
  });
});

describe("class and section picker", () => {
  it("lists sections without internal ordering fields", async () => {
    const [section] = await createService().service.listSections(mugdaId);
    assert.equal(section?.className, "Class 12");
    assert.equal(section?.isCurrentYear, true);
    assert.equal(section && "classOrder" in section, false);
  });

  it("lists a section's students and hides another branch's section", async () => {
    const { service } = createService();
    const [first] = await service.listSectionStudents(mugdaId, "sec-a");
    assert.equal(first?.rollNumber, "112");
    await assert.rejects(
      () => service.listSectionStudents(mugdaId, "sec-other"),
      hasCode("SECTION_NOT_FOUND"),
    );
  });
});

describe("listing", () => {
  it("joins student class and section to applications", async () => {
    const { service } = createService();
    const [first] = await service.listRequests(mugdaId, { year: 2026 });
    assert.equal(first?.student?.fullName, "Hossain Ahmed");
    assert.equal(first?.student?.sectionName, "A");
    assert.equal(first?.fromDate, "2026-11-22");
  });
});
