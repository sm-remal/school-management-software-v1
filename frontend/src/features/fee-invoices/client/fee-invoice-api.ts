import { apiClient } from "@/lib/client/api-client";
import type { Bill, BillDetail, BillKind, BillPlan, BillRunResult, BillSetup, BillState } from "../types/fee-invoice.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/fee-invoices/branches/${branchId}`;

type BillFilter = Readonly<{
  kind?: BillKind | undefined;
  month?: string | undefined;
  classId?: string | undefined;
  state?: BillState | undefined;
  search?: string | undefined;
}>;

type MonthlyInput = Readonly<{ month: string; classId?: string }>;
type OneTimeInput = Readonly<{
  title: string;
  headIds: readonly string[];
  dueDate: string;
  classId?: string;
  studentIds?: readonly string[];
}>;

const getBillSetup = (branchId: string, token: string) =>
  apiClient.get<BillSetup>(`${base(branchId)}/setup`, headers(token));

const listBills = (branchId: string, filter: BillFilter, token: string) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) if (value) query.set(key, value);
  return apiClient.get<readonly Bill[]>(`${base(branchId)}${query.size > 0 ? `?${query}` : ""}`, headers(token));
};

const getBill = (branchId: string, invoiceId: string, token: string) =>
  apiClient.get<BillDetail>(`${base(branchId)}/${invoiceId}`, headers(token));

const previewMonthly = (branchId: string, input: MonthlyInput, token: string, csrf: string) =>
  apiClient.post<BillPlan, MonthlyInput>(`${base(branchId)}/monthly/preview`, input, headers(token, csrf));
const createMonthly = (branchId: string, input: MonthlyInput, token: string, csrf: string) =>
  apiClient.post<BillRunResult, MonthlyInput>(`${base(branchId)}/monthly`, input, headers(token, csrf));
const previewOneTime = (branchId: string, input: OneTimeInput, token: string, csrf: string) =>
  apiClient.post<BillPlan, OneTimeInput>(`${base(branchId)}/one-time/preview`, input, headers(token, csrf));
const createOneTime = (branchId: string, input: OneTimeInput, token: string, csrf: string) =>
  apiClient.post<BillRunResult, OneTimeInput>(`${base(branchId)}/one-time`, input, headers(token, csrf));

const cancelBill = (branchId: string, invoiceId: string, reason: string, token: string, csrf: string) =>
  apiClient.post<BillDetail, { reason: string }>(
    `${base(branchId)}/${invoiceId}/cancel`,
    { reason },
    headers(token, csrf),
  );

export {
  cancelBill,
  createMonthly,
  createOneTime,
  getBill,
  getBillSetup,
  listBills,
  previewMonthly,
  previewOneTime,
};
export type { BillFilter, MonthlyInput, OneTimeInput };
