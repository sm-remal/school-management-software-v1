import type { Request, Response } from "express";
import { Prisma as PrismaSql } from "../../../generated/prisma/client";
import type { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import type { BranchScope } from "../roles-permissions/branch-access.repository";
import type {
  AuditData,
  AuditEventInput,
  AuditHistoryTarget,
  AuditLogFilters,
  AuditLogOptions,
  AuditLogPage,
  AuditLogReader,
  AuditLogRecord,
  AuditLogRepository,
  AuditReadScope,
  PersistedAuditEvent,
  SanitizedAuditData,
  SanitizedAuditValue,
} from "./audit-log.interface";

const auditRedactedValue = "[REDACTED]";

const sensitiveFieldNames = new Set([
  "password",
  "passwordhash",
  "token",
  "tokenhash",
  "accesstoken",
  "refreshtoken",
  "secret",
  "authorization",
  "cookie",
  "apikey",
  "encryptedvalue",
  // Personal values that are stored encrypted. Services do not copy them into
  // the audit log; this keeps them out if one ever does.
  "nationalid",
  "birthcertificateno",
  "bankaccountno",
]);

type AuditServiceOptions = Readonly<{
  repository?: AuditLogRepository;
}>;

const normalizeFieldName = (fieldName: string): string =>
  fieldName.replaceAll(/[^a-zA-Z0-9]/g, "").toLowerCase();

const isSensitiveField = (fieldName: string): boolean =>
  sensitiveFieldNames.has(normalizeFieldName(fieldName));

const sanitizeAuditValue = (
  value: unknown,
  ancestors: ReadonlySet<object> = new Set(),
): SanitizedAuditValue => {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("Audit data cannot contain non-finite numbers");
    }

    return value;
  }

  if (Array.isArray(value)) {
    if (ancestors.has(value)) {
      throw new TypeError("Audit data cannot contain circular references");
    }

    const nextAncestors = new Set(ancestors);
    nextAncestors.add(value);
    return value.map((entry) => sanitizeAuditValue(entry, nextAncestors));
  }

  if (typeof value === "object") {
    if (ancestors.has(value)) {
      throw new TypeError("Audit data cannot contain circular references");
    }

    if (
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null
    ) {
      throw new TypeError("Audit data must contain only plain objects, arrays, and JSON values");
    }

    const nextAncestors = new Set(ancestors);
    nextAncestors.add(value);
    const sanitized: Record<string, SanitizedAuditValue> = {};

    for (const [key, nestedValue] of Object.entries(value)) {
      sanitized[key] = isSensitiveField(key)
        ? auditRedactedValue
        : sanitizeAuditValue(nestedValue, nextAncestors);
    }

    return sanitized;
  }

  throw new TypeError("Audit data must contain only JSON-compatible values");
};

const sanitizeAuditData = (data: AuditData): SanitizedAuditData => {
  const sanitized = sanitizeAuditValue(data);

  if (Array.isArray(sanitized) || sanitized === null || typeof sanitized !== "object") {
    throw new TypeError("Audit data must be a plain object");
  }

  return sanitized as SanitizedAuditData;
};

const requireText = (value: string, fieldName: string): string => {
  const normalized = value.trim();

  if (!normalized) {
    throw new TypeError(`Audit event ${fieldName} is required`);
  }

  return normalized;
};

const optionalText = (value: string | null | undefined): string | null => {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = value.trim();
  return normalized || null;
};

const prepareAuditEvent = (event: AuditEventInput): PersistedAuditEvent => ({
  action: requireText(event.action, "action"),
  module: requireText(event.module, "module"),
  outcome: event.outcome ?? "SUCCESS",
  branchId: optionalText(event.branchId),
  actorId: optionalText(event.actorId),
  entityType: optionalText(event.entityType),
  entityId: optionalText(event.entityId),
  requestId: optionalText(event.requestId),
  ipAddress: optionalText(event.ipAddress),
  userAgent: optionalText(event.userAgent),
  ...(event.beforeData === undefined ? {} : { beforeData: sanitizeAuditData(event.beforeData) }),
  ...(event.afterData === undefined ? {} : { afterData: sanitizeAuditData(event.afterData) }),
});

