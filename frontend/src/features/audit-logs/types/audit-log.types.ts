// Audit log viewer (approved 2026-12-01). See docs/AUDIT_LOG.md.

type AuditValue = string | number | boolean | null | readonly AuditValue[] | { readonly [key: string]: AuditValue };
type AuditData = Readonly<Record<string, AuditValue>>;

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
  outcome: "SUCCESS" | "DENIED" | "FAILED";
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  beforeData: AuditData | null;
  afterData: AuditData | null;
}>;

type AuditLogOptions = Readonly<{
  modules: readonly string[];
  actors: readonly Readonly<{ id: string; name: string }>[];
}>;

type AuditLogFilters = Readonly<{
  from: string;
  to: string;
  // A branch id, "none" for organization rows, or "" for all.
  branchId: string;
  module: string;
  action: string;
  actorId: string;
  entityId: string;
  requestId: string;
}>;

const PAGE_SIZE = 50;
const DAY_MS = 86_400_000;

const dhakaToday = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(now);

const daysBefore = (date: string, days: number): string =>
  new Date(new Date(`${date}T00:00:00.000Z`).getTime() - days * DAY_MS).toISOString().slice(0, 10);

// The last seven days.
const defaultFilters = (today: string = dhakaToday()): AuditLogFilters => ({
  from: daysBefore(today, 6),
  to: today,
  branchId: "",
  module: "",
  action: "",
  actorId: "",
  entityId: "",
  requestId: "",
});

const queryString = (filters: AuditLogFilters, page: number): string => {
  const search = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  for (const [key, value] of Object.entries(filters)) {
    const trimmed = value.trim();
    if (trimmed) search.set(key, trimmed);
  }
  return search.toString();
};

// "CERTIFICATE_CANCELLED" → "Certificate cancelled"
const actionLabel = (action: string): string => {
  const words = action.toLowerCase().split("_").filter(Boolean).join(" ");
  return words ? words[0].toUpperCase() + words.slice(1) : action;
};

// "academic-setup" → "Academic setup"
const moduleLabel = (value: string): string => actionLabel(value.replaceAll("-", "_"));

const dhakaTime = (iso: string): string =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

const showValue = (value: AuditValue | undefined): string => {
  if (value === undefined) return "";
  if (value === null) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
};

// A short line from the data after the change: its first few fields.
const summary = (record: AuditLogRecord, max = 3): string => {
  const data = record.afterData ?? record.beforeData;
  if (!data) return "";
  const entries = Object.entries(data).slice(0, max);
  const text = entries.map(([key, value]) => `${key}: ${showValue(value)}`).join(" · ");
  return text.length > 140 ? `${text.slice(0, 139)}…` : text;
};

type FieldChange = Readonly<{ field: string; before: string; after: string; changed: boolean }>;

// Every field in either side, with the ones whose value differs marked.
const fieldChanges = (record: AuditLogRecord): readonly FieldChange[] => {
  const before = record.beforeData ?? {};
  const after = record.afterData ?? {};
  const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return fields.map((field) => {
    const left = showValue(before[field]);
    const right = showValue(after[field]);
    return {
      field,
      before: left,
      after: right,
      changed: record.beforeData !== null && record.afterData !== null && left !== right,
    };
  });
};

export type { AuditData, AuditLogFilters, AuditLogOptions, AuditLogRecord, AuditValue, FieldChange };
export {
  actionLabel,
  daysBefore,
  defaultFilters,
  dhakaTime,
  dhakaToday,
  fieldChanges,
  moduleLabel,
  PAGE_SIZE,
  queryString,
  summary,
};
