import assert from "node:assert/strict";
import { beforeEach, describe, it, vi } from "vitest";

const userRoleFindMany = vi.fn();
const userBranchFindMany = vi.fn();

vi.mock("../../../src/lib/prisma", () => ({
  prisma: {
    userRole: { findMany: userRoleFindMany },
    userBranch: { findMany: userBranchFindMany },
  },
}));

const { prismaBranchAccessRepository } = await import(
  "../../../src/modules/roles-permissions/branch-access.repository"
);

const userId = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";

describe("prisma branch access repository", () => {
  beforeEach(() => {
    userRoleFindMany.mockReset();
    userBranchFindMany.mockReset();
  });

  it("limits branch-scoped grants to active branch assignments", async () => {
    userRoleFindMany.mockResolvedValue([{ branchId: mugdaId }]);
    userBranchFindMany.mockResolvedValue([{ branchId: mugdaId }]);

    const scope = await prismaBranchAccessRepository.findBranchScope(userId, "employees.read");

    assert.deepEqual(scope, { kind: "assigned", branchIds: [mugdaId] });
    const where = userBranchFindMany.mock.calls[0]?.[0]?.where;
    assert.deepEqual(where.branch, { status: "ACTIVE" });
    assert.deepEqual(where.branchId, { in: [mugdaId] });
  });

  it("returns no branches when the only assigned branch is inactive", async () => {
    userRoleFindMany.mockResolvedValue([{ branchId: mugdaId }]);
    userBranchFindMany.mockResolvedValue([]);

    const scope = await prismaBranchAccessRepository.findBranchScope(userId, "employees.read");

    assert.deepEqual(scope, { kind: "assigned", branchIds: [] });
  });

  it("keeps organization-wide scope for a global grant without a branch lookup", async () => {
    userRoleFindMany.mockResolvedValue([{ branchId: null }]);

    const scope = await prismaBranchAccessRepository.findBranchScope(userId, "branches.update");

    assert.deepEqual(scope, { kind: "all", branchIds: [] });
    assert.equal(userBranchFindMany.mock.calls.length, 0);
  });
});
