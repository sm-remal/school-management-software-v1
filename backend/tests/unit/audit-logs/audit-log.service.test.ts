import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { describe, it } from "vitest";
import {
  auditRedactedValue,
  createAuditRequestContext,
  prepareAuditEvent,
  recordAuditEvent,
  sanitizeAuditData,
} from "../../../src/modules/audit-logs/audit-log.service";
import type {
  AuditLogRepository,
  PersistedAuditEvent,
} from "../../../src/modules/audit-logs/audit-log.interface";

const createRepository = (): { repository: AuditLogRepository; events: PersistedAuditEvent[] } => {
  const events: PersistedAuditEvent[] = [];

  return {
    repository: {
      create: async (event) => {
        events.push(event);
      },
    },
    events,
  };
};

describe("audit log service", () => {
  it("writes an append-only audit event with safe defaults", async () => {
    const captured = createRepository();

    await recordAuditEvent(
      {
        action: "ROLE_ASSIGNED",
        module: "roles-permissions",
        actorId: " actor-1 ",
        outcome: "SUCCESS",
        afterData: { roleCode: "BRANCH_ADMIN" },
      },
      { repository: captured.repository },
    );

    assert.deepEqual(captured.events, [
      {
        action: "ROLE_ASSIGNED",
        module: "roles-permissions",
        outcome: "SUCCESS",
        actorId: "actor-1",
        branchId: null,
        entityType: null,
        entityId: null,
        requestId: null,
        ipAddress: null,
        userAgent: null,
        afterData: { roleCode: "BRANCH_ADMIN" },
      },
    ]);
  });

  it("redacts nested credentials without mutating caller data", () => {
    const original = {
      passwordHash: "hash-value",
      nested: {
        access_token: "access-value",
        profile: { apiKey: "key-value", name: "Amina" },
      },
      items: [{ refreshToken: "refresh-value" }],
    };

    const sanitized = sanitizeAuditData(original);

    assert.deepEqual(sanitized, {
      passwordHash: auditRedactedValue,
      nested: {
        access_token: auditRedactedValue,
        profile: { apiKey: auditRedactedValue, name: "Amina" },
      },
      items: [{ refreshToken: auditRedactedValue }],
    });
    assert.equal(original.passwordHash, "hash-value");
    assert.equal(original.nested.access_token, "access-value");
  });

  it("rejects invalid audit events and non-JSON/circular data", () => {
    assert.throws(() => prepareAuditEvent({ action: " ", module: "auth" }));
    assert.throws(() => prepareAuditEvent({ action: "LOGIN", module: " " }));
    assert.throws(() => sanitizeAuditData({ createdAt: new Date() }));

    const circular: Record<string, unknown> = {};
    circular.self = circular;
    assert.throws(() => sanitizeAuditData(circular));
  });

  it("derives safe request context for authenticated and anonymous requests", async () => {
    const app = express();
    app.get("/authenticated", (request, response) => {
      response.locals.authenticatedUser = {
        id: "actor-1",
        name: "Audit Actor",
        sessionId: "session-1",
        mustChangePassword: false,
      };
      response.locals.requestId = "request-1";
      response.json(createAuditRequestContext(request, response));
    });
    app.get("/anonymous", (request, response) => {
      response.json(createAuditRequestContext(request, response));
    });

    const authenticated = await request(app)
      .get("/authenticated")
      .set("User-Agent", "audit-test-agent")
      .expect(200);
    assert.equal(authenticated.body.actorId, "actor-1");
    assert.equal(authenticated.body.requestId, "request-1");
    assert.equal(authenticated.body.userAgent, "audit-test-agent");

    const anonymous = await request(app).get("/anonymous").expect(200);
    assert.equal(anonymous.body.actorId, null);
    assert.equal(anonymous.body.requestId, null);
  });

  it("propagates repository failures so workflows can enforce their audit policy", async () => {
    const failingRepository: AuditLogRepository = {
      create: async () => {
        throw new Error("database unavailable");
      },
    };

    await assert.rejects(() =>
      recordAuditEvent(
        { action: "ROLE_REVOKED", module: "roles-permissions" },
        {
          repository: failingRepository,
        },
      ),
    );
  });
});
