type AuditOutcome = "SUCCESS" | "DENIED" | "FAILED";

type AuditData = Readonly<Record<string, unknown>>;

type AuditEventInput = Readonly<{
  action: string;
  module: string;
  outcome?: AuditOutcome;
  branchId?: string | null;
  actorId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  beforeData?: AuditData;
  afterData?: AuditData;
}>;

type SanitizedAuditValue =
  | string
  | number
  | boolean
  | null
  | readonly SanitizedAuditValue[]
  | SanitizedAuditData;

interface SanitizedAuditData {
  readonly [key: string]: SanitizedAuditValue;
}

type PersistedAuditEvent = Readonly<{
  action: string;
  module: string;
  outcome: AuditOutcome;
  branchId: string | null;
  actorId: string | null;
  entityType: string | null;
  entityId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  beforeData?: SanitizedAuditData;
  afterData?: SanitizedAuditData;
}>;

type AuditLogRepository = Readonly<{
  create(event: PersistedAuditEvent): Promise<void>;
}>;

// ------------------------------------------------------------ reading
// The audit log viewer (approved 2026-12-01, docs/AUDIT_LOG.md). Read only.

// Which rows a reader may see: every row (organization-wide grant, including
// rows with no branch) or only rows of the assigned branches.
type AuditReadScope = Readonly<
  { kind: "all" } | { kind: "assigned"; branchIds: readonly string[] }
>;

type AuditLogFilters = Readonly<{
  // Inclusive Asia/Dhaka dates, YYYY-MM-DD.
  from: string;
  to: string;
  // A branch id, "none" for organization rows (no branch), or null for all.
  branchId: string | null;
  module: string | null;
  // Part of the action name, any case.
  action: string | null;
  actorId: string | null;
  entityId: string | null;
  requestId: string | null;
  page: number;
  pageSize: number;
}>;

type AuditLogRecord = Readonly<{
  id: string;
  createdAt: string;
  branchId: string | null;
  branchName: string | null;
  actorId: string | null;
  actorName: string | null;
  action: string;
  module: string;
  entityType: string | null;
  entityId: string | null;
  outcome: AuditOutcome;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  beforeData: SanitizedAuditData | null;
  afterData: SanitizedAuditData | null;
}>;

type AuditLogPage = Readonly<{ items: readonly AuditLogRecord[]; total: number }>;

// Choices for the filters, within the reader's scope.
type AuditLogOptions = Readonly<{
  modules: readonly string[];
  actors: readonly Readonly<{ id: string; name: string }>[];
}>;

// Where the rows come from: the time range is [start, end) in UTC.
type AuditLogQuery = Readonly<{
  start: Date;
  end: Date;
  scope: AuditReadScope;
  filters: AuditLogFilters;
}>;

// A student's or employee's history (the History tab).
type AuditHistoryTarget = Readonly<{ kind: "STUDENT" | "EMPLOYEE"; id: string }>;

// The record a history is about: its own audit rows (entityType + entityId)
// and rows of its branch whose data mentions its number (student ID or
// employee number).
type AuditSubject = Readonly<{
  branchId: string;
  entityType: "Student" | "Employee";
  entityId: string;
  number: string;
}>;

type AuditLogReader = Readonly<{
  list(query: AuditLogQuery): Promise<AuditLogPage>;
  options(scope: AuditReadScope): Promise<AuditLogOptions>;
  findSubject(target: AuditHistoryTarget): Promise<AuditSubject | null>;
  history(subject: AuditSubject, page: number, pageSize: number): Promise<AuditLogPage>;
}>;

export type {
  AuditData,
  AuditEventInput,
  AuditHistoryTarget,
  AuditSubject,
  AuditLogFilters,
  AuditLogOptions,
  AuditLogPage,
  AuditLogQuery,
  AuditLogReader,
  AuditLogRecord,
  AuditLogRepository,
  AuditOutcome,
  AuditReadScope,
  PersistedAuditEvent,
  SanitizedAuditData,
  SanitizedAuditValue,
};
