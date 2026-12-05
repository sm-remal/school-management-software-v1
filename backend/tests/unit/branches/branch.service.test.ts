import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { createBranchService } from "../../../src/modules/branches/branch.service";
import type {
  BranchRecord,
  BranchRepository,
} from "../../../src/modules/branches/branch.interface";
import type { PersistedAuditEvent } from "../../../src/modules/audit-logs/audit-log.interface";

const organizationId = "f4d944b6-c019-4a73-8d15-6516fa8ae8bb";
const branchId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const otherBranchId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const actorId = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";

const createBranchRecord = (overrides: Partial<BranchRecord> = {}): BranchRecord => ({
  id: branchId,
  organizationId,
  code: "MUGDA",
  name: "Mugda Campus",
  email: "mugda@example.test",
  phone: null,
  address: null,
  city: "Dhaka",
  isHeadOffice: false,
  status: "ACTIVE",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  ...overrides,
});

const createRepository = (initialBranch: BranchRecord | null = createBranchRecord()) => {
  let branch = initialBranch;
  const calls: string[] = [];

  const repository: BranchRepository = {
    findMany: async (_scope, _filters) => (branch ? [branch] : []),
    findById: async (id) => (branch?.id === id ? branch : null),
    findByCode: async (code) => (branch?.code === code ? branch : null),
    findSingleOrganizationId: async () => organizationId,
    create: async (inputOrganizationId, input) => {
      calls.push(`create:${inputOrganizationId}`);
      branch = createBranchRecord({
        organizationId: inputOrganizationId,
        code: input.code,
        name: input.name,
        email: input.email ?? null,
        phone: input.phone ?? null,
        address: input.address ?? null,
        city: input.city ?? null,
      });
      return branch;
    },
    update: async (id, input) => {
      assert.equal(id, branchId);
      assert.ok(branch);
      const currentBranch = branch;
      const changes =
        "status" in input
          ? { status: input.status }
          : {
              ...(input.name === undefined ? {} : { name: input.name }),
              ...(input.email === undefined ? {} : { email: input.email }),
              ...(input.phone === undefined ? {} : { phone: input.phone }),
              ...(input.address === undefined ? {} : { address: input.address }),
              ...(input.city === undefined ? {} : { city: input.city }),
            };
      branch = {
        ...currentBranch,
        ...changes,
        updatedAt: new Date("2026-01-02T00:00:00.000Z"),
      };
      return branch;
    },
  };

  return { calls, repository };
};

const auditContext = {
  actorId,
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};

describe("branch service", () => {
  it("filters branch details defensively by the server-derived assigned scope", async () => {
    const { repository } = createRepository();
    const service = createBranchService({ repository });

    await assert.rejects(
      () => service.getBranch(branchId, { kind: "assigned", branchIds: [otherBranchId] }),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "BRANCH_NOT_FOUND",
    );
  });

  it("rejects duplicate branch codes before creating a new branch", async () => {
    const { calls, repository } = createRepository();
    const service = createBranchService({ repository });

    await assert.rejects(
      () => service.createBranch({ code: "MUGDA", name: "Another Mugda" }, auditContext),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "BRANCH_CODE_EXISTS",
    );
    assert.deepEqual(calls, []);
  });

  it("creates a branch under the configured organization and records an audit event", async () => {
    const { calls, repository } = createRepository(null);
    const auditEvents: PersistedAuditEvent[] = [];
    const service = createBranchService({
      repository,
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });

    const branch = await service.createBranch(
      { code: "FUTURE", name: "Future Campus", city: "Dhaka" },
      auditContext,
    );

    assert.equal(branch.organizationId, organizationId);
    assert.equal(branch.code, "FUTURE");
    assert.deepEqual(calls, [`create:${organizationId}`]);
    assert.equal(auditEvents.length, 1);
    assert.equal(auditEvents[0]?.action, "BRANCH_CREATED");
    assert.equal(auditEvents[0]?.branchId, branchId);
    assert.equal(auditEvents[0]?.afterData?.code, "FUTURE");
  });

  it("records before and after values when branch contact details change", async () => {
    const { repository } = createRepository();
    const auditEvents: PersistedAuditEvent[] = [];
    const service = createBranchService({
      repository,
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });

    const branch = await service.updateBranch(branchId, { phone: "01700000000" }, auditContext);

    assert.equal(branch.phone, "01700000000");
    assert.equal(auditEvents[0]?.action, "BRANCH_UPDATED");
    assert.equal(auditEvents[0]?.beforeData?.phone, null);
    assert.equal(auditEvents[0]?.afterData?.phone, "01700000000");
  });
});
