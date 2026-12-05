import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/transfers/transfer.controller";
import type {
  CertificateRow,
  TransferBranch,
  TransferRepository,
  TransferRow,
  TransferStudent,
} from "../../../src/modules/transfers/transfer.interface";
import router from "../../../src/modules/transfers/transfer.routes";
import { createTransferService } from "../../../src/modules/transfers/transfer.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;
const allowed = { reason: null, allowed: false };

const branch = (id: string, name: string): TransferBranch => ({
  id,
  code: id.toUpperCase(),
  name,
  address: "Dhaka",
  phone: null,
  status: "ACTIVE",
  organizationName: "School Management System",
});

const student = (id: string, overrides: Partial<TransferStudent> = {}): TransferStudent => ({
  id,
  branchId: "b1",
  studentNumber: id.toUpperCase(),
  admissionNo: id.toUpperCase(),
  admissionDate: d("2025-01-05"),
  fullName: `Student ${id}`,
  fullNameBn: null,
  dateOfBirth: d("2015-03-01"),
  status: "ACTIVE",
  fatherName: "Father",
  motherName: "Mother",
  enrollment: {
    id: `en-${id}`,
    status: "ACTIVE",
    academicYearId: "y1",
    academicYearName: "2027",
    className: "Class 5",
    sectionName: "A",
    rollNumber: "7",
    startDate: d("2027-01-01"),
  },
  ...overrides,
});

