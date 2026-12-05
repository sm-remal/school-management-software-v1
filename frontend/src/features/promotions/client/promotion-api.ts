import { apiClient } from "@/lib/client/api-client";
import type { BranchPlan, ClassPlan, RunInput } from "../types/promotion.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/promotions/branches/${branchId}`;

const getPlan = (branchId: string, fromYearId: string, toYearId: string, token: string) =>
  apiClient.get<BranchPlan>(`${base(branchId)}/plan?${new URLSearchParams({ fromYearId, toYearId })}`, headers(token));

const previewClass = (branchId: string, input: RunInput, token: string, csrf: string) =>
  apiClient.post<ClassPlan, RunInput>(`${base(branchId)}/preview`, input, headers(token, csrf));

const runClass = (branchId: string, input: RunInput, token: string, csrf: string) =>
  apiClient.post<ClassPlan, RunInput>(`${base(branchId)}/run`, input, headers(token, csrf));

type UndoInput = Readonly<{ fromYearId: string; toYearId: string; classId: string; reason: string }>;

const undoClass = (branchId: string, input: UndoInput, token: string, csrf: string) =>
  apiClient.post<ClassPlan, UndoInput>(`${base(branchId)}/undo`, input, headers(token, csrf));

export { getPlan, previewClass, runClass, undoClass };
