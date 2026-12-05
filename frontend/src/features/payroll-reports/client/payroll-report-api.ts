import type { Table } from "@/features/results/types/result-report.types";
import { apiClient } from "@/lib/client/api-client";

// Payroll step 7: each report comes from the server ready to show, save as CSV
// and print.
type PayrollReport = Readonly<{
  heading: readonly string[];
  summary: string;
  tables: readonly Table[];
  fileName: string;
  signatures: readonly string[];
}>;

type ReportRequest =
  | Readonly<{ kind: "monthly"; branchId: string; month: string }>
  | Readonly<{ kind: "yearly"; branchId: string; year: string }>
  | Readonly<{ kind: "component"; branchId: string; year: string; component: string }>
  | Readonly<{ kind: "employee"; branchId: string; year: string; employeeId: string }>
  | Readonly<{ kind: "payments"; branchId: string; from: string; to: string }>
  | Readonly<{ kind: "advances"; branchId: string; year: string }>
  | Readonly<{ kind: "all"; month: string }>;

// The API path of a report request.
const reportPath = (request: ReportRequest): string => {
  const query = (values: Record<string, string>) => new URLSearchParams(values).toString();
  if (request.kind === "all") return `/payroll-reports/all/monthly?${query({ month: request.month })}`;
  const base = `/payroll-reports/branches/${request.branchId}`;
  switch (request.kind) {
    case "monthly":
      return `${base}/monthly?${query({ month: request.month })}`;
    case "yearly":
      return `${base}/yearly?${query({ year: request.year })}`;
    case "component":
      return `${base}/component?${query({ year: request.year, component: request.component })}`;
    case "employee":
      return `${base}/employees/${request.employeeId}?${query({ year: request.year })}`;
    case "payments":
      return `${base}/payments?${query({ from: request.from, to: request.to })}`;
    case "advances":
      return `${base}/advances?${query({ year: request.year })}`;
  }
};

const getPayrollReport = (request: ReportRequest, token: string) =>
  apiClient.get<PayrollReport>(reportPath(request), { headers: { authorization: `Bearer ${token}` } });

export type { PayrollReport, ReportRequest };
export { getPayrollReport, reportPath };