const harness = (dues: Record<string, number> = {}) => {
  const state = {
    branches: [branch("b1", "Mugda"), branch("b2", "Banasree")],
    students: [
      student("s1"),
      student("s2"),
      student("s3", { status: "LEFT", enrollment: null }),
    ] as TransferStudent[],
    transfers: [] as TransferRow[],
    certificates: [] as (CertificateRow & {
      kind: string;
      enrollmentId?: string;
      transferId?: string;
    })[],
    completed: [] as string[],
    serial: 0,
  };
  const events: PersistedAuditEvent[] = [];
  const setEnrollment = (studentId: string, status: string) => {
    state.students = state.students.map((row) =>
      row.id === studentId && row.enrollment
        ? { ...row, enrollment: { ...row.enrollment, status } }
        : row,
    );
  };
  const issue = (
    data: Parameters<TransferRepository["approveTransfer"]>[1],
    extra: Record<string, string>,
  ) => {
    state.serial += 1;
    const id = `tc${state.serial}`;
    state.certificates.push({
      id,
      branchId: data.branchId,
      documentNo: `TC-${data.year}-${String(state.serial).padStart(4, "0")}`,
      studentId: data.studentId,
      issueDate: d("2027-04-20"),
      issuerName: "Admin",
      printCount: 0,
      cancelledAt: null,
      cancellationReason: null,
      snapshot: {
        ...data.snapshot,
        documentNo: `TC-${data.year}-${String(state.serial).padStart(4, "0")}`,
      },
      kind: data.snapshot.kind,
      ...extra,
    });
    return id;
  };
  const repository: TransferRepository = {
    findBranch: async (id) => state.branches.find((row) => row.id === id) ?? null,
    otherBranches: async (id) =>
      state.branches.filter((row) => row.id !== id).map((row) => ({ id: row.id, name: row.name })),
    findStudent: async (id) => state.students.find((row) => row.id === id) ?? null,
    openTransfer: async (studentId) =>
      state.transfers.find(
        (row) => row.studentId === studentId && ["REQUESTED", "APPROVED"].includes(row.status),
      ) ?? null,
    issueLeavingTc: async (data) => {
      setEnrollment(data.studentId, "WITHDRAWN");
      state.students = state.students.map((row) =>
        row.id === data.studentId ? { ...row, status: "LEFT" } : row,
      );
      return issue(data, { enrollmentId: data.enrollmentId });
    },
    createTransfer: async (data) => {
      const id = `t${state.transfers.length + 1}`;
      const owner = state.students.find((row) => row.id === data.studentId) as TransferStudent;
      state.transfers.push({
        id,
        studentId: data.studentId,
        studentNumber: owner.studentNumber,
        fullName: owner.fullName,
        fromBranchId: data.fromBranchId,
        fromBranchName: "Mugda",
        toBranchId: data.toBranchId,
        toBranchName: "Banasree",
        fromEnrollmentId: data.fromEnrollmentId,
        status: "REQUESTED",
        effectiveDate: data.effectiveDate,
        reason: data.reason,
        requestedAt: d("2027-04-20"),
        requestedByName: "Clerk",
        approvedAt: null,
        approvedByName: null,
        tcIssueId: null,
        tcNumber: null,
        completedAt: null,
        toStudentNumber: null,
        closedAt: null,
        closedByName: null,
        closedReason: null,
      });
      return id;
    },
    findTransfer: async (id) => state.transfers.find((row) => row.id === id) ?? null,
    listTransfers: async (branchId, direction) =>
      state.transfers.filter(
        (row) => (direction === "out" ? row.fromBranchId : row.toBranchId) === branchId,
      ),
    approveTransfer: async (transferId, tc) => {
      const transfer = state.transfers.find((row) => row.id === transferId);
      if (transfer?.status !== "REQUESTED") return null;
      setEnrollment(transfer.studentId, "TRANSFER_PENDING");
      const tcId = issue(tc, { transferId });
      const certificate = state.certificates.find((row) => row.id === tcId) as CertificateRow;
      state.transfers = state.transfers.map((row) =>
        row.id === transferId
          ? {
              ...row,
              status: "APPROVED",
              approvedAt: d("2027-04-20"),
              approvedByName: "Admin",
              tcIssueId: tcId,
              tcNumber: certificate.documentNo,
            }
          : row,
      );
      return tcId;
    },
    closeTransfer: async (transferId, data) => {
      const transfer = state.transfers.find((row) => row.id === transferId);
      if (!transfer) return false;
      if (transfer.status === "APPROVED") {
        setEnrollment(transfer.studentId, "ACTIVE");
        state.certificates = state.certificates.map((row) =>
          row.id === transfer.tcIssueId
            ? { ...row, cancelledAt: d("2027-04-21"), cancellationReason: data.reason }
            : row,
        );
      }
      state.transfers = state.transfers.map((row) =>
        row.id === transferId
          ? { ...row, status: data.status, closedAt: d("2027-04-21"), closedReason: data.reason }
          : row,
      );
      return true;
    },
    findPlace: async (data) => ({
      academicYear:
        data.academicYearId === "y2"
          ? {
              id: "y2",
              branchId: "b2",
              name: "2027",
              status: "ACTIVE",
              startDate: d("2027-01-01"),
              endDate: d("2027-12-31"),
            }
          : data.academicYearId === "y1"
            ? {
                id: "y1",
                branchId: "b1",
                name: "2027",
                status: "ACTIVE",
                startDate: d("2027-01-01"),
                endDate: d("2027-12-31"),
              }
            : null,
      class:
        data.classId === "c2"
          ? { id: "c2", branchId: "b2", name: "Class 5", status: "ACTIVE" }
          : null,
      section:
        data.sectionId === "sec2"
          ? { id: "sec2", classId: "c2", academicYearId: "y2", name: "A" }
          : data.sectionId
            ? { id: data.sectionId, classId: "other", academicYearId: "y2", name: "B" }
            : null,
    }),
    completeTransfer: async (transferId, plan) => {
      state.completed.push(`${transferId}:${plan.startDate.toISOString().slice(0, 10)}`);
      state.transfers = state.transfers.map((row) =>
        row.id === transferId
          ? {
              ...row,
              status: "COMPLETED",
              completedAt: d("2027-05-01"),
              toStudentNumber: "B2-27-0001",
            }
          : row,
      );
      return "B2-27-0001";
    },
    listCertificates: async (branchId) =>
      state.certificates.filter((row) => row.branchId === branchId),
    findCertificate: async (id) => state.certificates.find((row) => row.id === id) ?? null,
    markPrinted: async (id) => {
      state.certificates = state.certificates.map((row) =>
        row.id === id ? { ...row, printCount: row.printCount + 1 } : row,
      );
      return (state.certificates.find((row) => row.id === id) as CertificateRow).printCount;
    },
    cancelLeavingTc: async (id, reason) => {
      const row = state.certificates.find((entry) => entry.id === id);
      if (!row) return false;
      setEnrollment(row.studentId, "ACTIVE");
      state.students = state.students.map((entry) =>
        entry.id === row.studentId ? { ...entry, status: "ACTIVE" } : entry,
      );
      state.certificates = state.certificates.map((entry) =>
        entry.id === id
          ? { ...entry, cancelledAt: d("2027-04-22"), cancellationReason: reason }
          : entry,
      );
      return true;
    },
  };
  const service = createTransferService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => "2027-04-20",
    duesOf: async (_branchId, studentId) => dues[studentId] ?? 0,
  });
  return { service, state, events };
};

const leaving = {
  studentId: "s1",
  leavingDate: "2027-04-15",
  reason: "Moving abroad",
  conduct: "",
  duesWaiverReason: null,
};

