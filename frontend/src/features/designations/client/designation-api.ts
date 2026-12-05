import { apiClient } from "@/lib/client/api-client";
import type { Designation, DesignationInput } from "../types/designation.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, designationId?: string): string =>
  `/designations/branches/${branchId}${designationId ? `/${designationId}` : ""}`;

const listDesignations = (branchId: string, token: string) =>
  apiClient.get<readonly Designation[]>(endpoint(branchId), headers(token));

const createDesignation = (
  branchId: string,
  input: DesignationInput,
  token: string,
  csrf: string,
) =>
  apiClient.post<Designation, DesignationInput>(
    endpoint(branchId),
    input,
    headers(token, csrf),
  );

const updateDesignation = (
  branchId: string,
  designationId: string,
  input: DesignationInput,
  token: string,
  csrf: string,
) =>
  apiClient.patch<Designation, DesignationInput>(
    endpoint(branchId, designationId),
    input,
    headers(token, csrf),
  );

const setDesignationStatus = (
  branchId: string,
  designationId: string,
  action: "activate" | "deactivate",
  token: string,
  csrf: string,
) =>
  apiClient.post<Designation, Record<string, never>>(
    `${endpoint(branchId, designationId)}/${action}`,
    {},
    headers(token, csrf),
  );

export {
  createDesignation,
  listDesignations,
  setDesignationStatus,
  updateDesignation,
};
