import { apiClient } from "@/lib/client/api-client";
import type { Tabulation } from "../types/result-report.types";
import type { ResultSheet } from "../types/result.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const path = (branchId: string, examId: string) => `/results/branches/${branchId}/exams/${examId}`;

type ResultAction = "calculate" | "publish" | "unpublish";

const getResults = (branchId: string, examId: string, token: string) =>
  apiClient.get<ResultSheet>(path(branchId, examId), headers(token));

const changeResults = (
  branchId: string,
  examId: string,
  action: ResultAction,
  reason: string | null,
  token: string,
  csrf: string,
) =>
  apiClient.post<ResultSheet, { reason?: string }>(
    `${path(branchId, examId)}/${action}`,
    reason === null ? {} : { reason },
    headers(token, csrf),
  );

const getTabulation = (branchId: string, examId: string, token: string) =>
  apiClient.get<Tabulation>(`${path(branchId, examId)}/tabulation`, headers(token));

export { changeResults, getResults, getTabulation };
export type { ResultAction };
