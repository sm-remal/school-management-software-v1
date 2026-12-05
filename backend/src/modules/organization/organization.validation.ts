import { z } from "zod";

const optionalText = (maximumLength: number) =>
  z
    .string()
    .trim()
    .max(maximumLength)
    .transform((value) => value || null)
    .nullable()
    .optional();

const updateOrganizationSchema = {
  body: z
    .object({
      name: z.string().trim().min(1).max(200).optional(),
      legalName: optionalText(200),
      email: optionalText(254).refine(
        (value) => value === undefined || value === null || z.email().safeParse(value).success,
        "Enter a valid email address",
      ),
      phone: optionalText(40),
      website: optionalText(200).refine(
        (value) => value === undefined || value === null || /^https?:\/\/\S+$/i.test(value),
        "Enter a web address starting with http:// or https://",
      ),
      address: optionalText(500),
    })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Provide at least one field to update",
    }),
} as const;

export { updateOrganizationSchema };
