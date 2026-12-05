import { toQueryString } from "@/features/admissions/client/admission-api";
import { apiClient } from "@/lib/client/api-client";
import type {
  CreateUserInput,
  LinkableEmployee,
  ManagedUser,
  RoleOption,
  UpdateUserInput,
  UserListParams,
} from "../types/user.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const listUsers = (params: UserListParams, token: string) =>
  apiClient.get<readonly ManagedUser[]>(`/users?${toQueryString(params)}`, headers(token));

const getUser = (userId: string, token: string) =>
  apiClient.get<ManagedUser>(`/users/${userId}`, headers(token));

const listRoles = (token: string) => apiClient.get<readonly RoleOption[]>("/users/roles", headers(token));

const listLinkableEmployees = (branchId: string, token: string) =>
  apiClient.get<readonly LinkableEmployee[]>(
    `/users/linkable-employees?branchId=${encodeURIComponent(branchId)}`,
    headers(token),
  );

const createUser = (input: CreateUserInput, token: string, csrf: string) =>
  apiClient.post<{ user: ManagedUser; temporaryPassword: string }, CreateUserInput>(
    "/users",
    input,
    headers(token, csrf),
  );

const updateUser = (userId: string, input: UpdateUserInput, token: string, csrf: string) =>
  apiClient.patch<ManagedUser, UpdateUserInput>(`/users/${userId}`, input, headers(token, csrf));

const changeUserStatus = (
  userId: string,
  action: "activate" | "suspend" | "disable",
  token: string,
  csrf: string,
) =>
  apiClient.post<ManagedUser, Record<string, never>>(
    `/users/${userId}/${action}`,
    {},
    headers(token, csrf),
  );

const resetUserPassword = (userId: string, token: string, csrf: string) =>
  apiClient.post<{ temporaryPassword: string }, Record<string, never>>(
    `/users/${userId}/reset-password`,
    {},
    headers(token, csrf),
  );

const setUserBranches = (
  userId: string,
  branchIds: readonly string[],
  defaultBranchId: string,
  token: string,
  csrf: string,
) =>
  apiClient.put<ManagedUser, { branchIds: readonly string[]; defaultBranchId: string }>(
    `/users/${userId}/branches`,
    { branchIds, defaultBranchId },
    headers(token, csrf),
  );

const grantUserRole = (
  userId: string,
  roleId: string,
  branchId: string | null,
  token: string,
  csrf: string,
) =>
  apiClient.post<ManagedUser, { roleId: string; branchId: string | null }>(
    `/users/${userId}/roles`,
    { roleId, branchId },
    headers(token, csrf),
  );

const revokeUserRole = (userId: string, grantId: string, token: string, csrf: string) =>
  apiClient.delete<ManagedUser>(`/users/${userId}/roles/${grantId}`, headers(token, csrf));

const linkUserEmployee = (
  userId: string,
  employeeId: string | null,
  token: string,
  csrf: string,
) =>
  apiClient.put<ManagedUser, { employeeId: string | null }>(
    `/users/${userId}/employee`,
    { employeeId },
    headers(token, csrf),
  );

export {
  changeUserStatus,
  createUser,
  getUser,
  grantUserRole,
  linkUserEmployee,
  listLinkableEmployees,
  listRoles,
  listUsers,
  resetUserPassword,
  revokeUserRole,
  setUserBranches,
  updateUser,
};
