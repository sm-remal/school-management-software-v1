import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { createAcademicYearService } from "../../../src/modules/academic-setup/academic-year.service";
import type {
  AcademicYearRecord,
  AcademicYearRepository,
} from "../../../src/modules/academic-setup/academic-year.interface";
import type { PersistedAuditEvent } from "../../../src/modules/audit-logs/audit-log.interface";

const branchId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const otherBranchId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const academicYearId = "c8620705-e831-4b2e-b2de-092877cee0c5";

const createYear = (overrides: Partial<AcademicYearRecord> = {}): AcademicYearRecord => ({
  id: academicYearId,
  branchId,
  name: "2026",
  startDate: new Date("2026-01-01T00:00:00.000Z"),
  endDate: new Date("2026-12-31T00:00:00.000Z"),
  isCurrent: false,
  status: "ACTIVE",
  ...overrides,
});

const createRepository = (initial: AcademicYearRecord | null = createYear()) => {
  let year = initial;
  const repository: AcademicYearRepository = {
    findMany: async () => (year ? [year] : []),
    findById: async (id) => (year?.id === id ? year : null),
    findByBranchAndName: async (candidateBranchId, name) =>
      year?.branchId === candidateBranchId && year.name === name ? year : null,
    create: async (input) => {
      year = createYear(input);
      return year;
    },
    update: async (_id, input) => {
      assert.ok(year);
      const currentYear = year;
      year = {
        ...currentYear,
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.startDate === undefined ? {} : { startDate: input.startDate }),
        ...(input.endDate === undefined ? {} : { endDate: input.endDate }),
      };
      return year;
    },
    activate: async () => {
      assert.ok(year);
      year = { ...year, status: "ACTIVE" };
      return year;
    },
    deactivate: async () => {
      assert.ok(year);
      year = { ...year, isCurrent: false, status: "INACTIVE" };
      return year;
    },
    setCurrent: async () => {
      assert.ok(year);
      year = { ...year, isCurrent: true };
      return year;
    },
  };
  return repository;
};

const auditContext = { actorId: "actor-1", requestId: null, ipAddress: null, userAgent: null };

describe("academic-year service", () => {
  it("does not expose a year from another branch", async () => {
    const service = createAcademicYearService({ repository: createRepository() });

    await assert.rejects(
      () => service.getForBranch(academicYearId, otherBranchId),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ACADEMIC_YEAR_NOT_FOUND",
    );
  });

  it("refuses to set an inactive academic year as current", async () => {
    const service = createAcademicYearService({
      repository: createRepository(createYear({ status: "INACTIVE" })),
    });

    await assert.rejects(
      () => service.setCurrentAcademicYear(academicYearId, branchId, auditContext),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ACADEMIC_YEAR_INACTIVE",
    );
  });

  it("validates a partial update against the stored date range", async () => {
    const service = createAcademicYearService({ repository: createRepository() });

    await assert.rejects(
      () =>
        service.updateAcademicYear(
          academicYearId,
          branchId,
          { endDate: new Date("2025-12-31T00:00:00.000Z") },
          auditContext,
        ),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ACADEMIC_YEAR_DATE_RANGE_INVALID",
    );
  });

  it("audits current-year changes", async () => {
    const auditEvents: PersistedAuditEvent[] = [];
    const service = createAcademicYearService({
      repository: createRepository(),
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });

    const year = await service.setCurrentAcademicYear(academicYearId, branchId, auditContext);

    assert.equal(year.isCurrent, true);
    assert.equal(auditEvents[0]?.action, "ACADEMIC_YEAR_SET_CURRENT");
    assert.equal(auditEvents[0]?.beforeData?.isCurrent, false);
    assert.equal(auditEvents[0]?.afterData?.isCurrent, true);
  });
});
