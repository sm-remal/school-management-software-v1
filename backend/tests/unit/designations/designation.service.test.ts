import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { createDesignationService } from "../../../src/modules/designations/designation.service";
import type {
  DesignationRecord,
  DesignationRepository,
} from "../../../src/modules/designations/designation.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const designationId = "fc720b1a-bb59-4b34-8eaf-aa86d04edcf3";
const context = {
  actorId: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};
const record = (overrides: Partial<DesignationRecord> = {}): DesignationRecord => ({
  id: designationId,
  branchId: mugdaId,
  name: "Assistant Teacher",
  status: "ACTIVE",
  ...overrides,
});

const createRepository = (initial: DesignationRecord | null = record()) => {
  let item = initial;
  const repository: DesignationRepository = {
    findMany: async (branchId, filters) =>
      item && item.branchId === branchId && (!filters.status || item.status === filters.status)
        ? [item]
        : [],
    findById: async (id) => (item?.id === id ? item : null),
    findByBranchAndName: async (branchId, name) =>
      item?.branchId === branchId && item.name === name ? item : null,
    create: async (input) => (item = record({ branchId: input.branchId, name: input.name })),
    update: async (_id, input) => (item = { ...assertItem(item), ...input }),
    setStatus: async (_id, status) => (item = { ...assertItem(item), status }),
  };
  return repository;
};
const assertItem = (item: DesignationRecord | null): DesignationRecord => {
  assert.ok(item);
  return item;
};

describe("designation service", () => {
  it("does not disclose a designation from another branch", async () => {
    const service = createDesignationService({ repository: createRepository() });
    await assert.rejects(
      () => service.getForBranch(designationId, narayanganjId),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "DESIGNATION_NOT_FOUND",
    );
  });

  it("rejects duplicate names inside the same branch", async () => {
    const service = createDesignationService({ repository: createRepository() });
    await assert.rejects(
      () => service.createDesignation({ branchId: mugdaId, name: "Assistant Teacher" }, context),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "DESIGNATION_NAME_EXISTS",
    );
  });

  it("creates and audits a branch-owned designation", async () => {
    const auditEvents: PersistedAuditEvent[] = [];
    const service = createDesignationService({
      repository: createRepository(null),
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });
    const designation = await service.createDesignation(
      { branchId: mugdaId, name: "Head Teacher" },
      context,
    );
    assert.equal(designation.branchId, mugdaId);
    assert.equal(auditEvents[0]?.action, "DESIGNATION_CREATED");
    assert.equal(auditEvents[0]?.module, "employees");
    assert.equal(auditEvents[0]?.branchId, mugdaId);
  });

  it("records before and after values when deactivated", async () => {
    const auditEvents: PersistedAuditEvent[] = [];
    const service = createDesignationService({
      repository: createRepository(),
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });
    const designation = await service.setDesignationStatus(
      designationId,
      mugdaId,
      "INACTIVE",
      context,
    );
    assert.equal(designation.status, "INACTIVE");
    assert.equal(auditEvents[0]?.action, "DESIGNATION_DEACTIVATED");
    assert.equal(auditEvents[0]?.beforeData?.status, "ACTIVE");
    assert.equal(auditEvents[0]?.afterData?.status, "INACTIVE");
  });
});
