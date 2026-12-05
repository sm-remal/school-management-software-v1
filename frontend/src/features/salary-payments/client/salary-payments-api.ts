import type { RunStatus } from "@/features/payroll-runs/types/payroll-run.types";
import { apiClient } from "@/lib/client/api-client";

// An approved payroll of a branch and how much of it is still to pay.
type PayableRunSummary = Readonly<{
  month: string;
  status: RunStatus;
  employeeCount: number;
  totalNet: number;
  paidCount: number;
  unpaidCount: number;
  unpaidTotal: number;
}>;

const listPayableRuns = (branchId: string, token: string) =>
  apiClient.get<readonly PayableRunSummary[]>(`/salary-payments/branches/${branchId}`, {
    headers: { authorization: `Bearer ${token}` },
  });

export type { PayableRunSummary };
export { listPayableRuns };
