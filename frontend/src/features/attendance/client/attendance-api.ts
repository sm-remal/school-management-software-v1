import { apiClient } from "@/lib/client/api-client";
import type { AlertsReport, MonthlyReport, StudentAttendanceReport } from "../types/attendance-report.types";
import type { AttendanceSheet, SaveSheetInput } from "../types/attendance.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const getAttendanceSheet = (branchId: string, sectionId: string, date: string, token: string) =>
  apiClient.get<AttendanceSheet>(
    `/attendance/branches/${branchId}/sheet?sectionId=${encodeURIComponent(sectionId)}&date=${encodeURIComponent(date)}`,
    headers(token),
  );

const saveAttendanceSheet = (branchId: string, input: SaveSheetInput, token: string, csrf: string) =>
  apiClient.put<AttendanceSheet, SaveSheetInput>(`/attendance/branches/${branchId}/sheet`, input, headers(token, csrf));

const reportPath = (branchId: string) => `/attendance/branches/${branchId}/reports`;

const getMonthlyReport = (branchId: string, sectionId: string, month: string, token: string) =>
  apiClient.get<MonthlyReport>(
    `${reportPath(branchId)}/monthly?${new URLSearchParams({ sectionId, month })}`,
    headers(token),
  );

const getAttendanceAlerts = (
  branchId: string,
  filters: Readonly<{ classId?: string; minStreak: number; belowPercent: number }>,
  token: string,
) => {
  const query = new URLSearchParams({ minStreak: String(filters.minStreak), belowPercent: String(filters.belowPercent) });
  if (filters.classId) query.set("classId", filters.classId);
  return apiClient.get<AlertsReport>(`${reportPath(branchId)}/alerts?${query}`, headers(token));
};

const getStudentAttendanceReport = (branchId: string, studentId: string, academicYearId: string | null, token: string) =>
  apiClient.get<StudentAttendanceReport>(
    `${reportPath(branchId)}/students/${studentId}${academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : ""}`,
    headers(token),
  );

export { getAttendanceAlerts, getAttendanceSheet, getMonthlyReport, getStudentAttendanceReport, saveAttendanceSheet };
