import { apiClient } from "@/lib/client/api-client";
import type {
  AssignableTeacher,
  TeacherAssignment,
  TeacherAssignmentInput,
} from "../types/teacher-assignment.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, suffix = ""): string =>
  `/teacher-assignments/branches/${branchId}${suffix}`;

const listTeacherAssignments = (branchId: string, sectionId: string, token: string) =>
  apiClient.get<readonly TeacherAssignment[]>(
    `${endpoint(branchId)}?sectionId=${encodeURIComponent(sectionId)}`,
    headers(token),
  );

const listAssignableTeachers = (branchId: string, token: string) =>
  apiClient.get<readonly AssignableTeacher[]>(endpoint(branchId, "/teachers"), headers(token));

const createTeacherAssignment = (
  branchId: string,
  input: TeacherAssignmentInput,
  token: string,
  csrf: string,
) =>
  apiClient.post<TeacherAssignment, TeacherAssignmentInput>(
    endpoint(branchId),
    input,
    headers(token, csrf),
  );

const removeTeacherAssignment = (
  branchId: string,
  assignmentId: string,
  token: string,
  csrf: string,
) => apiClient.delete<null>(endpoint(branchId, `/${assignmentId}`), headers(token, csrf));

export {
  createTeacherAssignment,
  listAssignableTeachers,
  listTeacherAssignments,
  removeTeacherAssignment,
};
