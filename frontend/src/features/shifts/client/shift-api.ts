import { apiClient } from "@/lib/client/api-client";
import type { Shift, ShiftInput } from "../types/shift.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, id?: string): string =>
  `/shifts/branches/${branchId}${id ? `/${id}` : ""}`;

const listShifts = (branchId: string, token: string) =>
  apiClient.get<readonly Shift[]>(endpoint(branchId), headers(token));

const createShift = (branchId: string, input: ShiftInput, token: string, csrf: string) =>
  apiClient.post<Shift, ShiftInput>(endpoint(branchId), input, headers(token, csrf));

const updateShift = (
  branchId: string,
  id: string,
  input: ShiftInput,
  token: string,
  csrf: string,
) => apiClient.patch<Shift, ShiftInput>(endpoint(branchId, id), input, headers(token, csrf));

const setShiftStatus = (
  branchId: string,
  id: string,
  action: "activate" | "deactivate",
  token: string,
  csrf: string,
) =>
  apiClient.post<Shift, Record<string, never>>(
    `${endpoint(branchId, id)}/${action}`,
    {},
    headers(token, csrf),
  );

export { createShift, listShifts, setShiftStatus, updateShift };
