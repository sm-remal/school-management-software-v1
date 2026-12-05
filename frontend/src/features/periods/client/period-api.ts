import { apiClient } from "@/lib/client/api-client";
import type { Period, PeriodInput } from "../types/period.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, id?: string): string =>
  `/periods/branches/${branchId}${id ? `/${id}` : ""}`;

const listPeriods = (branchId: string, token: string) =>
  apiClient.get<readonly Period[]>(endpoint(branchId), headers(token));

const createPeriod = (branchId: string, input: PeriodInput, token: string, csrf: string) =>
  apiClient.post<Period, PeriodInput>(endpoint(branchId), input, headers(token, csrf));

const updatePeriod = (
  branchId: string,
  id: string,
  input: PeriodInput,
  token: string,
  csrf: string,
) => apiClient.patch<Period, PeriodInput>(endpoint(branchId, id), input, headers(token, csrf));

const deletePeriod = (branchId: string, id: string, token: string, csrf: string) =>
  apiClient.delete<null>(endpoint(branchId, id), headers(token, csrf));

export { createPeriod, deletePeriod, listPeriods, updatePeriod };
