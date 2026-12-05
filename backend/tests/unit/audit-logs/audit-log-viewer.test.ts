import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  AuditLogQuery,
  AuditLogReader,
  AuditLogRecord,
  PersistedAuditEvent,
} from "../../../src/modules/audit-logs/audit-log.interface";
import router from "../../../src/modules/audit-logs/audit-log.routes";
import {
  auditCsv,
  createAuditLogViewer,
  dhakaRange,
  isSensitiveField,
  prepareAuditEvent,
} from "../../../src/modules/audit-logs/audit-log.service";
import { listAuditLogsSchema } from "../../../src/modules/audit-logs/audit-log.validation";

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const filters = {
  from: "2026-12-01",
  to: "2026-12-01",
  branchId: null,
  module: null,
  action: null,
  actorId: null,
  entityId: null,
  requestId: null,
  page: 1,
  pageSize: 50,
} as const;

const mugda = "11111111-1111-4111-8111-111111111111";
const narayanganj = "22222222-2222-4222-8222-222222222222";

const record = (overrides: Partial<AuditLogRecord> = {}): AuditLogRecord => ({
  id: "a1",
  createdAt: "2026-12-02T10:45:51.000Z",
  branchId: mugda,
  branchName: "Mugda",
  actorId: "u1",
  actorName: "Admin",
  action: "STUDENT_UPDATED",
  module: "students",
  entityType: "Student",
  entityId: "s1",
  outcome: "SUCCESS",
  requestId: "r1",
  ipAddress: "::1",
  userAgent: null,
  beforeData: null,
  afterData: { studentNumber: "MUGDA-26-0001", note: 'said "hi", then left' },
  ...overrides,
});

