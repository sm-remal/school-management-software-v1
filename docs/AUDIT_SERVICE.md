# Audit Service

## Purpose

Task 2.8 adds an append-only audit writer in `backend/src/modules/audit-logs/audit-log.service.ts`. It writes through Prisma to the existing immutable `AuditLog` model; the tracked database migration already blocks `UPDATE` and `DELETE` on that table.

Use it explicitly from an approved sensitive workflow:

```ts
await recordAuditEvent({
  ...createAuditRequestContext(request, response),
  module: "roles-permissions",
  action: "ROLE_ASSIGNED",
  outcome: "SUCCESS",
  branchId,
  entityType: "UserRole",
  entityId: userRoleId,
  afterData: { roleCode },
});
```

The caller must `await` the write. The service deliberately propagates persistence failures; each sensitive workflow must make its audit-failure behavior explicit rather than silently losing audit evidence.

## Data safety

`beforeData` and `afterData` accept plain JSON-compatible objects only. The service recursively replaces values under credential-like keys—password, token, secret, authorization, cookie, API key, and encrypted value—with `[REDACTED]`. It rejects circular references, special objects, and non-finite numbers before any database call.

The service does not automatically log every request or define workflow-specific action names. Future modules must add their approved action, entity, branch, outcome, and sanitized metadata at the point of the sensitive operation. The currently implemented auth/RBAC scaffolding has no persisted role-assignment or branch-management route to instrument yet.
