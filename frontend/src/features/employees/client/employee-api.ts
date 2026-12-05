import { apiClient } from "@/lib/client/api-client";
import type { Employee, EmployeeInput, EmployeeListParams } from "../types/employee.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, employeeId?: string): string =>
  `/employees/branches/${branchId}${employeeId ? `/${employeeId}` : ""}`;

const toQueryString = (params: EmployeeListParams): string => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  return search.toString();
};

const listEmployees = (branchId: string, params: EmployeeListParams, token: string) =>
  apiClient.get<readonly Employee[]>(`${endpoint(branchId)}?${toQueryString(params)}`, headers(token));

// One employee; the full NID and account number for users who may change it.
const getEmployee = (branchId: string, employeeId: string, token: string) =>
  apiClient.get<Employee>(endpoint(branchId, employeeId), headers(token));

const createEmployee = (branchId: string, input: EmployeeInput, token: string, csrf: string) =>
  apiClient.post<Employee, EmployeeInput>(endpoint(branchId), input, headers(token, csrf));

const updateEmployee = (
  branchId: string,
  employeeId: string,
  input: EmployeeInput,
  token: string,
  csrf: string,
) =>
  apiClient.patch<Employee, EmployeeInput>(
    endpoint(branchId, employeeId),
    input,
    headers(token, csrf),
  );

const setEmployeeStatus = (
  branchId: string,
  employeeId: string,
  action: "activate" | "deactivate",
  token: string,
  csrf: string,
) =>
  apiClient.post<Employee, Record<string, never>>(
    `${endpoint(branchId, employeeId)}/${action}`,
    {},
    headers(token, csrf),
  );

const photoPath = (branchId: string, employeeId: string) => `${endpoint(branchId, employeeId)}/photo`;

const getEmployeePhoto = (branchId: string, employeeId: string, token: string) =>
  apiClient.getBlob(photoPath(branchId, employeeId), headers(token));

const uploadEmployeePhoto = (
  branchId: string,
  employeeId: string,
  file: File,
  token: string,
  csrf: string,
) => {
  const form = new FormData();
  form.append("photo", file);
  return apiClient.upload<{ photoFileId: string }>(photoPath(branchId, employeeId), form, {
    method: "PUT",
    ...headers(token, csrf),
  });
};

const removeEmployeePhoto = (branchId: string, employeeId: string, token: string, csrf: string) =>
  apiClient.delete<null>(photoPath(branchId, employeeId), headers(token, csrf));

export {
  createEmployee,
  getEmployee,
  getEmployeePhoto,
  listEmployees,
  removeEmployeePhoto,
  setEmployeeStatus,
  toQueryString,
  updateEmployee,
  uploadEmployeePhoto,
};