const prismaAuditLogRepository: AuditLogRepository = {
  async create(event) {
    await prisma.auditLog.create({ data: event });
  },
};

const recordAuditEvent = async (
  event: AuditEventInput,
  options: AuditServiceOptions = {},
): Promise<void> => {
  const repository = options.repository ?? prismaAuditLogRepository;
  await repository.create(prepareAuditEvent(event));
};

const createAuditRequestContext = (request: Request, response: Response) => ({
  actorId: response.locals.authenticatedUser?.id ?? null,
  requestId: typeof response.locals.requestId === "string" ? response.locals.requestId : null,
  ipAddress: request.ip || null,
  userAgent: request.get("user-agent") ?? null,
});

// ------------------------------------------------------------ reading
// The audit log viewer (docs/AUDIT_LOG.md). Viewing is not itself audited.

const AUDIT_TIME_ZONE_OFFSET = "+06:00"; // Asia/Dhaka has no daylight saving.
const DAY_MS = 86_400_000;

// [start, end) in UTC for inclusive Asia/Dhaka dates.
const dhakaRange = (from: string, to: string): Readonly<{ start: Date; end: Date }> => ({
  start: new Date(`${from}T00:00:00${AUDIT_TIME_ZONE_OFFSET}`),
  end: new Date(new Date(`${to}T00:00:00${AUDIT_TIME_ZONE_OFFSET}`).getTime() + DAY_MS),
});

const scopeWhere = (scope: AuditReadScope): Prisma.AuditLogWhereInput =>
  scope.kind === "all" ? {} : { branchId: { in: [...scope.branchIds] } };

// Stored data is sanitized when written; it is sanitized again when read, so
// a field added to the sensitive list later is hidden in old rows too.
const readData = (value: unknown): SanitizedAuditData | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? sanitizeAuditData(value as AuditData)
    : null;

const recordInclude = {
  branch: { select: { name: true } },
  actor: { select: { name: true } },
} as const;

type AuditRow = Prisma.AuditLogGetPayload<{ include: typeof recordInclude }>;

const toRecord = (row: AuditRow): AuditLogRecord => ({
  id: row.id,
  createdAt: row.createdAt.toISOString(),
  branchId: row.branchId,
  branchName: row.branch?.name ?? null,
  actorId: row.actorId,
  actorName: row.actor?.name ?? null,
  action: row.action,
  module: row.module,
  entityType: row.entityType,
  entityId: row.entityId,
  outcome: row.outcome,
  requestId: row.requestId,
  ipAddress: row.ipAddress,
  userAgent: row.userAgent,
  beforeData: readData(row.beforeData),
  afterData: readData(row.afterData),
});

// LIKE treats % and _ as wildcards; a student or employee number is matched
// literally, as a whole JSON string value ("MUGDA-26-0001").
const likeQuoted = (value: string): string =>
  `%"${value.replace(/[\\%_]/g, (char) => `\\${char}`)}"%`;

