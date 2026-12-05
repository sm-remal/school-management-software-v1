// Organization profile and logo (shown on report cards, admit cards and
// printed reports). Branch addresses and phones are kept on each branch.

type OrganizationProfile = Readonly<{
  id: string;
  name: string;
  legalName: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  hasLogo: boolean;
  logoVersion: string | null;
}>;

type OrganizationField = "name" | "legalName" | "email" | "phone" | "website" | "address";
type OrganizationForm = Record<OrganizationField, string>;
type OrganizationInput = Partial<Record<OrganizationField, string | null>>;

const fields: readonly OrganizationField[] = ["name", "legalName", "email", "phone", "website", "address"];

const formFrom = (profile: OrganizationProfile): OrganizationForm =>
  Object.fromEntries(fields.map((field) => [field, profile[field] ?? ""])) as OrganizationForm;

// Only the fields that changed; an emptied optional field is sent as null.
const changesFrom = (profile: OrganizationProfile, form: OrganizationForm): OrganizationInput =>
  Object.fromEntries(
    fields.flatMap((field) => {
      const value = form[field].trim();
      const before = profile[field] ?? "";
      if (value === before) return [];
      return [[field, field === "name" ? value : value || null]];
    }),
  ) as OrganizationInput;

// A problem to show before saving, or null.
const formProblem = (form: OrganizationForm): string | null => {
  if (!form.name.trim()) return "Enter the organization name.";
  const email = form.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a valid email address.";
  const website = form.website.trim();
  if (website && !/^https?:\/\/\S+$/i.test(website)) return "The web address must start with http:// or https://.";
  return null;
};

export { changesFrom, formFrom, formProblem };
export type { OrganizationForm, OrganizationInput, OrganizationProfile };