const setup = (total = 0, items: readonly AuditLogRecord[] = []) => {
  const queries: AuditLogQuery[] = [];
  const histories: unknown[][] = [];
  const events: PersistedAuditEvent[] = [];
  const reader: AuditLogReader = {
    list: async (query) => {
      queries.push(query);
      return { items, total };
    },
    options: async (scope) => ({ modules: [scope.kind], actors: [] }),
    findSubject: async (target) =>
      target.id === "s1"
        ? { branchId: mugda, entityType: "Student", entityId: "s1", number: "MUGDA-26-0001" }
        : null,
    history: async (...args) => {
      histories.push(args);
      return { items, total };
    },
  };
  const viewer = createAuditLogViewer({
    reader,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { viewer, queries, histories, events };
};

const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };

describe("audit log viewer", () => {
  it("reads Asia/Dhaka days as a UTC range", () => {
    const { start, end } = dhakaRange("2026-12-01", "2026-12-02");
    assert.equal(start.toISOString(), "2026-11-30T18:00:00.000Z");
    assert.equal(end.toISOString(), "2026-12-02T18:00:00.000Z");
  });

  it("keeps a branch reader to their branches and away from organization rows", async () => {
    const { viewer, queries } = setup();
    const scope = { kind: "assigned", branchIds: [mugda] } as const;
    await viewer.list(scope, { ...filters, branchId: mugda });
    assert.deepEqual(queries[0]?.scope, { kind: "assigned", branchIds: [mugda] });
    await assert.rejects(
      viewer.list(scope, { ...filters, branchId: narayanganj }),
      hasCode("BRANCH_ACCESS_DENIED"),
    );
    await assert.rejects(
      viewer.list(scope, { ...filters, branchId: "none" }),
      hasCode("BRANCH_ACCESS_DENIED"),
    );
  });

  it("lets an organization-wide reader see everything", async () => {
    const { viewer, queries } = setup();
    await viewer.list({ kind: "all", branchIds: [] }, { ...filters, branchId: "none" });
    assert.deepEqual(queries[0]?.scope, { kind: "all" });
    assert.equal(queries[0]?.filters.branchId, "none");
    assert.deepEqual(await viewer.options({ kind: "all", branchIds: [] }), {
      modules: ["all"],
      actors: [],
    });
  });

  it("defaults to the last seven days and limits the range", () => {
    const parsed = listAuditLogsSchema.query.parse({ to: "2026-12-07", action: " cert " });
    assert.equal(parsed.from, "2026-12-01");
    assert.equal(parsed.action, "cert");
    assert.equal(parsed.pageSize, 50);
    assert.equal(parsed.branchId, null);
    assert.equal(listAuditLogsSchema.query.parse({ branchId: "none" }).branchId, "none");
    assert.equal(
      listAuditLogsSchema.query.safeParse({ from: "2026-12-08", to: "2026-12-07" }).success,
      false,
    );
    assert.equal(
      listAuditLogsSchema.query.safeParse({ from: "2025-01-01", to: "2026-12-07" }).success,
      false,
    );
    assert.equal(listAuditLogsSchema.query.safeParse({ branchId: "mugda" }).success, false);
  });

  it("hides encrypted personal values as well as secrets", () => {
    assert.equal(isSensitiveField("nationalId"), true);
    assert.equal(isSensitiveField("bank_account_no"), true);
    const event = prepareAuditEvent({
      action: "X",
      module: "employees",
      afterData: { nationalId: "1990", fullName: "Abdul" },
    });
    assert.deepEqual(event.afterData, { nationalId: "[REDACTED]", fullName: "Abdul" });
  });

  it("gives a student's history only with both permissions for the branch", async () => {
    const { viewer, histories } = setup(1, [record()]);
    const allOf = { kind: "all", branchIds: [] } as const;
    const page = await viewer.history(
      { audit: allOf, record: allOf },
      { kind: "STUDENT", id: "s1" },
      2,
    );
    assert.equal(page.total, 1);
    assert.deepEqual(histories[0], [
      { branchId: mugda, entityType: "Student", entityId: "s1", number: "MUGDA-26-0001" },
      2,
      50,
    ]);
    await assert.rejects(
      viewer.history(
        { audit: allOf, record: { kind: "assigned", branchIds: [narayanganj] } },
        { kind: "STUDENT", id: "s1" },
        1,
      ),
      hasCode("BRANCH_ACCESS_DENIED"),
    );
    await assert.rejects(
      viewer.history({ audit: allOf, record: allOf }, { kind: "STUDENT", id: "nobody" }, 1),
      hasCode("AUDIT_HISTORY_NOT_FOUND"),
    );
  });

  it("exports CSV with Bangladesh time, quoting and no formulas, and audits it", async () => {
    const csv = auditCsv([
      record(),
      record({ actorName: "=HYPERLINK(1)", branchName: null, afterData: null }),
    ]);
    const lines = csv.split("\r\n");
    assert.equal(csv.charCodeAt(0), 0xfeff);
    assert.match(lines[0] ?? "", /^﻿Time \(Asia\/Dhaka\),User,Branch,/);
    assert.match(
      lines[1] ?? "",
      /^2026-12-02 16:45:51,Admin,Mugda,students,STUDENT_UPDATED,Student,s1,SUCCESS,,/,
    );
    assert.ok(
      lines[1]?.includes(
        '"{""studentNumber"":""MUGDA-26-0001"",""note"":""said \\""hi\\"", then left""}"',
      ),
    );
    assert.match(lines[2] ?? "", /^2026-12-02 16:45:51,'=HYPERLINK\(1\),Organization,/);

    const { viewer, events, queries } = setup(1, [record()]);
    const scope = { kind: "all", branchIds: [] } as const;
    const result = await viewer.exportCsv(scope, { ...filters, branchId: mugda }, context);
    assert.equal(result.rows, 1);
    assert.equal(queries[0]?.filters.pageSize, 5000);
    assert.equal(events[0]?.action, "AUDIT_LOG_EXPORTED");
    assert.equal(events[0]?.branchId, mugda);
    assert.deepEqual(events[0]?.afterData, {
      from: "2026-12-01",
      to: "2026-12-01",
      branchId: mugda,
      module: null,
      action: null,
      actorId: null,
      entityId: null,
      requestId: null,
      rows: 1,
    });

    const big = setup(5001, []);
    await assert.rejects(
      big.viewer.exportCsv(scope, filters, context),
      hasCode("AUDIT_EXPORT_TOO_LARGE"),
    );
    assert.equal(big.events.length, 0);
  });

  it("registers read-only routes", () => {
    const routes = router.stack.map((layer) => {
      const route = layer.route as { path?: string; methods?: Record<string, boolean> } | undefined;
      return [route?.path, Object.keys(route?.methods ?? {})];
    });
    assert.deepEqual(routes, [
      ["/", ["get"]],
      ["/options", ["get"]],
      ["/export", ["get"]],
      ["/students/:studentId/history", ["get"]],
      ["/employees/:employeeId/history", ["get"]],
    ]);
  });
});
