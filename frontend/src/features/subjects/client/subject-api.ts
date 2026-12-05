import { apiClient } from "@/lib/client/api-client";
import type { Subject, SubjectInput } from "../types/subject.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, id?: string): string =>
  `/subjects/branches/${branchId}${id ? `/${id}` : ""}`;

const listSubjects = (branchId: string, token: string) =>
  apiClient.get<readonly Subject[]>(endpoint(branchId), headers(token));

const createSubject = (
  branchId: string,
  input: SubjectInput,
  token: string,
  csrf: string,
) => apiClient.post<Subject, SubjectInput>(endpoint(branchId), input, headers(token, csrf));

const updateSubject = (
  branchId: string,
  id: string,
  input: SubjectInput,
  token: string,
  csrf: string,
) =>
  apiClient.patch<Subject, SubjectInput>(
    endpoint(branchId, id),
    input,
    headers(token, csrf),
  );

const setSubjectStatus = (
  branchId: string,
  id: string,
  action: "activate" | "deactivate",
  token: string,
  csrf: string,
) =>
  apiClient.post<Subject, Record<string, never>>(
    `${endpoint(branchId, id)}/${action}`,
    {},
    headers(token, csrf),
  );

export { createSubject, listSubjects, setSubjectStatus, updateSubject };
