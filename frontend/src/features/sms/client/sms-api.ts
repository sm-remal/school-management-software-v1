import { apiClient } from "@/lib/client/api-client";
import type { MessageEvent, MessageStatus, SmsFilters, SmsMessage, SmsPage, SmsStatus, SmsTemplate } from "../types/sms.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const listTemplates = (token: string) => apiClient.get<readonly SmsTemplate[]>("/sms/templates", headers(token));
const updateTemplate = (
  event: Exclude<MessageEvent, "TEST" | "BULK">,
  changes: { body?: string; isActive?: boolean },
  token: string,
  csrf: string,
) => apiClient.patch<SmsTemplate, typeof changes>(`/sms/templates/${event}`, changes, headers(token, csrf));

const getStatus = (branchId: string, token: string) =>
  apiClient.get<SmsStatus>(`/sms/branches/${branchId}/status`, headers(token));

const listMessages = (branchId: string, filters: SmsFilters, token: string) => {
  const query = new URLSearchParams({ page: String(filters.page), pageSize: "50" });
  if (filters.status) query.set("status", filters.status);
  if (filters.event) query.set("event", filters.event);
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  if (filters.search.trim()) query.set("search", filters.search.trim());
  return apiClient.get<SmsPage>(`/sms/branches/${branchId}/messages?${query.toString()}`, headers(token));
};

const sendTest = (branchId: string, phone: string, body: string, token: string, csrf: string) =>
  apiClient.post<SmsMessage, { phone: string; body: string }>(
    `/sms/branches/${branchId}/test`,
    { phone, body },
    headers(token, csrf),
  );
const retryMessage = (branchId: string, messageId: string, token: string, csrf: string) =>
  apiClient.post<SmsMessage, Record<string, never>>(
    `/sms/branches/${branchId}/messages/${messageId}/retry`,
    {},
    headers(token, csrf),
  );
const cancelMessage = (branchId: string, messageId: string, token: string, csrf: string) =>
  apiClient.post<SmsMessage, Record<string, never>>(
    `/sms/branches/${branchId}/messages/${messageId}/cancel`,
    {},
    headers(token, csrf),
  );

type DuesReminderBody = Readonly<{
  classId?: string;
  upToMonth?: string;
  overdueOnly: boolean;
  minDue?: number;
  send: boolean;
}>;

type DuesReminderResult = Readonly<{
  students: number;
  withNumber: number;
  withoutNumber: number;
  totalDue: number;
  sample: string | null;
  queued: number;
}>;

const duesReminders = (branchId: string, body: DuesReminderBody, token: string, csrf: string) =>
  apiClient.post<DuesReminderResult, DuesReminderBody>(
    `/sms/branches/${branchId}/dues-reminders`,
    body,
    headers(token, csrf),
  );

type BulkAudience = Readonly<{
  guardians: boolean;
  classIds: readonly string[];
  sectionIds: readonly string[];
  teachers: boolean;
  staff: boolean;
}>;

type BulkPreview = Readonly<{
  people: number;
  withoutNumber: number;
  numbers: number;
  duplicates: number;
  text: string;
  characters: number;
  parts: number;
  unicode: boolean;
  totalParts: number;
  limit: number;
}>;

type Campaign = Readonly<{
  id: string;
  name: string;
  body: string;
  status: string;
  totalRecipients: number;
  createdAt: string;
  createdByName: string | null;
  counts: Readonly<Partial<Record<MessageStatus, number>>>;
}>;

// A POST that only counts; it changes nothing, but sends the text in the body.
const previewBulk = (branchId: string, audience: BulkAudience, body: string, token: string, csrf: string) =>
  apiClient.post<BulkPreview, { audience: BulkAudience; body: string }>(
    `/sms/branches/${branchId}/bulk/preview`,
    { audience, body },
    headers(token, csrf),
  );
const sendBulk = (
  branchId: string,
  input: { audience: BulkAudience; body: string; name: string | null },
  token: string,
  csrf: string,
) =>
  apiClient.post<Readonly<{ campaignId: string; queued: number; withoutNumber: number }>, typeof input>(
    `/sms/branches/${branchId}/bulk`,
    input,
    headers(token, csrf),
  );
const listCampaigns = (branchId: string, token: string) =>
  apiClient.get<readonly Campaign[]>(`/sms/branches/${branchId}/bulk`, headers(token));
const cancelCampaign = (branchId: string, campaignId: string, token: string, csrf: string) =>
  apiClient.post<Readonly<{ cancelled: number }>, Record<string, never>>(
    `/sms/branches/${branchId}/bulk/${campaignId}/cancel`,
    {},
    headers(token, csrf),
  );

export type { BulkAudience, BulkPreview, Campaign, DuesReminderBody, DuesReminderResult };
export { cancelCampaign, listCampaigns, previewBulk, sendBulk, duesReminders, cancelMessage, getStatus, listMessages, listTemplates, retryMessage, sendTest, updateTemplate };
