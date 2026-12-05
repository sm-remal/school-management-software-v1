import { apiClient } from "@/lib/client/api-client";
import type {
  LeaveBalances,
  LeavePreview,
  LeaveRequest,
  LeaveRequestInput,
  LeaveStatus,
  LeaveType,
  LeaveTypeInput,
} from "../types/leave.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const branchPath = (branchId: string) => `/leave/branches/${branchId}`;

const listLeaveTypes = (token: string) => apiClient.get<readonly LeaveType[]>("/leave/types", headers(token));

const createLeaveType = (input: LeaveTypeInput, token: string, csrf: string) =>
  apiClient.post<LeaveType, LeaveTypeInput>("/leave/types", input, headers(token, csrf));

type LeaveTypeChanges = Partial<LeaveTypeInput> & { status?: "ACTIVE" | "INACTIVE" };

const updateLeaveType = (leaveTypeId: string, input: LeaveTypeChanges, token: string, csrf: string) =>
  apiClient.patch<LeaveType, LeaveTypeChanges>(`/leave/types/${leaveTypeId}`, input, headers(token, csrf));

const listLeaveRequests = (
  branchId: string,
  filters: Readonly<{ status?: LeaveStatus | undefined; year: number }>,
  token: string,
) => {
  const query = new URLSearchParams({ year: String(filters.year) });
  if (filters.status) query.set("status", filters.status);
  return apiClient.get<readonly LeaveRequest[]>(`${branchPath(branchId)}/requests?${query}`, headers(token));
};

const previewLeave = (branchId: string, employeeId: string, fromDate: string, toDate: string, token: string) =>
  apiClient.get<LeavePreview>(
    `${branchPath(branchId)}/preview?${new URLSearchParams({ employeeId, fromDate, toDate })}`,
    headers(token),
  );

const getLeaveBalances = (branchId: string, year: number, token: string) =>
  apiClient.get<LeaveBalances>(`${branchPath(branchId)}/balances?year=${year}`, headers(token));

const createLeaveRequest = (branchId: string, input: LeaveRequestInput, token: string, csrf: string) =>
  apiClient.post<LeaveRequest, LeaveRequestInput>(`${branchPath(branchId)}/requests`, input, headers(token, csrf));

type LeaveAction = "approve" | "reject" | "cancel";

const actOnLeaveRequest = (
  branchId: string,
  requestId: string,
  action: LeaveAction,
  remarks: string | null,
  token: string,
  csrf: string,
) =>
  apiClient.post<LeaveRequest, { remarks: string | null }>(
    `${branchPath(branchId)}/requests/${requestId}/${action}`,
    { remarks },
    headers(token, csrf),
  );

export {
  actOnLeaveRequest,
  createLeaveRequest,
  createLeaveType,
  getLeaveBalances,
  listLeaveRequests,
  listLeaveTypes,
  previewLeave,
  updateLeaveType,
};
export type { LeaveAction };
