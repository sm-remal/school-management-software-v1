import { apiClient } from "@/lib/client/api-client";
import type {
  CreateRoleInput,
  PermissionGroup,
  RoleRecord,
  UpdateRoleInput,
} from "../types/role.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const listRoles = (token: string) => apiClient.get<readonly RoleRecord[]>("/roles", headers(token));

const listPermissionGroups = (token: string) =>
  apiClient.get<readonly PermissionGroup[]>("/roles/permissions", headers(token));

const createRole = (input: CreateRoleInput, token: string, csrf: string) =>
  apiClient.post<RoleRecord, CreateRoleInput>("/roles", input, headers(token, csrf));

const updateRole = (roleId: string, input: UpdateRoleInput, token: string, csrf: string) =>
  apiClient.patch<RoleRecord, UpdateRoleInput>(`/roles/${roleId}`, input, headers(token, csrf));

const deleteRole = (roleId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`/roles/${roleId}`, headers(token, csrf));

export { createRole, deleteRole, listPermissionGroups, listRoles, updateRole };
