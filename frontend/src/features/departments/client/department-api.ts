import { apiClient } from "@/lib/client/api-client";
import type { Department, DepartmentInput } from "../types/department.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, departmentId?: string): string =>
  `/departments/branches/${branchId}${departmentId ? `/${departmentId}` : ""}`;

const listDepartments = (branchId: string, token: string) =>
  apiClient.get<readonly Department[]>(endpoint(branchId), headers(token));

const createDepartment = (
  branchId: string,
  input: DepartmentInput,
  token: string,
  csrf: string,
) =>
  apiClient.post<Department, DepartmentInput>(
    endpoint(branchId),
    input,
    headers(token, csrf),
  );

const updateDepartment = (
  branchId: string,
  departmentId: string,
  input: DepartmentInput,
  token: string,
  csrf: string,
) =>
  apiClient.patch<Department, DepartmentInput>(
    endpoint(branchId, departmentId),
    input,
    headers(token, csrf),
  );

const setDepartmentStatus = (
  branchId: string,
  departmentId: string,
  action: "activate" | "deactivate",
  token: string,
  csrf: string,
) =>
  apiClient.post<Department, Record<string, never>>(
    `${endpoint(branchId, departmentId)}/${action}`,
    {},
    headers(token, csrf),
  );

export {
  createDepartment,
  listDepartments,
  setDepartmentStatus,
  updateDepartment,
};
