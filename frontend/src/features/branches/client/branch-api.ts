import { apiClient } from "@/lib/client/api-client";
import type { Branch, CreateBranchInput, UpdateBranchInput } from "../types/branch.types";

const authenticatedHeaders = (accessToken: string, csrfToken?: string) => ({
  headers: {
    authorization: `Bearer ${accessToken}`,
    ...(csrfToken ? { "x-csrf-token": csrfToken } : {}),
  },
});

const listBranches = (accessToken: string) =>
  apiClient.get<readonly Branch[]>("/branches", authenticatedHeaders(accessToken));

const createBranch = (input: CreateBranchInput, accessToken: string, csrfToken: string) =>
  apiClient.post<Branch, CreateBranchInput>(
    "/branches",
    input,
    authenticatedHeaders(accessToken, csrfToken),
  );

const updateBranch = (
  branchId: string,
  input: UpdateBranchInput,
  accessToken: string,
  csrfToken: string,
) =>
  apiClient.patch<Branch, UpdateBranchInput>(
    `/branches/${branchId}`,
    input,
    authenticatedHeaders(accessToken, csrfToken),
  );

const activateBranch = (branchId: string, accessToken: string, csrfToken: string) =>
  apiClient.post<Branch, Record<string, never>>(
    `/branches/${branchId}/activate`,
    {},
    authenticatedHeaders(accessToken, csrfToken),
  );

const deactivateBranch = (branchId: string, accessToken: string, csrfToken: string) =>
  apiClient.post<Branch, Record<string, never>>(
    `/branches/${branchId}/deactivate`,
    {},
    authenticatedHeaders(accessToken, csrfToken),
  );

export { activateBranch, createBranch, deactivateBranch, listBranches, updateBranch };