describe("leaving TC", () => {
  it("issues a TC, makes the student LEFT, and can be undone", async () => {
    const { service, state, events } = harness();
    const tc = await service.issueLeaving("b1", leaving, allowed, context);
    assert.equal(tc.documentNo, "TC-2027-0001");
    assert.equal(tc.kind, "LEAVING");
    assert.deepEqual(
      [
        tc.snapshot.fullName,
        tc.snapshot.fatherName,
        tc.snapshot.className,
        tc.snapshot.leavingDate,
        tc.snapshot.conduct,
      ],
      ["Student s1", "Father", "Class 5", "2027-04-15", "Good"],
    );
    assert.equal(state.students.find((row) => row.id === "s1")?.status, "LEFT");
    assert.deepEqual(
      events.map((event) => event.action),
      ["TC_ISSUED", "STUDENT_LEFT"],
    );

    // First print is the original, a second one a duplicate.
    assert.equal((await service.print("b1", tc.id, context)).duplicate, false);
    assert.equal((await service.print("b1", tc.id, context)).duplicate, true);
    assert.equal(events.at(-1)?.action, "TC_REPRINTED");

    const cancelled = await service.cancelCertificate("b1", tc.id, "Issued by mistake", context);
    assert.equal(cancelled.cancelled?.reason, "Issued by mistake");
    assert.equal(state.students.find((row) => row.id === "s1")?.status, "ACTIVE");
    await assert.rejects(service.print("b1", tc.id, context), hasCode("TC_CANCELLED"));
  });

  it("refuses unpaid fees unless waived by fees.approve, and bad dates or students", async () => {
    const { service, events } = harness({ s1: 1500 });
    await assert.rejects(
      service.issueLeaving("b1", leaving, allowed, context),
      hasCode("TC_DUES_UNPAID"),
    );
    await assert.rejects(
      service.issueLeaving("b1", leaving, { reason: "Poor family", allowed: false }, context),
      hasCode("TC_DUES_WAIVER_FORBIDDEN"),
    );
    await assert.rejects(
      service.issueLeaving(
        "b1",
        { ...leaving, leavingDate: "2027-04-21" },
        { reason: "Poor family", allowed: true },
        context,
      ),
      hasCode("TC_DATE_INVALID"),
    );
    await assert.rejects(
      service.issueLeaving(
        "b1",
        { ...leaving, leavingDate: "2026-12-31" },
        { reason: "Poor family", allowed: true },
        context,
      ),
      hasCode("TC_DATE_INVALID"),
    );
    await assert.rejects(
      service.issueLeaving("b1", { ...leaving, studentId: "s3" }, allowed, context),
      hasCode("TRANSFER_STUDENT_NOT_ACTIVE"),
    );
    await assert.rejects(
      service.issueLeaving("b2", leaving, allowed, context),
      hasCode("STUDENT_NOT_FOUND"),
    );
    const tc = await service.issueLeaving(
      "b1",
      leaving,
      { reason: "Poor family", allowed: true },
      context,
    );
    assert.equal(tc.documentNo, "TC-2027-0001");
    assert.equal(events[0]?.action, "TC_DUES_WAIVED");
  });
});

