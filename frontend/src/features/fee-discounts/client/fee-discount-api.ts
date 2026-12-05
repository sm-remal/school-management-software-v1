import { apiClient } from "@/lib/client/api-client";
import type {
  Discount,
  DiscountInput,
  DiscountPreview,
  DiscountStatus,
  DiscountStudent,
} from "../types/fee-discount.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/fee-discounts/branches/${branchId}`;

const listDiscounts = (branchId: string, status: DiscountStatus | null, token: string) =>
  apiClient.get<readonly Discount[]>(`${base(branchId)}${status ? `?status=${status}` : ""}`, headers(token));

const searchStudents = (branchId: string, search: string, token: string) =>
  apiClient.get<readonly DiscountStudent[]>(
    `${base(branchId)}/students?search=${encodeURIComponent(search)}`,
    headers(token),
  );

const previewFees = (branchId: string, studentId: string, token: string) =>
  apiClient.get<DiscountPreview>(`${base(branchId)}/students/${studentId}/preview`, headers(token));

const createDiscount = (branchId: string, input: DiscountInput, token: string, csrf: string) =>
  apiClient.post<Discount, DiscountInput>(base(branchId), input, headers(token, csrf));

type DiscountAction =
  | Readonly<{ action: "approve"; note: string | null }>
  | Readonly<{ action: "reject" | "cancel"; note: string }>
  | Readonly<{ action: "end"; endDate: string; reason: string }>;

const changeDiscount = (
  branchId: string,
  discountId: string,
  change: DiscountAction,
  token: string,
  csrf: string,
) => {
  const { action, ...body } = change;
  return apiClient.post<Discount, typeof body>(`${base(branchId)}/${discountId}/${action}`, body, headers(token, csrf));
};

export { changeDiscount, createDiscount, listDiscounts, previewFees, searchStudents };
export type { DiscountAction };
