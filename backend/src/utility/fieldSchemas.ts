import { z } from "zod";

// Shared request-field schemas for person records (students, guardians,
// applicants). Empty strings are normalized to null so a form can clear a value.
const optionalText = (maximumLength: number) =>
  z
    .string()
    .trim()
    .max(maximumLength)
    .transform((value) => value || null)
    .nullable()
    .optional();

const phonePattern = /^\+?[0-9][0-9 -]{5,19}$/;

const optionalPhone = optionalText(20).refine(
  (value) => value === undefined || value === null || phonePattern.test(value),
  "Enter a valid phone number",
);

const requiredPhone = z.string().trim().regex(phonePattern, "Enter a valid phone number");

const optionalEmail = optionalText(254)
  .refine(
    (value) => value === undefined || value === null || z.email().safeParse(value).success,
    "Enter a valid email address",
  )
  .transform((value) => (typeof value === "string" ? value.toLowerCase() : value));

// Bangladesh birth registration number: 17 digits. Spaces and dashes typed by
// users are removed; an empty value clears the field.
const optionalBirthRegistration = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ""))
  .refine(
    (value) => value === "" || /^\d{17}$/.test(value),
    "Enter the 17-digit birth registration number",
  )
  .transform((value) => value || null)
  .nullable()
  .optional();

const toUtcDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

const requiredDate = z.iso.date().transform(toUtcDate);
const optionalDate = z.iso.date().transform(toUtcDate).nullable().optional();

const genderSchema = z.enum(["MALE", "FEMALE", "OTHER"]);

// The eight ABO/Rh groups, stored with an ASCII minus. The database checks the
// same list (Student_blood_group_check, Employee_blood_group_check).
const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
const optionalBloodGroup = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase().replace(/\s+/g, "").replace(/−/g, "-"))
  .refine(
    (value) => value === "" || (BLOOD_GROUPS as readonly string[]).includes(value),
    "Choose a blood group such as A+ or O-",
  )
  .transform((value) => value || null)
  .nullable()
  .optional();
const residentialStatusSchema = z.enum(["RESIDENT", "NON_RESIDENT", "DAY_CARE"]);
const guardianRelationSchema = z.enum([
  "FATHER",
  "MOTHER",
  "GRANDFATHER",
  "GRANDMOTHER",
  "UNCLE",
  "AUNT",
  "BROTHER",
  "SISTER",
  "LEGAL_GUARDIAN",
  "OTHER",
]);

const pageQuery = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z
    .string()
    .trim()
    .max(100)
    .transform((value) => value || undefined)
    .optional(),
};

const toDateText = (value: Date | null): string | null =>
  value ? value.toISOString().slice(0, 10) : null;

export {
  BLOOD_GROUPS,
  genderSchema,
  guardianRelationSchema,
  optionalBirthRegistration,
  optionalBloodGroup,
  optionalDate,
  optionalEmail,
  optionalPhone,
  optionalText,
  pageQuery,
  requiredDate,
  requiredPhone,
  residentialStatusSchema,
  toDateText,
};