describe("transfer between branches", () => {
  const requestInput = {
    studentId: "s2",
    toBranchId: "b2",
    effectiveDate: "2027-05-01",
    reason: "Family moved",
  };

  it("requests, approves with a TC, and the new branch accepts", async () => {
    const { service, state, events } = harness();
    await assert.rejects(
      service.request("b1", { ...requestInput, toBranchId: "b1" }, context),
      hasCode("TRANSFER_SAME_BRANCH"),
    );
    const requested = await service.request("b1", requestInput, context);
    assert.equal(requested.status, "REQUESTED");
    await assert.rejects(
      service.request("b1", requestInput, context),
      hasCode("TRANSFER_ALREADY_OPEN"),
    );
    await assert.rejects(
      service.issueLeaving("b1", { ...leaving, studentId: "s2" }, allowed, context),
      hasCode("TRANSFER_ALREADY_OPEN"),
    );

    const approved = await service.approve(
      "b1",
      requested.id,
      { conduct: "Very good", duesWaiverReason: null },
      allowed,
      context,
    );
    assert.equal(approved.status, "APPROVED");
    assert.equal(approved.tc?.documentNo, "TC-2027-0001");
    assert.equal(
      state.students.find((row) => row.id === "s2")?.enrollment?.status,
      "TRANSFER_PENDING",
    );
    const tc = state.certificates[0];
    assert.deepEqual(
      [tc?.snapshot.kind, tc?.snapshot.toBranchName, tc?.snapshot.conduct],
      ["TRANSFER", "Banasree", "Very good"],
    );
    await assert.rejects(
      service.cancelCertificate("b1", tc?.id ?? "", "Wrong", context),
      hasCode("TC_IS_TRANSFER"),
    );

    // Only the new branch accepts, into its own year, class and section.
    await assert.rejects(
      service.accept(
        "b1",
        requested.id,
        { academicYearId: "y1", classId: "c2", sectionId: null, rollNumber: null },
        context,
      ),
      hasCode("TRANSFER_NOT_FOUND"),
    );
    await assert.rejects(
      service.accept(
        "b2",
        requested.id,
        { academicYearId: "y1", classId: "c2", sectionId: null, rollNumber: null },
        context,
      ),
      hasCode("TRANSFER_PLACE_INVALID"),
    );
    await assert.rejects(
      service.accept(
        "b2",
        requested.id,
        { academicYearId: "y2", classId: "c2", sectionId: "secX", rollNumber: null },
        context,
      ),
      hasCode("TRANSFER_PLACE_INVALID"),
    );
    const done = await service.accept(
      "b2",
      requested.id,
      { academicYearId: "y2", classId: "c2", sectionId: "sec2", rollNumber: " 12 " },
      context,
    );
    assert.equal(done.status, "COMPLETED");
    assert.equal(done.toStudentNumber, "B2-27-0001");
    assert.deepEqual(state.completed, ["t1:2027-05-01"]);
    assert.deepEqual(
      events.map((event) => event.action),
      ["TRANSFER_REQUESTED", "TRANSFER_APPROVED", "TC_ISSUED", "TRANSFER_COMPLETED"],
    );
    assert.equal(events.at(-1)?.branchId, "b2");
    assert.equal((await service.list("b2", "in")).length, 1);
  });

  it("is rejected by the new branch or cancelled by the old one, restoring the student", async () => {
    const { service, state, events } = harness();
    const first = await service.request("b1", requestInput, context);
    await service.approve(
      "b1",
      first.id,
      { conduct: "Good", duesWaiverReason: null },
      allowed,
      context,
    );
    const rejected = await service.reject("b2", first.id, "No seat in Class 5", context);
    assert.equal(rejected.status, "REJECTED");
    assert.equal(state.students.find((row) => row.id === "s2")?.enrollment?.status, "ACTIVE");
    assert.ok(state.certificates[0]?.cancelledAt);
    assert.equal(events.at(-1)?.action, "TRANSFER_REJECTED");
    await assert.rejects(
      service.reject("b2", first.id, "Again", context),
      hasCode("TRANSFER_WRONG_STATE"),
    );

    const second = await service.request("b1", requestInput, context);
    await assert.rejects(
      service.reject("b2", second.id, "Not yet approved", context),
      hasCode("TRANSFER_WRONG_STATE"),
    );
    assert.equal(
      (await service.cancel("b1", second.id, "Parents changed their mind", context)).status,
      "CANCELLED",
    );
    await assert.rejects(
      service.approve(
        "b1",
        second.id,
        { conduct: "Good", duesWaiverReason: null },
        allowed,
        context,
      ),
      hasCode("TRANSFER_WRONG_STATE"),
    );
  });

  it("checks a student before a TC", async () => {
    const { service } = harness({ s1: 250 });
    const check = await service.check("b1", "s1");
    assert.deepEqual(
      [check.student.className, check.dues, check.openTransfer],
      ["Class 5", 250, null],
    );
    assert.deepEqual(check.branches, [{ id: "b2", name: "Banasree" }]);
  });
});

describe("transfer routes", () => {
  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "GET /branches/:branchId/students/:studentId": "checkTransferStudent",
      "POST /branches/:branchId/leaving": "issueLeavingTc",
      "GET /branches/:branchId/transfers": "listTransfers",
      "POST /branches/:branchId/transfers": "requestTransfer",
      "POST /branches/:branchId/transfers/:transferId/approve": "approveTransfer",
      "POST /branches/:branchId/transfers/:transferId/cancel": "cancelTransfer",
      "POST /branches/:branchId/transfers/:transferId/reject": "rejectTransfer",
      "POST /branches/:branchId/transfers/:transferId/accept": "acceptTransfer",
      "GET /branches/:branchId/certificates": "listCertificates",
      "POST /branches/:branchId/certificates/:issueId/print": "printCertificate",
      "POST /branches/:branchId/certificates/:issueId/cancel": "cancelCertificate",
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
