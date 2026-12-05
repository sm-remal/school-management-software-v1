import type { LeavePreview, LeaveRequest } from "@/features/leave/types/leave.types";
import { apiClient } from "@/lib/client/api-client";
import type { MyEmployee, MyLeave, MyLeaveInput, MyRoutine } from "../types/my-work.types";

const headers = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

// The employee linked to the signed-in user, or null.
const getMyEmployee = (token: string) => apiClient.get<MyEmployee | null>("/me/employee", headers(token));

const getMyLeave = (year: number, token: string) => apiClient.get<MyLeave>(`/me/leave?year=${year}`, headers(token));

const previewMyLeave = (fromDate: string, toDate: string, token: string) =>
  apiClient.get<LeavePreview>(
    `/me/leave/preview?${new URLSearchParams({ fromDate, toDate }).toString()}`,
    headers(token),
  );

const applyForLeave = (input: MyLeaveInput, token: string) =>
  apiClient.post<LeaveRequest, MyLeaveInput>("/me/leave", input, headers(token));

const withdrawMyLeave = (requestId: string, token: string) =>
  apiClient.post<LeaveRequest, Record<string, never>>(`/me/leave/${requestId}/withdraw`, {}, headers(token));

const getMyRoutine = (token: string) => apiClient.get<MyRoutine>("/me/routine", headers(token));

export { applyForLeave, getMyEmployee, getMyLeave, getMyRoutine, previewMyLeave, withdrawMyLeave };
