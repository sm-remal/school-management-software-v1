import { apiClient } from "@/lib/client/api-client";
import type {
  AssignSubstituteInput,
  AvailableTeacher,
  ClassRoutine,
  CreateClassRoutineInput,
  DayOfWeek,
  SubstituteDay,
  UpdateClassRoutineInput,
} from "../types/class-routine.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, id?: string): string =>
  `/class-routines/branches/${branchId}${id ? `/${id}` : ""}`;

const listSectionRoutine = (branchId: string, sectionId: string, token: string) =>
  apiClient.get<readonly ClassRoutine[]>(
    `${endpoint(branchId)}?sectionId=${encodeURIComponent(sectionId)}`,
    headers(token),
  );

const listTeacherRoutine = (
  branchId: string,
  employeeId: string,
  academicYearId: string,
  token: string,
) =>
  apiClient.get<readonly ClassRoutine[]>(
    `${endpoint(branchId)}?employeeId=${encodeURIComponent(employeeId)}&academicYearId=${encodeURIComponent(academicYearId)}`,
    headers(token),
  );

const createClassRoutine = (
  branchId: string,
  input: CreateClassRoutineInput,
  token: string,
  csrf: string,
) =>
  apiClient.post<ClassRoutine, CreateClassRoutineInput>(
    endpoint(branchId),
    input,
    headers(token, csrf),
  );

const updateClassRoutine = (
  branchId: string,
  id: string,
  input: UpdateClassRoutineInput,
  token: string,
  csrf: string,
) =>
  apiClient.patch<ClassRoutine, UpdateClassRoutineInput>(
    endpoint(branchId, id),
    input,
    headers(token, csrf),
  );

const deleteClassRoutine = (branchId: string, id: string, token: string, csrf: string) =>
  apiClient.delete<null>(endpoint(branchId, id), headers(token, csrf));

// Working days for the routine grid; the weekly holiday is excluded server-side.
const getWorkingDays = (token: string) =>
  apiClient.get<readonly DayOfWeek[]>("/class-routines/working-days", headers(token));

// ------------------------------------------------- substitutes (task 6.3)

const substitutePath = (branchId: string) => `${endpoint(branchId)}/substitutes`;

const getSubstituteDay = (branchId: string, date: string, token: string) =>
  apiClient.get<SubstituteDay>(
    `${substitutePath(branchId)}?date=${encodeURIComponent(date)}`,
    headers(token),
  );

const listSubstituteTeachers = (branchId: string, date: string, routineId: string, token: string) =>
  apiClient.get<readonly AvailableTeacher[]>(
    `${substitutePath(branchId)}/teachers?date=${encodeURIComponent(date)}&routineId=${encodeURIComponent(routineId)}`,
    headers(token),
  );

const assignSubstitute = (branchId: string, input: AssignSubstituteInput, token: string, csrf: string) =>
  apiClient.post<unknown, AssignSubstituteInput>(substitutePath(branchId), input, headers(token, csrf));

const removeSubstitute = (branchId: string, substituteId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`${substitutePath(branchId)}/${substituteId}`, headers(token, csrf));

export {
  assignSubstitute,
  getSubstituteDay,
  listSubstituteTeachers,
  removeSubstitute,
  getWorkingDays,
  createClassRoutine,
  deleteClassRoutine,
  listSectionRoutine,
  listTeacherRoutine,
  updateClassRoutine,
};
