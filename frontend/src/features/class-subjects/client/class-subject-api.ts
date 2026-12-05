import { apiClient } from "@/lib/client/api-client";
import type {
  ClassSubject,
  CreateClassSubjectInput,
  UpdateClassSubjectInput,
} from "../types/class-subject.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, id?: string): string =>
  `/class-subjects/branches/${branchId}${id ? `/${id}` : ""}`;

const listClassSubjects = (
  branchId: string,
  academicYearId: string,
  classId: string,
  token: string,
) =>
  apiClient.get<readonly ClassSubject[]>(
    `${endpoint(branchId)}?academicYearId=${encodeURIComponent(academicYearId)}&classId=${encodeURIComponent(classId)}`,
    headers(token),
  );

const createClassSubject = (
  branchId: string,
  input: CreateClassSubjectInput,
  token: string,
  csrf: string,
) =>
  apiClient.post<ClassSubject, CreateClassSubjectInput>(
    endpoint(branchId),
    input,
    headers(token, csrf),
  );

const updateClassSubject = (
  branchId: string,
  id: string,
  input: UpdateClassSubjectInput,
  token: string,
  csrf: string,
) =>
  apiClient.patch<ClassSubject, UpdateClassSubjectInput>(
    endpoint(branchId, id),
    input,
    headers(token, csrf),
  );

export { createClassSubject, listClassSubjects, updateClassSubject };
