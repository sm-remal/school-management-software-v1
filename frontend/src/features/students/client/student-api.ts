import { toQueryString } from "@/features/admissions/client/admission-api";
import { apiClient } from "@/lib/client/api-client";
import type {
  EnrollmentInput,
  GuardianInput,
  StudentDetail,
  StudentListParams,
  StudentProfileInput,
  StudentSummary,
} from "../types/student.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, suffix = ""): string =>
  `/students/branches/${branchId}${suffix}`;

const listStudents = (branchId: string, params: StudentListParams, token: string) =>
  apiClient.get<readonly StudentSummary[]>(
    `${endpoint(branchId)}?${toQueryString(params)}`,
    headers(token),
  );

const getStudent = (branchId: string, studentId: string, token: string) =>
  apiClient.get<StudentDetail>(endpoint(branchId, `/${studentId}`), headers(token));

const updateStudent = (
  branchId: string,
  studentId: string,
  input: StudentProfileInput,
  token: string,
  csrf: string,
) =>
  apiClient.patch<StudentDetail, StudentProfileInput>(
    endpoint(branchId, `/${studentId}`),
    input,
    headers(token, csrf),
  );

const addGuardian = (
  branchId: string,
  studentId: string,
  input: GuardianInput,
  token: string,
  csrf: string,
) =>
  apiClient.post<StudentDetail, GuardianInput>(
    endpoint(branchId, `/${studentId}/guardians`),
    input,
    headers(token, csrf),
  );

const updateGuardian = (
  branchId: string,
  studentId: string,
  guardianId: string,
  input: Partial<GuardianInput>,
  token: string,
  csrf: string,
) =>
  apiClient.patch<StudentDetail, Partial<GuardianInput>>(
    endpoint(branchId, `/${studentId}/guardians/${guardianId}`),
    input,
    headers(token, csrf),
  );

const updateEnrollment = (
  branchId: string,
  studentId: string,
  input: EnrollmentInput,
  token: string,
  csrf: string,
) =>
  apiClient.patch<
    Readonly<{ student: StudentDetail; warnings: readonly string[] }>,
    EnrollmentInput
  >(endpoint(branchId, `/${studentId}/enrollment`), input, headers(token, csrf));

const photoPath = (branchId: string, studentId: string) =>
  endpoint(branchId, `/${studentId}/photo`);

const getStudentPhoto = (branchId: string, studentId: string, token: string) =>
  apiClient.getBlob(photoPath(branchId, studentId), headers(token));

const uploadStudentPhoto = (
  branchId: string,
  studentId: string,
  file: File,
  token: string,
  csrf: string,
) => {
  const form = new FormData();
  form.append("photo", file);
  return apiClient.upload<{ photoFileId: string }>(photoPath(branchId, studentId), form, {
    method: "PUT",
    ...headers(token, csrf),
  });
};

const removeStudentPhoto = (branchId: string, studentId: string, token: string, csrf: string) =>
  apiClient.delete<null>(photoPath(branchId, studentId), headers(token, csrf));

export {
  addGuardian,
  getStudent,
  getStudentPhoto,
  listStudents,
  removeStudentPhoto,
  updateEnrollment,
  updateGuardian,
  updateStudent,
  uploadStudentPhoto,
};
