import { apiClient } from "@/lib/client/api-client";
import type {
  FeeHead,
  FeeHeadChanges,
  FeeHeadInput,
  FeeList,
  RateEntry,
  RateHistoryEntry,
} from "../types/fee.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const listFeeHeads = (token: string) => apiClient.get<readonly FeeHead[]>("/fees/heads", headers(token));
const createFeeHead = (input: FeeHeadInput, token: string, csrf: string) =>
  apiClient.post<FeeHead, FeeHeadInput>("/fees/heads", input, headers(token, csrf));
const updateFeeHead = (headId: string, input: FeeHeadChanges, token: string, csrf: string) =>
  apiClient.patch<FeeHead, FeeHeadChanges>(`/fees/heads/${headId}`, input, headers(token, csrf));
const deleteFeeHead = (headId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`/fees/heads/${headId}`, headers(token, csrf));

const getFeeList = (date: string, token: string) =>
  apiClient.get<FeeList>(`/fees/list?date=${encodeURIComponent(date)}`, headers(token));
const getRateHistory = (className: string, token: string) =>
  apiClient.get<readonly RateHistoryEntry[]>(`/fees/rates?className=${encodeURIComponent(className)}`, headers(token));
const setFeeRates = (effectiveFrom: string, rates: readonly RateEntry[], token: string, csrf: string) =>
  apiClient.put<
    Readonly<{ saved: number; skipped: number; list: FeeList }>,
    { effectiveFrom: string; rates: readonly RateEntry[] }
  >("/fees/rates", { effectiveFrom, rates }, headers(token, csrf));
const deleteFeeRate = (rateId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`/fees/rates/${rateId}`, headers(token, csrf));

export {
  createFeeHead,
  deleteFeeHead,
  deleteFeeRate,
  getFeeList,
  getRateHistory,
  listFeeHeads,
  setFeeRates,
  updateFeeHead,
};
