import { apiClient } from "@/lib/client/api-client";
import type { ConductEntry, ConductOverview, ConductSheet } from "../types/conduct.types";

type ConductSheetKey = Readonly<{ branchId: string; semesterId: string; sectionId: string }>;

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const sectionsPath = (branchId: string, semesterId: string) =>
  `/conduct/branches/${branchId}/semesters/${semesterId}/sections`;
const sheetPath = (key: ConductSheetKey) => `${sectionsPath(key.branchId, key.semesterId)}/${key.sectionId}`;

const getConductOverview = (branchId: string, semesterId: string, token: string) =>
  apiClient.get<ConductOverview>(sectionsPath(branchId, semesterId), headers(token));
const getConductSheet = (key: ConductSheetKey, token: string) =>
  apiClient.get<ConductSheet>(sheetPath(key), headers(token));
const saveConductSheet = (key: ConductSheetKey, entries: readonly ConductEntry[], token: string, csrf: string) =>
  apiClient.put<ConductSheet, { entries: readonly ConductEntry[] }>(sheetPath(key), { entries }, headers(token, csrf));

export { getConductOverview, getConductSheet, saveConductSheet };
export type { ConductSheetKey };
