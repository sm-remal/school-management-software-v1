import { apiClient } from "@/lib/client/api-client";
import type { MarkEntry, MarkSheet, SheetOverview } from "../types/marks.types";

type SheetKey = Readonly<{ branchId: string; examId: string; sectionId: string; subjectId: string }>;

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const sheetsPath = (branchId: string, examId: string) => `/marks/branches/${branchId}/exams/${examId}/sheets`;
const sheetPath = (key: SheetKey) => `${sheetsPath(key.branchId, key.examId)}/${key.sectionId}/${key.subjectId}`;

const getMarksOverview = (branchId: string, examId: string, token: string) =>
  apiClient.get<SheetOverview>(sheetsPath(branchId, examId), headers(token));
const getMarkSheet = (key: SheetKey, token: string) => apiClient.get<MarkSheet>(sheetPath(key), headers(token));
const saveMarkSheet = (key: SheetKey, entries: readonly MarkEntry[], token: string, csrf: string) =>
  apiClient.put<MarkSheet, { entries: readonly MarkEntry[] }>(sheetPath(key), { entries }, headers(token, csrf));

type SheetAction = "submit" | "lock" | "return" | "unlock";
const changeMarkSheet = (key: SheetKey, action: SheetAction, reason: string | null, token: string, csrf: string) =>
  apiClient.post<MarkSheet, { reason?: string }>(
    `${sheetPath(key)}/${action}`,
    reason === null ? {} : { reason },
    headers(token, csrf),
  );

export { changeMarkSheet, getMarkSheet, getMarksOverview, saveMarkSheet };
export type { SheetAction, SheetKey };
