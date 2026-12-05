import type { LeavePreview, LeaveStatus } from "@/features/leave/types/leave.types";
import { apiClient } from "@/lib/client/api-client";
import type {
  LeaveStudent,
  PickerSection,
  StudentLeaveInput,
  StudentLeaveRequest,
} from "../types/student-leave.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const branchPath = (branchId: string) => `/student-leave/branches/${branchId}`;

const listStudentLeave = (
  branchId: string,
  filters: Readonly<{ status?: LeaveStatus | undefined; year: number }>,
  token: string,
) => {
  const query = new URLSearchParams({ year: String(filters.year) });
  if (filters.status) query.set("status", filters.status);
  return apiClient.get<readonly StudentLeaveRequest[]>(`${branchPath(branchId)}/requests?${query}`, headers(token));
};

const searchLeaveStudents = (branchId: string, search: string, token: string) =>
  apiClient.get<readonly LeaveStudent[]>(
    `${branchPath(branchId)}/students?${new URLSearchParams({ search })}`,
    headers(token),
  );

const listPickerSections = (branchId: string, token: string) =>
  apiClient.get<readonly PickerSection[]>(`${branchPath(branchId)}/sections`, headers(token));

const listSectionStudents = (branchId: string, sectionId: string, token: string) =>
  apiClient.get<readonly LeaveStudent[]>(`${branchPath(branchId)}/sections/${sectionId}/students`, headers(token));

const previewStudentLeave = (branchId: string, studentId: string, fromDate: string, toDate: string, token: string) =>
  apiClient.get<LeavePreview>(
    `${branchPath(branchId)}/preview?${new URLSearchParams({ studentId, fromDate, toDate })}`,
    headers(token),
  );

const createStudentLeave = (branchId: string, input: StudentLeaveInput, token: string, csrf: string) =>
  apiClient.post<StudentLeaveRequest, StudentLeaveInput>(`${branchPath(branchId)}/requests`, input, headers(token, csrf));

type StudentLeaveAction = "approve" | "reject" | "cancel";

const actOnStudentLeave = (
  branchId: string,
  requestId: string,
  action: StudentLeaveAction,
  remarks: string | null,
  token: string,
  csrf: string,
) =>
  apiClient.post<StudentLeaveRequest, { remarks: string | null }>(
    `${branchPath(branchId)}/requests/${requestId}/${action}`,
    { remarks },
    headers(token, csrf),
  );

export {
  actOnStudentLeave,
  createStudentLeave,
  listPickerSections,
  listSectionStudents,
  listStudentLeave,
  previewStudentLeave,
  searchLeaveStudents,
};
export type { StudentLeaveAction };
