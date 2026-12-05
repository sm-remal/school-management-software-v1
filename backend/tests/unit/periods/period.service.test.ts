import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { Prisma } from "../../../generated/prisma/client";
import type {
  PeriodCreateData,
  PeriodRecord,
  PeriodRepository,
} from "../../../src/modules/periods/period.interface";
import { createPeriodService } from "../../../src/modules/periods/period.service";
import {
  createPeriodSchema,
  updatePeriodSchema,
} from "../../../src/modules/periods/period.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const periodId = "7cd3a1b2-1111-4c2d-8e3f-0a1b2c3d4e5f";

const context = {
  actorId: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};

const record = (overrides: Partial<PeriodRecord> = {}): PeriodRecord => ({
  id: periodId,
  branchId: mugdaId,
  name: "1st period",
  periodNo: 1,
  startTime: "08:00",
  endTime: "08:45",
  isBreak: false,
  ...overrides,
});

const uniqueError = () =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "test",
  });

type Fixture = Readonly<{
  existing?: PeriodRecord | null;
  routines?: number;
  duplicate?: boolean;
}>;

const createService = (fixture: Fixture = {}) => {
  const created: PeriodCreateData[] = [];
  const deleted: string[] = [];
  const events: PersistedAuditEvent[] = [];
  let current = fixture.existing === undefined ? record() : fixture.existing;
  const repository: PeriodRepository = {
    findMany: async () => (current ? [current] : []),
    findById: async (id) => (current?.id === id ? current : null),
    countRoutines: async () => fixture.routines ?? 0,
    create: async (data) => {
      if (fixture.duplicate) throw uniqueError();
      created.push(data);
      return { id: periodId, ...data };
    },
    update: async (_id, data) => {
      if (fixture.duplicate) throw uniqueError();
      current = { ...(current ?? record()), ...data };
      return current;
    },
    delete: async (id) => {
      deleted.push(id);
    },
  };
  const service = createPeriodService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, created, deleted, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const input = {
  branchId: mugdaId,
  name: "1st period",
  periodNo: 1,
  startTime: "08:00",
  endTime: "08:45",
};

describe("period service", () => {
  it("creates a class period by default and audits it", async () => {
    const { service, created, events } = createService();
    const period = await service.createPeriod(input, context);

    assert.equal(period.isBreak, false);
    assert.equal(created[0]?.branchId, mugdaId);
    assert.equal(events[0]?.action, "PERIOD_CREATED");
  });

  it("rejects a duplicate period number", async () => {
    const { service } = createService({ duplicate: true });
    await assert.rejects(
      () => service.createPeriod(input, context),
      hasCode("PERIOD_NUMBER_EXISTS"),
    );
  });

  it("checks a partial time update against the stored value", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.updatePeriod(periodId, mugdaId, { startTime: "09:00" }, context),
      hasCode("PERIOD_TIME_RANGE_INVALID"),
    );
  });

  it("hides periods from another branch", async () => {
    const { service } = createService({ existing: record({ branchId: narayanganjId }) });
    await assert.rejects(
      () => service.updatePeriod(periodId, mugdaId, { name: "First" }, context),
      hasCode("PERIOD_NOT_FOUND"),
    );
  });

  it("does not turn a period used by routines into a break", async () => {
    const { service } = createService({ routines: 3 });
    await assert.rejects(
      () => service.updatePeriod(periodId, mugdaId, { isBreak: true }, context),
      hasCode("PERIOD_IN_USE"),
    );
  });

  it("deletes an unused period and audits it", async () => {
    const { service, deleted, events } = createService();
    await service.deletePeriod(periodId, mugdaId, context);

    assert.deepEqual(deleted, [periodId]);
    assert.equal(events[0]?.action, "PERIOD_DELETED");
  });

  it("keeps a period that is used by routines", async () => {
    const { service, deleted } = createService({ routines: 1 });
    await assert.rejects(
      () => service.deletePeriod(periodId, mugdaId, context),
      hasCode("PERIOD_IN_USE"),
    );
    assert.deepEqual(deleted, []);
  });

  it("validates 24-hour times and their order", () => {
    const body = { name: "P1", periodNo: 1, startTime: "08:00", endTime: "08:45" };
    assert.equal(createPeriodSchema.body.safeParse(body).success, true);
    assert.equal(createPeriodSchema.body.safeParse({ ...body, startTime: "8:00" }).success, false);
    assert.equal(createPeriodSchema.body.safeParse({ ...body, endTime: "07:00" }).success, false);
    assert.equal(updatePeriodSchema.body.safeParse({}).success, false);
  });
});
