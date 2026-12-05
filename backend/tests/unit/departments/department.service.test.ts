import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { createDepartmentService } from "../../../src/modules/departments/department.service";
import type {
  DepartmentRecord,
  DepartmentRepository,
} from "../../../src/modules/departments/department.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const departmentId = "fc720b1a-bb59-4b34-8eaf-aa86d04edcf3";
const context = {
  actorId: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};
const record = (overrides: Partial<DepartmentRecord> = {}): DepartmentRecord => ({
  id: departmentId,
  branchId: mugdaId,
  name: "Administration",
  status: "ACTIVE",
  ...overrides,
});

const createRepository = (initial: DepartmentRecord | null = record()) => {
  let item = initial;
  const repository: DepartmentRepository = {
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
const assertItem = (item: DepartmentRecord | null): DepartmentRecord => {
  assert.ok(item);
  return item;
};

describe("department service", () => {
  it("does not disclose a department from another branch", async () => {
    const service = createDepartmentService({ repository: createRepository() });
    await assert.rejects(
      () => service.getForBranch(departmentId, narayanganjId),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "DEPARTMENT_NOT_FOUND",
    );
  });

  it("rejects duplicate names inside the same branch", async () => {
    const service = createDepartmentService({ repository: createRepository() });
    await assert.rejects(
      () => service.createDepartment({ branchId: mugdaId, name: "Administration" }, context),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "DEPARTMENT_NAME_EXISTS",
    );
  });

  it("creates and audits a branch-owned department", async () => {
    const auditEvents: PersistedAuditEvent[] = [];
    const service = createDepartmentService({
      repository: createRepository(null),
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });
    const department = await service.createDepartment(
      { branchId: mugdaId, name: "Human Resources" },
      context,
    );
    assert.equal(department.branchId, mugdaId);
    assert.equal(auditEvents[0]?.action, "DEPARTMENT_CREATED");
    assert.equal(auditEvents[0]?.module, "employees");
    assert.equal(auditEvents[0]?.branchId, mugdaId);
  });

  it("records before and after values when deactivated", async () => {
    const auditEvents: PersistedAuditEvent[] = [];
    const service = createDepartmentService({
      repository: createRepository(),
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });
    const department = await service.setDepartmentStatus(
      departmentId,
      mugdaId,
      "INACTIVE",
      context,
    );
    assert.equal(department.status, "INACTIVE");
    assert.equal(auditEvents[0]?.action, "DEPARTMENT_DEACTIVATED");
    assert.equal(auditEvents[0]?.beforeData?.status, "ACTIVE");
    assert.equal(auditEvents[0]?.afterData?.status, "INACTIVE");
  });
});
