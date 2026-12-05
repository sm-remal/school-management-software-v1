import { describe, expect, it } from "vitest";
import {
  type AuditLogRecord,
  actionLabel,
  defaultFilters,
  dhakaTime,
  dhakaToday,
  fieldChanges,
  moduleLabel,
  queryString,
  summary,
} from "./audit-log.types";

const record = (overrides: Partial<AuditLogRecord> = {}): AuditLogRecord => ({
  id: "a1",
  createdAt: "2026-12-01T10:45:51.837Z",
  branchId: null,
  branchName: null,
  actorId: null,
  actorName: null,
  action: "CERTIFICATE_CANCELLED",
  module: "students",
  entityType: "DocumentIssue",
  entityId: "x",
  outcome: "SUCCESS",
  requestId: null,
  ipAddress: null,
  userAgent: null,
  beforeData: null,
  afterData: { certificate: "STD-2026-0001", reason: "Wrong name", student: "MUGDA-26-0001", extra: 1 },
  ...overrides,
});

describe("audit log helpers", () => {
  it("names actions and modules in plain words", () => {
    expect(actionLabel("CERTIFICATE_CANCELLED")).toBe("Certificate cancelled");
    expect(moduleLabel("academic-setup")).toBe("Academic setup");
  });

  it("starts with the last seven Bangladesh days", () => {
    expect(dhakaToday(new Date("2026-12-01T19:00:00.000Z"))).toBe("2026-12-02");
    const filters = defaultFilters("2026-12-07");
    expect([filters.from, filters.to]).toEqual(["2026-12-01", "2026-12-07"]);
    expect(queryString({ ...filters, action: " fee " }, 2)).toBe(
      "page=2&pageSize=50&from=2026-12-01&to=2026-12-07&action=fee",
    );
  });

  it("shows Bangladesh time", () => {
    expect(dhakaTime("2026-12-01T10:45:51.837Z")).toContain("16:45:51");
  });

  it("summarises the first fields and marks changed ones", () => {
    expect(summary(record())).toBe("certificate: STD-2026-0001 · reason: Wrong name · student: MUGDA-26-0001");
    const changes = fieldChanges(
      record({
        beforeData: { status: "ACTIVE", name: "A", tags: ["x"] },
        afterData: { status: "INACTIVE", name: "A" },
      }),
    );
    expect(changes).toEqual([
      { field: "status", before: "ACTIVE", after: "INACTIVE", changed: true },
      { field: "name", before: "A", after: "A", changed: false },
      { field: "tags", before: '["x"]', after: "", changed: true },
    ]);
    expect(fieldChanges(record()).every((change) => !change.changed)).toBe(true);
  });
});
