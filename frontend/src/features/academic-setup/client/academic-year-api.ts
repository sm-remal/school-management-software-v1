import { apiClient } from "@/lib/client/api-client";
import type {
  AcademicYear,
  CreateAcademicYearInput,
  UpdateAcademicYearInput,
} from "../types/academic-year.types";

const authenticatedHeaders = (accessToken: string, csrfToken?: string) => ({
  headers: {
    authorization: `Bearer ${accessToken}`,
    ...(csrfToken ? { "x-csrf-token": csrfToken } : {}),
  },
});

const endpoint = (branchId: string, academicYearId?: string): string =>
  `/academic-years/branches/${branchId}${academicYearId ? `/${academicYearId}` : ""}`;

const listAcademicYears = (branchId: string, accessToken: string) =>
  apiClient.get<readonly AcademicYear[]>(endpoint(branchId), authenticatedHeaders(accessToken));

const createAcademicYear = (
  branchId: string,
  input: CreateAcademicYearInput,
  accessToken: string,
  csrfToken: string,
) => apiClient.post<AcademicYear, CreateAcademicYearInput>(endpoint(branchId), input, authenticatedHeaders(accessToken, csrfToken));

const updateAcademicYear = (
  branchId: string,
  academicYearId: string,
  input: UpdateAcademicYearInput,
  accessToken: string,
  csrfToken: string,
) => apiClient.patch<AcademicYear, UpdateAcademicYearInput>(endpoint(branchId, academicYearId), input, authenticatedHeaders(accessToken, csrfToken));

const postAcademicYearAction = (
  branchId: string,
  academicYearId: string,
  action: "activate" | "current" | "deactivate",
  accessToken: string,
  csrfToken: string,
) =>
  apiClient.post<AcademicYear, Record<string, never>>(
    `${endpoint(branchId, academicYearId)}/${action}`,
    {},
    authenticatedHeaders(accessToken, csrfToken),
  );

export { createAcademicYear, listAcademicYears, postAcademicYearAction, updateAcademicYear };
