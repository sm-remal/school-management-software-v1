import { apiClient } from "@/lib/client/api-client";
import type { GroupStream, GroupStreamInput } from "../types/group-stream.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const listGroupStreams = (token: string) =>
  apiClient.get<readonly GroupStream[]>("/group-streams", headers(token));

const createGroupStream = (input: GroupStreamInput, token: string, csrf: string) =>
  apiClient.post<GroupStream, GroupStreamInput>("/group-streams", input, headers(token, csrf));

const updateGroupStream = (
  id: string,
  input: GroupStreamInput,
  token: string,
  csrf: string,
) => apiClient.patch<GroupStream, GroupStreamInput>(`/group-streams/${id}`, input, headers(token, csrf));

const setGroupStreamStatus = (
  id: string,
  action: "activate" | "deactivate",
  token: string,
  csrf: string,
) => apiClient.post<GroupStream, Record<string, never>>(`/group-streams/${id}/${action}`, {}, headers(token, csrf));

export { createGroupStream, listGroupStreams, setGroupStreamStatus, updateGroupStream };
