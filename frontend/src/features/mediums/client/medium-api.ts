import { apiClient } from "@/lib/client/api-client";
import type { Medium, MediumInput } from "../types/medium.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (mediumId?: string): string =>
  `/mediums${mediumId ? `/${mediumId}` : ""}`;

const listMediums = (token: string) =>
  apiClient.get<readonly Medium[]>(endpoint(), headers(token));

const createMedium = (
  input: MediumInput,
  token: string,
  csrf: string,
) =>
  apiClient.post<Medium, MediumInput>(
    endpoint(),
    input,
    headers(token, csrf),
  );

const updateMedium = (
  mediumId: string,
  input: MediumInput,
  token: string,
  csrf: string,
) =>
  apiClient.patch<Medium, MediumInput>(
    endpoint(mediumId),
    input,
    headers(token, csrf),
  );

const setMediumStatus = (
  mediumId: string,
  action: "activate" | "deactivate",
  token: string,
  csrf: string,
) =>
  apiClient.post<Medium, Record<string, never>>(
    `${endpoint(mediumId)}/${action}`,
    {},
    headers(token, csrf),
  );

export {
  createMedium,
  listMediums,
  setMediumStatus,
  updateMedium,
};
