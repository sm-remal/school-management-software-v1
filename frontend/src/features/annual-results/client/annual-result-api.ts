import { apiClient } from "@/lib/client/api-client";
import type { AnnualSheet } from "../types/annual-result.types";

type AnnualKey = Readonly<{ branchId: string; academicYearId: string; classId: string }>;
type AnnualAction = "calculate" | "publish" | "unpublish";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const path = (key: AnnualKey) =>
  `/annual-results/branches/${key.branchId}/years/${key.academicYearId}/classes/${key.classId}`;

const getAnnualResults = (key: AnnualKey, token: string) => apiClient.get<AnnualSheet>(path(key), headers(token));

const changeAnnualResults = (key: AnnualKey, action: AnnualAction, reason: string | null, token: string, csrf: string) =>
  apiClient.post<AnnualSheet, { reason?: string }>(
    `${path(key)}/${action}`,
    reason === null ? {} : { reason },
    headers(token, csrf),
  );

// Promotion (part 4): the head of institution allows, or withdraws, the
// promotion of a student who did not pass. Both need a reason.
type PromotionAction = "approve" | "withdraw";

const changePromotion = (
  key: AnnualKey,
  studentId: string,
  action: PromotionAction,
  reason: string,
  token: string,
  csrf: string,
) =>
  apiClient.post<AnnualSheet, { reason: string }>(
    `${path(key)}/students/${studentId}/promotion/${action}`,
    { reason },
    headers(token, csrf),
  );

export { changeAnnualResults, changePromotion, getAnnualResults };
export type { AnnualAction, AnnualKey, PromotionAction };
