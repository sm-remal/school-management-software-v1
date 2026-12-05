import { apiClient } from "@/lib/client/api-client";
import type {
  AttachedFile,
  Notice,
  NoticeChanges,
  NoticeFilters,
  NoticeInput,
  NoticeStatusAction,
} from "../types/notice.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const branchPath = (branchId: string) => `/notices/branches/${branchId}`;
const noticePath = (branchId: string, noticeId: string) => `${branchPath(branchId)}/${noticeId}`;

const listNotices = (branchId: string, filters: NoticeFilters, token: string) => {
  const query = new URLSearchParams(
    Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1]?.trim())),
  );
  return apiClient.get<readonly Notice[]>(`${branchPath(branchId)}?${query}`, headers(token));
};

const createNotice = (branchId: string, input: NoticeInput, token: string, csrf: string) =>
  apiClient.post<Notice, NoticeInput>(branchPath(branchId), input, headers(token, csrf));

const updateNotice = (branchId: string, noticeId: string, changes: NoticeChanges, token: string, csrf: string) =>
  apiClient.patch<Notice, NoticeChanges>(noticePath(branchId, noticeId), changes, headers(token, csrf));

const changeNoticeStatus = (
  branchId: string,
  noticeId: string,
  action: NoticeStatusAction,
  token: string,
  csrf: string,
  // On publishing: also send the notice by SMS to its audience.
  sendSms = false,
) =>
  apiClient.post<Notice, { action: NoticeStatusAction; sendSms: boolean }>(
    `${noticePath(branchId, noticeId)}/status`,
    { action, sendSms: action === "publish" && sendSms },
    headers(token, csrf),
  );

const deleteNotice = (branchId: string, noticeId: string, token: string, csrf: string) =>
  apiClient.delete<null>(noticePath(branchId, noticeId), headers(token, csrf));

const uploadNoticeFile = (branchId: string, noticeId: string, file: File, token: string, csrf: string) => {
  const form = new FormData();
  form.append("file", file);
  return apiClient.upload<AttachedFile & { fileId: string }>(`${noticePath(branchId, noticeId)}/file`, form, {
    method: "PUT",
    ...headers(token, csrf),
  });
};

const removeNoticeFile = (branchId: string, noticeId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`${noticePath(branchId, noticeId)}/file`, headers(token, csrf));

const downloadNoticeFile = (branchId: string, noticeId: string, token: string) =>
  apiClient.getBlob(`${noticePath(branchId, noticeId)}/file`, headers(token));

export {
  changeNoticeStatus,
  createNotice,
  deleteNotice,
  downloadNoticeFile,
  listNotices,
  removeNoticeFile,
  updateNotice,
  uploadNoticeFile,
};
