import { apiClient } from "@/lib/client/api-client";
import type { OrganizationInput, OrganizationProfile } from "../types/organization.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const getOrganization = (token: string) => apiClient.get<OrganizationProfile>("/organization", headers(token));

const updateOrganization = (input: OrganizationInput, token: string, csrf: string) =>
  apiClient.patch<OrganizationProfile, OrganizationInput>("/organization", input, headers(token, csrf));

const getOrganizationLogo = (token: string) => apiClient.getBlob("/organization/logo", headers(token));

const uploadOrganizationLogo = (file: File, token: string, csrf: string) => {
  const form = new FormData();
  form.append("logo", file);
  return apiClient.upload<OrganizationProfile>("/organization/logo", form, { method: "PUT", ...headers(token, csrf) });
};

const removeOrganizationLogo = (token: string, csrf: string) =>
  apiClient.delete<OrganizationProfile>("/organization/logo", headers(token, csrf));

export { getOrganization, getOrganizationLogo, removeOrganizationLogo, updateOrganization, uploadOrganizationLogo };
