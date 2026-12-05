import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  covers,
  type HolidayRule,
  holidayReasons,
  weekdayOf,
} from "../../../src/modules/holidays/holiday.calendar";
import type {
  HolidayRecord,
  HolidayRepository,
} from "../../../src/modules/holidays/holiday.interface";
import { createHolidayService } from "../../../src/modules/holidays/holiday.service";
import type { AccessScope } from "../../../src/modules/users/user.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const actorId = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const holidayId = "7cd3a1b2-1111-4c2d-8e3f-0a1b2c3d4e5f";
const context = { actorId, requestId: "r1", ipAddress: "127.0.0.1", userAgent: "Vitest" };

const rule = (overrides: Partial<HolidayRule> = {}): HolidayRule => ({
  id: holidayId,
  title: "Victory Day",
  startDate: day("2026-12-16"),
  endDate: day("2026-12-16"),
  isRecurring: false,
  appliesToStudents: true,
  appliesToTeachers: true,
  appliesToStaff: true,
  ...overrides,
});

describe("holiday calendar rules", () => {
  it("treats every Friday as a weekly holiday", () => {
    assert.equal(weekdayOf(day("2026-11-20")), "FRIDAY");
    assert.deepEqual(holidayReasons(day("2026-11-20"), [], "students"), [
      { type: "WEEKLY", weekday: "FRIDAY" },
    ]);
    assert.deepEqual(holidayReasons(day("2026-11-19"), [], "students"), []);
  });

  it("covers a one-off holiday's whole date range only", () => {
    const eid = rule({
      title: "Eid-ul-Fitr",
      startDate: day("2027-03-09"),
      endDate: day("2027-03-13"),
    });
    assert.equal(covers(eid, day("2027-03-09")), true);
    assert.equal(covers(eid, day("2027-03-13")), true);
    assert.equal(covers(eid, day("2027-03-14")), false);
    assert.equal(covers(eid, day("2028-03-10")), false);
  });

  it("repeats a recurring holiday every year from its first year", () => {
    const victory = rule({ isRecurring: true });
    assert.equal(covers(victory, day("2026-12-16")), true);
    assert.equal(covers(victory, day("2031-12-16")), true);
    assert.equal(covers(victory, day("2025-12-16")), false);
    assert.equal(covers(victory, day("2031-12-17")), false);
  });

  it("handles a recurring range over New Year", () => {
    const winter = rule({
      isRecurring: true,
      startDate: day("2026-12-30"),
      endDate: day("2027-01-02"),
    });
    assert.equal(covers(winter, day("2027-12-31")), true);
    assert.equal(covers(winter, day("2028-01-01")), true);
    assert.equal(covers(winter, day("2027-06-01")), false);
  });

  it("respects who a holiday applies to", () => {
    const staffOnly = rule({ appliesToStudents: false });
    assert.deepEqual(holidayReasons(day("2026-12-16"), [staffOnly], "students"), []);
    assert.equal(holidayReasons(day("2026-12-16"), [staffOnly], "staff").length, 1);
  });

  it("reports both reasons when a holiday falls on a Friday", () => {
    const friday = rule({
      startDate: day("2026-11-20"),
      endDate: day("2026-11-20"),
      title: "Special",
    });
    assert.equal(holidayReasons(day("2026-11-20"), [friday], "students").length, 2);
  });
});

const record = (overrides: Partial<HolidayRecord> = {}): HolidayRecord => ({
  ...rule(),
  description: null,
  status: "ACTIVE",
  createdAt: day("2026-11-01"),
  ...overrides,
});

const createService = (scope: "all" | "assigned" = "all") => {
  const calls: Record<string, unknown[]> = {};
  const events: PersistedAuditEvent[] = [];
  let current = record();
  const repository: HolidayRepository = {
    findForYear: async () => [current],
    findById: async (id) => (id === current.id ? current : null),
    findActiveCandidates: async () => (current.status === "ACTIVE" ? [current] : []),
    create: async (fields) => {
      calls.create = [fields];
      current = record({ ...fields });
      return current;
    },
    update: async (_id, fields) => {
      current = { ...current, ...fields };
      return current;
    },
    setStatus: async (_id, status) => {
      calls.setStatus = [status];
      current = { ...current, status };
      return current;
    },
  };
  const access: AccessScope = {
    scopeFor: async () =>
      scope === "all" ? { kind: "all", branchIds: [] } : { kind: "assigned", branchIds: ["b1"] },
    permissionsAt: async () => new Set(),
  };
  const service = createHolidayService({
    repository,
    access,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, calls, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const fields = {
  title: "Language Martyrs' Day",
  description: null,
  startDate: day("2027-02-21"),
  endDate: day("2027-02-21"),
  isRecurring: true,
  appliesToStudents: true,
  appliesToTeachers: true,
  appliesToStaff: true,
};

describe("holiday service", () => {
  it("adds an organization-wide holiday and audits it", async () => {
    const { service, events } = createService();
    const holiday = await service.createHoliday(actorId, fields, context);
    assert.equal(holiday.startDate, "2027-02-21");
    assert.equal(events[0]?.action, "HOLIDAY_CREATED");
  });

  it("only lets organization-wide administrators change the calendar", async () => {
    const { service, calls } = createService("assigned");
    await assert.rejects(
      () => service.createHoliday(actorId, fields, context),
      hasCode("CALENDAR_REQUIRES_ORGANIZATION_SCOPE"),
    );
    assert.equal(calls.create, undefined);
  });

  it("checks a partial date change against the stored dates", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.updateHoliday(actorId, holidayId, { endDate: day("2026-12-01") }, context),
      hasCode("HOLIDAY_DATE_RANGE_INVALID"),
    );
  });

  it("stops counting a deactivated holiday", async () => {
    const { service } = createService();
    assert.equal((await service.reasonsOn(day("2026-12-16"), "students")).length, 1);
    await service.setHolidayStatus(actorId, holidayId, "INACTIVE", context);
    assert.deepEqual(await service.reasonsOn(day("2026-12-16"), "students"), []);
  });

  it("lists the weekly holiday with the year's holidays", async () => {
    const { service } = createService();
    const result = await service.listHolidays(2026);
    assert.deepEqual(result.weeklyHolidays, ["FRIDAY"]);
    assert.equal(result.holidays.length, 1);
  });
});
