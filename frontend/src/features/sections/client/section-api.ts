import { apiClient } from "@/lib/client/api-client";
import type { Section, SectionInput } from "../types/section.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, id?: string): string =>
  `/sections/branches/${branchId}${id ? `/${id}` : ""}`;

const listSections = (
  branchId: string,
  academicYearId: string,
  classId: string,
  token: string,
) =>
  apiClient.get<readonly Section[]>(
    `${endpoint(branchId)}?academicYearId=${encodeURIComponent(academicYearId)}&classId=${encodeURIComponent(classId)}`,
    headers(token),
  );

const createSection = (
  branchId: string,
  input: SectionInput,
  token: string,
  csrf: string,
) => apiClient.post<Section, SectionInput>(endpoint(branchId), input, headers(token, csrf));

const updateSection = (
  branchId: string,
  id: string,
  input: Pick<SectionInput, "name" | "code" | "capacity">,
  token: string,
  csrf: string,
) =>
  apiClient.patch<Section, Pick<SectionInput, "name" | "code" | "capacity">>(
    endpoint(branchId, id),
    input,
    headers(token, csrf),
  );

const setSectionStatus = (
  branchId: string,
  id: string,
  action: "activate" | "deactivate",
  token: string,
  csrf: string,
) =>
  apiClient.post<Section, Record<string, never>>(
    `${endpoint(branchId, id)}/${action}`,
    {},
    headers(token, csrf),
  );

const setClassTeacher = (
  branchId: string,
  id: string,
  employeeId: string | null,
  token: string,
  csrf: string,
) =>
  apiClient.put<Section, { employeeId: string | null }>(
    `${endpoint(branchId, id)}/class-teacher`,
    { employeeId },
    headers(token, csrf),
  );

export { createSection, listSections, setClassTeacher, setSectionStatus, updateSection };