const prismaAuditLogReader: AuditLogReader = {
  async findSubject(target) {
    if (target.kind === "STUDENT") {
      const row = await prisma.student.findUnique({
        where: { id: target.id },
        select: { branchId: true, studentNumber: true },
      });
      return row
        ? {
            branchId: row.branchId,
            entityType: "Student",
            entityId: target.id,
            number: row.studentNumber,
          }
        : null;
    }
    const row = await prisma.employee.findUnique({
      where: { id: target.id },
      select: { branchId: true, employeeNo: true },
    });
    return row
      ? {
          branchId: row.branchId,
          entityType: "Employee",
          entityId: target.id,
          number: row.employeeNo,
        }
      : null;
  },
  async history(subject, page, pageSize) {
    const pattern = likeQuoted(subject.number);
    const where = PrismaSql.sql`("entityType" = ${subject.entityType} AND "entityId" = ${subject.entityId})
      OR ("branchId" = ${subject.branchId}::uuid
        AND ("afterData"::text LIKE ${pattern} OR "beforeData"::text LIKE ${pattern}))`;
    const [ids, counted] = await Promise.all([
      prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "AuditLog" WHERE ${where}
        ORDER BY "createdAt" DESC, "id" DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      prisma.$queryRaw<
        { count: bigint }[]
      >`SELECT COUNT(*)::bigint AS "count" FROM "AuditLog" WHERE ${where}`,
    ]);
    const rows = await prisma.auditLog.findMany({
      where: { id: { in: ids.map((row) => row.id) } },
      include: recordInclude,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return {
      total: Number(counted[0]?.count ?? 0),
      items: ids.flatMap((row) => {
        const found = byId.get(row.id);
        return found ? [toRecord(found)] : [];
      }),
    };
  },
  async list({ start, end, scope, filters }) {
    const where: Prisma.AuditLogWhereInput = {
      AND: [
        scopeWhere(scope),
        { createdAt: { gte: start, lt: end } },
        filters.branchId === "none"
          ? { branchId: null }
          : filters.branchId
            ? { branchId: filters.branchId }
            : {},
        filters.module ? { module: filters.module } : {},
        filters.action ? { action: { contains: filters.action, mode: "insensitive" } } : {},
        filters.actorId ? { actorId: filters.actorId } : {},
        filters.entityId ? { entityId: filters.entityId } : {},
        filters.requestId ? { requestId: filters.requestId } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
        include: recordInclude,
      }),
      prisma.auditLog.count({ where }),
    ]);
    return { total, items: rows.map(toRecord) };
  },
  async options(scope) {
    const where = scopeWhere(scope);
    const [modules, actors] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        distinct: ["module"],
        select: { module: true },
        orderBy: { module: "asc" },
      }),
      prisma.auditLog.findMany({
        where: { ...where, actorId: { not: null } },
        distinct: ["actorId"],
        select: { actor: { select: { id: true, name: true } } },
      }),
    ]);
    return {
      modules: modules.map((row) => row.module),
      actors: actors
        .flatMap((row) => (row.actor ? [row.actor] : []))
        .sort((left, right) => left.name.localeCompare(right.name)),
    };
  },
};

const toReadScope = (scope: BranchScope): AuditReadScope =>
  scope.kind === "all" ? { kind: "all" } : { kind: "assigned", branchIds: scope.branchIds };

const branchDenied = () =>
  new AppError(403, "You do not have access to the requested branch", {
    code: "BRANCH_ACCESS_DENIED",
  });

// ------------------------------------------------------------ CSV export

const EXPORT_LIMIT = 5000;
const HISTORY_PAGE_SIZE = 50;

// "2026-12-02 16:45:51", Asia/Dhaka.
const dhakaTimeText = (iso: string): string =>
  new Date(new Date(iso).getTime() + 6 * 60 * 60 * 1000)
    .toISOString()
    .replace("T", " ")
    .slice(0, 19);

