import { apiClient } from "@/lib/client/api-client";
import type { Voucher, VoucherDetails, VoucherFilters, VoucherInput, VoucherPage } from "../types/voucher.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/vouchers/branches/${branchId}`;

const listVouchers = (branchId: string, filters: VoucherFilters, token: string) => {
  const query = new URLSearchParams({ page: String(filters.page), pageSize: "50" });
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  if (filters.type) query.set("type", filters.type);
  if (filters.status) query.set("status", filters.status);
  if (filters.search.trim()) query.set("search", filters.search.trim());
  return apiClient.get<VoucherPage>(`${base(branchId)}?${query.toString()}`, headers(token));
};
const getVoucher = (branchId: string, voucherId: string, token: string) =>
  apiClient.get<Voucher>(`${base(branchId)}/${voucherId}`, headers(token));
const createVoucher = (branchId: string, input: VoucherInput, token: string, csrf: string) =>
  apiClient.post<Voucher, VoucherInput>(base(branchId), input, headers(token, csrf));
const updateVoucher = (branchId: string, voucherId: string, input: VoucherDetails, token: string, csrf: string) =>
  apiClient.patch<Voucher, VoucherDetails>(`${base(branchId)}/${voucherId}`, input, headers(token, csrf));
const cancelVoucher = (branchId: string, voucherId: string, reason: string, token: string, csrf: string) =>
  apiClient.post<Voucher, { reason: string }>(`${base(branchId)}/${voucherId}/cancel`, { reason }, headers(token, csrf));
const postVoucher = (branchId: string, voucherId: string, token: string, csrf: string) =>
  apiClient.post<Voucher, Record<string, never>>(`${base(branchId)}/${voucherId}/post`, {}, headers(token, csrf));
const reverseVoucher = (
  branchId: string,
  voucherId: string,
  input: { reason: string; date: string },
  token: string,
  csrf: string,
) =>
  apiClient.post<Readonly<{ voucher: Voucher; reversal: Voucher }>, { reason: string; date: string }>(
    `${base(branchId)}/${voucherId}/reverse`,
    input,
    headers(token, csrf),
  );

export { cancelVoucher, createVoucher, getVoucher, listVouchers, postVoucher, reverseVoucher, updateVoucher };
