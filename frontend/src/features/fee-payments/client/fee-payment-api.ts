import { apiClient } from "@/lib/client/api-client";
import type {
  CollectInput,
  DueBill,
  Payment,
  PaymentMethod,
  Receipt,
  RefundInput,
  StudentDues,
} from "../types/fee-payment.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/fee-payments/branches/${branchId}`;

type PaymentFilter = Readonly<{
  from?: string | undefined;
  to?: string | undefined;
  method?: PaymentMethod | undefined;
  search?: string | undefined;
}>;

const getStudentDues = (branchId: string, studentId: string, token: string) =>
  apiClient.get<StudentDues>(`${base(branchId)}/students/${studentId}/dues`, headers(token));

const collectPayment = (branchId: string, input: CollectInput, token: string, csrf: string) =>
  apiClient.post<Receipt, CollectInput>(base(branchId), input, headers(token, csrf));

const listPayments = (branchId: string, filter: PaymentFilter, token: string) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) if (value) query.set(key, value);
  return apiClient.get<readonly Payment[]>(`${base(branchId)}${query.size > 0 ? `?${query}` : ""}`, headers(token));
};

const getReceipt = (branchId: string, paymentId: string, token: string) =>
  apiClient.get<Receipt>(`${base(branchId)}/${paymentId}`, headers(token));

const addFine = (branchId: string, invoiceId: string, amount: number, reason: string, token: string, csrf: string) =>
  apiClient.post<DueBill, { amount: number; reason: string }>(
    `${base(branchId)}/bills/${invoiceId}/fines`,
    { amount, reason },
    headers(token, csrf),
  );

const waiveFine = (branchId: string, fineId: string, reason: string, token: string, csrf: string) =>
  apiClient.post<DueBill, { reason: string }>(`${base(branchId)}/fines/${fineId}/waive`, { reason }, headers(token, csrf));

const reversePayment = (branchId: string, paymentId: string, reason: string, token: string, csrf: string) =>
  apiClient.post<Receipt, { reason: string }>(`${base(branchId)}/${paymentId}/reverse`, { reason }, headers(token, csrf));

const refundPayment = (branchId: string, paymentId: string, input: RefundInput, token: string, csrf: string) =>
  apiClient.post<Receipt, RefundInput>(`${base(branchId)}/${paymentId}/refund`, input, headers(token, csrf));

export {
  addFine,
  collectPayment,
  getReceipt,
  getStudentDues,
  listPayments,
  refundPayment,
  reversePayment,
  waiveFine,
};
export type { PaymentFilter };