// One CSV cell. A cell that a spreadsheet would read as a formula gets a
// leading apostrophe.
const csvCell = (value: string | null): string => {
  const text = value ?? "";
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

const csvHeader = [
  "Time (Asia/Dhaka)",
  "User",
  "Branch",
  "Module",
  "Action",
  "Record type",
  "Record ID",
  "Outcome",
  "Before",
  "After",
  "IP address",
  "Request ID",
];

// UTF-8 with a byte-order mark so Excel reads Bangla text correctly.
const auditCsv = (records: readonly AuditLogRecord[]): string =>
  `﻿${[
    csvHeader.map(csvCell).join(","),
    ...records.map((record) =>
      [
        dhakaTimeText(record.createdAt),
        record.actorName ?? "System",
        record.branchName ?? "Organization",
        record.module,
        record.action,
        record.entityType,
        record.entityId,
        record.outcome,
        record.beforeData ? JSON.stringify(record.beforeData) : null,
        record.afterData ? JSON.stringify(record.afterData) : null,
        record.ipAddress,
        record.requestId,
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\r\n")}\r\n`;

const notFound = () =>
  new AppError(404, "The record was not found", { code: "AUDIT_HISTORY_NOT_FOUND" });

type AuditLogViewerOptions = Readonly<{ reader?: AuditLogReader; audit?: AuditServiceOptions }>;

const createAuditLogViewer = (options: AuditLogViewerOptions = {}) => {
  const reader = options.reader ?? prismaAuditLogReader;

  const inScope = (scope: BranchScope, branchId: string) =>
    scope.kind === "all" || scope.branchIds.includes(branchId);

  // Needs audit-logs.read and the record's own read permission for its branch.
  const history = async (
    scopes: Readonly<{ audit: BranchScope; record: BranchScope }>,
    target: AuditHistoryTarget,
    page: number,
  ): Promise<AuditLogPage> => {
    const subject = await reader.findSubject(target);
    if (!subject) throw notFound();
    if (!inScope(scopes.audit, subject.branchId) || !inScope(scopes.record, subject.branchId)) {
      throw branchDenied();
    }
    return reader.history(subject, page, HISTORY_PAGE_SIZE);
  };

  const list = async (scope: BranchScope, filters: AuditLogFilters): Promise<AuditLogPage> => {
    const readScope = toReadScope(scope);
    // Organization rows ("none") and other branches need the matching scope.
    if (
      readScope.kind === "assigned" &&
      filters.branchId !== null &&
      !readScope.branchIds.includes(filters.branchId)
    ) {
      throw branchDenied();
    }
    const { start, end } = dhakaRange(filters.from, filters.to);
    return reader.list({ start, end, scope: readScope, filters });
  };

  const options_ = (scope: BranchScope): Promise<AuditLogOptions> =>
    reader.options(toReadScope(scope));

  // The filtered list as CSV, at most EXPORT_LIMIT rows. The export itself is
  // audited.
  const exportCsv = async (
    scope: BranchScope,
    filters: AuditLogFilters,
    context: Readonly<{
      actorId: string | null;
      requestId: string | null;
      ipAddress: string | null;
      userAgent: string | null;
    }>,
  ): Promise<Readonly<{ csv: string; rows: number }>> => {
    const page = await list(scope, { ...filters, page: 1, pageSize: EXPORT_LIMIT });
    if (page.total > EXPORT_LIMIT) {
      throw new AppError(
        422,
        `There are ${page.total} records. Export at most ${EXPORT_LIMIT} at a time: choose fewer days or more filters.`,
        { code: "AUDIT_EXPORT_TOO_LARGE" },
      );
    }
    const { page: _page, pageSize: _size, ...shown } = filters;
    await recordAuditEvent(
      {
        ...context,
        action: "AUDIT_LOG_EXPORTED",
        module: "audit-logs",
        branchId: filters.branchId && filters.branchId !== "none" ? filters.branchId : null,
        afterData: { ...shown, rows: page.items.length },
      },
      options.audit,
    );
    return { csv: auditCsv(page.items), rows: page.items.length };
  };

  return { exportCsv, history, list, options: options_ };
};

const auditLogViewer = createAuditLogViewer();

export {
  auditCsv,
  auditLogViewer,
  auditRedactedValue,
  createAuditLogViewer,
  createAuditRequestContext,
  dhakaRange,
  EXPORT_LIMIT,
  HISTORY_PAGE_SIZE,
  isSensitiveField,
  prepareAuditEvent,
  prismaAuditLogReader,
  prismaAuditLogRepository,
  recordAuditEvent,
  sanitizeAuditData,
};
export type { AuditLogViewerOptions, AuditServiceOptions };
