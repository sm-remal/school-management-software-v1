import { ApiError } from "@/lib/shared/api-error";
import { getOrganization, getOrganizationLogo } from "./organization-api";

// The institution name and logo for printed pages. The logo is a data URL so
// the print window needs no further request; a missing logo prints without one.

type PrintHeader = Readonly<{ organizationName: string; logo: string | null }>;

const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const loadPrintHeader = async (token: string): Promise<PrintHeader> => {
  const [profile, logo] = await Promise.all([
    getOrganization(token),
    getOrganizationLogo(token)
      .then(dataUrlOf)
      .catch((error: unknown) => {
        if (error instanceof ApiError) return null;
        throw error;
      }),
  ]);
  return { organizationName: profile.data.name, logo };
};

export { loadPrintHeader };
export type { PrintHeader };
