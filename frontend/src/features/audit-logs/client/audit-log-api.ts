import { apiClient } from "@/lib/client/api-client";
import { type AuditLogFilters, type AuditLogOptions, type AuditLogRecord, queryString } from "../types/audit-log.types";

const headers = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

const listAuditLogs = (filters: AuditLogFilters, page: number, token: string) =>
  apiClient.get<readonly AuditLogRecord[]>(`/audit-logs?${queryString(filters, page)}`, headers(token));

const getAuditLogOptions = (token: string) => apiClient.get<AuditLogOptions>("/audit-logs/options", headers(token));

// The filtered list as a CSV file (at most 5,000 rows; the server refuses more).
const downloadAuditCsv = (filters: AuditLogFilters, token: string) =>
  apiClient.getBlob(`/audit-logs/export?${queryString(filters, 1)}`, headers(token));

type HistoryKind = "STUDENT" | "EMPLOYEE";

// The History card: one student's or employee's audit records.
const getRecordHistory = (kind: HistoryKind, id: string, page: number, token: string) =>
  apiClient.get<readonly AuditLogRecord[]>(
    `/audit-logs/${kind === "STUDENT" ? "students" : "employees"}/${id}/history?page=${page}`,
    headers(token),
  );

export { downloadAuditCsv, getAuditLogOptions, getRecordHistory, listAuditLogs };
export type { HistoryKind };
