import { apiClient } from "@/lib/client/api-client";
import type { AgingReport, CollectionReport, DuesReport, Ledger, MonthlySummary } from "../types/fee-report.types";

const headers = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

// One branch, or every branch (all-branch access only).
type ReportTarget = string | "all";

const base = (target: ReportTarget) =>
  target === "all" ? "/fee-reports/all" : `/fee-reports/branches/${target}`;

const withQuery = (path: string, query: Record<string, string | undefined>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
  return params.size > 0 ? `${path}?${params}` : path;
};

type DuesQuery = Readonly<{
  classId?: string | undefined;
  upToMonth?: string | undefined;
  overdueOnly?: boolean | undefined;
  minDue?: string | undefined;
}>;

const getDues = (branchId: string, query: DuesQuery, token: string) =>
  apiClient.get<DuesReport>(
    withQuery(`${base(branchId)}/dues`, {
      classId: query.classId,
      upToMonth: query.upToMonth,
      overdueOnly: query.overdueOnly ? "true" : undefined,
      minDue: query.minDue,
    }),
    headers(token),
  );

type AgingQuery = Readonly<{
  classId?: string | undefined;
  sectionId?: string | undefined;
  overdueOnly?: boolean | undefined;
  minDue?: string | undefined;
  sort: "oldest" | "class";
}>;

const getAging = (branchId: string, query: AgingQuery, token: string) =>
  apiClient.get<AgingReport>(
    withQuery(`${base(branchId)}/dues-aging`, {
      classId: query.classId,
      sectionId: query.sectionId,
      overdueOnly: query.overdueOnly ? "true" : undefined,
      minDue: query.minDue,
      sort: query.sort,
    }),
    headers(token),
  );

const getCollection = (target: ReportTarget, from: string, to: string, token: string) =>
  apiClient.get<CollectionReport>(withQuery(`${base(target)}/collection`, { from, to }), headers(token));

const getLedger = (branchId: string, studentId: string, academicYearId: string | undefined, token: string) =>
  apiClient.get<Ledger>(
    withQuery(`${base(branchId)}/students/${studentId}/ledger`, { academicYearId }),
    headers(token),
  );

const getMonthly = (target: ReportTarget, month: string, token: string) =>
  apiClient.get<MonthlySummary>(withQuery(`${base(target)}/monthly`, { month }), headers(token));

export { getAging, getCollection, getDues, getLedger, getMonthly };
export type { AgingQuery, DuesQuery, ReportTarget };
