import { apiClient } from "@/lib/client/api-client";
import type {
  AdvanceDetail,
  AdvancePreview,
  AdvanceStatus,
  AdvanceSummary,
  GiveAdvanceInput,
  PaymentMethod,
} from "../types/salary-advance.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/salary-advances/branches/${branchId}`;

const listAdvances = (branchId: string, status: AdvanceStatus | "", token: string) =>
  apiClient.get<readonly AdvanceSummary[]>(`${base(branchId)}${status ? `?status=${status}` : ""}`, headers(token));
const getAdvance = (branchId: string, advanceId: string, token: string) =>
  apiClient.get<AdvanceDetail>(`${base(branchId)}/${advanceId}`, headers(token));
const previewAdvance = (branchId: string, input: GiveAdvanceInput, token: string, csrf: string) =>
  apiClient.post<AdvancePreview, GiveAdvanceInput>(`${base(branchId)}/preview`, input, headers(token, csrf));
const giveAdvance = (branchId: string, input: GiveAdvanceInput, token: string, csrf: string) =>
  apiClient.post<AdvanceDetail, GiveAdvanceInput>(base(branchId), input, headers(token, csrf));
const postponeInstalment = (
  branchId: string,
  advanceId: string,
  body: Readonly<{ month: string; reason: string }>,
  token: string,
  csrf: string,
) =>
  apiClient.post<AdvanceDetail, typeof body>(`${base(branchId)}/${advanceId}/postpone`, body, headers(token, csrf));
const repayAdvance = (
  branchId: string,
  advanceId: string,
  body: Readonly<{ repaidOn: string; method: PaymentMethod; reference: string | null; note: string | null }>,
  token: string,
  csrf: string,
) => apiClient.post<AdvanceDetail, typeof body>(`${base(branchId)}/${advanceId}/repay`, body, headers(token, csrf));
const cancelAdvance = (branchId: string, advanceId: string, reason: string, token: string, csrf: string) =>
  apiClient.post<AdvanceDetail, { reason: string }>(
    `${base(branchId)}/${advanceId}/cancel`,
    { reason },
    headers(token, csrf),
  );

export { cancelAdvance, getAdvance, giveAdvance, listAdvances, postponeInstalment, previewAdvance, repayAdvance };
