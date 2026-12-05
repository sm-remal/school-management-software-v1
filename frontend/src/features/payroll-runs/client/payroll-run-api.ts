import { apiClient } from "@/lib/client/api-client";
import type {
  PaymentMethod,
  RunDetail,
  RunStatus,
  RunSummary,
  SubmittedSummary,
} from "../types/payroll-run.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/payroll-runs/branches/${branchId}`;
const monthPath = (branchId: string, month: string) => `${base(branchId)}/months/${month}`;

const listRuns = (branchId: string, token: string) =>
  apiClient.get<readonly RunSummary[]>(base(branchId), headers(token));
const getRun = (branchId: string, month: string, token: string) =>
  apiClient.get<RunDetail>(monthPath(branchId, month), headers(token));
const calculateRun = (branchId: string, month: string, token: string, csrf: string) =>
  apiClient.post<RunDetail, Record<string, never>>(`${monthPath(branchId, month)}/calculate`, {}, headers(token, csrf));
const deleteRun = (branchId: string, month: string, token: string, csrf: string) =>
  apiClient.delete<null>(monthPath(branchId, month), headers(token, csrf));

// Step 5: submit and withdraw (branch); approve, return and revoke (Head Office).
const submitRun = (branchId: string, month: string, note: string | null, token: string, csrf: string) =>
  apiClient.post<RunDetail, { note: string | null }>(`${monthPath(branchId, month)}/submit`, { note }, headers(token, csrf));
const withReason =
  (action: "withdraw" | "return" | "revoke") =>
  (branchId: string, month: string, reason: string, token: string, csrf: string) =>
    apiClient.post<RunDetail, { reason: string }>(
      `${monthPath(branchId, month)}/${action}`,
      { reason },
      headers(token, csrf),
    );
const withdrawRun = withReason("withdraw");
const returnRun = withReason("return");
const revokeRun = withReason("revoke");
const approveRun = (branchId: string, month: string, token: string, csrf: string) =>
  apiClient.post<RunDetail, Record<string, never>>(`${monthPath(branchId, month)}/approve`, {}, headers(token, csrf));
const listSubmitted = (token: string) =>
  apiClient.get<readonly SubmittedSummary[]>("/payroll-runs/submitted", headers(token));

// Step 6: paying salaries (null pays everyone still unpaid) and reversing a
// wrong payment.
type PayBody = { itemIds: readonly string[] | null; method: PaymentMethod; paidOn: string; reference: string | null };
const paySalaries = (branchId: string, month: string, body: PayBody, token: string, csrf: string) =>
  apiClient.post<Readonly<{ paid: number; total: number; runStatus: RunStatus }>, PayBody>(
    `/salary-payments/branches/${branchId}/months/${month}/pay`,
    body,
    headers(token, csrf),
  );
const reversePayment = (branchId: string, paymentId: string, reason: string, token: string, csrf: string) =>
  apiClient.post<Readonly<{ runStatus: RunStatus }>, { reason: string }>(
    `/salary-payments/branches/${branchId}/payments/${paymentId}/reverse`,
    { reason },
    headers(token, csrf),
  );

export {
  approveRun,
  calculateRun,
  deleteRun,
  getRun,
  listRuns,
  listSubmitted,
  paySalaries,
  returnRun,
  reversePayment,
  revokeRun,
  submitRun,
  withdrawRun,
};
