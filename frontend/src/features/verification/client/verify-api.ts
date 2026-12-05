import { apiClient } from "@/lib/client/api-client";
import { queryString, type VerifyQuery, type VerifyResult } from "../types/verification.types";

// Public: no sign-in needed.
const verifyDocument = (query: VerifyQuery) => apiClient.get<VerifyResult>(`/verify?${queryString(query)}`);

type PublicOrganization = Readonly<{ name: string; hasLogo: boolean; logoVersion: string | null }>;

const getPublicOrganization = () => apiClient.get<PublicOrganization>("/organization/public");

// The logo as a data URL for the page header.
const getPublicLogo = async (): Promise<string> => {
  const blob = await apiClient.getBlob("/organization/public/logo");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
};

export { getPublicLogo, getPublicOrganization, verifyDocument };
export type { PublicOrganization };
