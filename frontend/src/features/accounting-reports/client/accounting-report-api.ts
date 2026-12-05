import type { Table } from "@/features/results/types/result-report.types";
import { apiClient } from "@/lib/client/api-client";

// General accounting step 9c: each report comes from the server ready to
// show, save as CSV and print, like the payroll reports.
type AccountingReport = Readonly<{
  heading: readonly string[];
  summary: string;
  tables: readonly Table[];
  fileName: string;
  signatures: readonly string[];
}>;

type ReportKind =
  | "ledger"
  | "cash-book"
  | "bank-book"
  | "trial-balance"
  | "income-expenditure"
  | "receipts-payments"
  | "balance-sheet";

type ReportRequest =
  | Readonly<{ kind: "ledger"; branchId: string; accountId: string; from: string; to: string }>
  | Readonly<{ kind: "cash-book" | "bank-book"; branchId: string; accountId: string; from: string; to: string }>
  | Readonly<{ kind: "income-expenditure" | "receipts-payments"; branchId: string; from: string; to: string }>
  | Readonly<{ kind: "trial-balance" | "balance-sheet"; branchId: string; date: string }>;

// The API path of a report request. An empty accountId on a cash or bank
// book means every cash (bank) ledger.
const reportPath = (request: ReportRequest): string => {
  const base = `/accounting-reports/branches/${request.branchId}/${request.kind}`;
  const values: Record<string, string> = {};
  if ("date" in request) values.date = request.date;
  if ("from" in request) {
    values.from = request.from;
    values.to = request.to;
  }
  if ("accountId" in request && request.accountId) values.accountId = request.accountId;
  return `${base}?${new URLSearchParams(values).toString()}`;
};

const getAccountingReport = (request: ReportRequest, token: string) =>
  apiClient.get<AccountingReport>(reportPath(request), { headers: { authorization: `Bearer ${token}` } });

export type { AccountingReport, ReportKind, ReportRequest };
export { getAccountingReport, reportPath };
