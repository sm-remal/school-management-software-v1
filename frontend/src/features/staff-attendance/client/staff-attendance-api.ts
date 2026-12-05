import { apiClient } from "@/lib/client/api-client";
import type { SaveStaffSheetInput, StaffAttendanceSheet, StaffMonthlySummary } from "../types/staff-attendance.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const getStaffAttendanceSheet = (branchId: string, date: string, token: string) =>
  apiClient.get<StaffAttendanceSheet>(
    `/staff-attendance/branches/${branchId}/sheet?date=${encodeURIComponent(date)}`,
    headers(token),
  );

const saveStaffAttendanceSheet = (branchId: string, input: SaveStaffSheetInput, token: string, csrf: string) =>
  apiClient.put<StaffAttendanceSheet, SaveStaffSheetInput>(
    `/staff-attendance/branches/${branchId}/sheet`,
    input,
    headers(token, csrf),
  );

const getStaffMonthlySummary = (branchId: string, month: string, token: string) =>
  apiClient.get<StaffMonthlySummary>(
    `/staff-attendance/branches/${branchId}/monthly?month=${encodeURIComponent(month)}`,
    headers(token),
  );

export { getStaffAttendanceSheet, getStaffMonthlySummary, saveStaffAttendanceSheet };
