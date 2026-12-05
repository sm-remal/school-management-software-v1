import { z } from "zod";

const branchIdSchema = z.object({
  branchId: z.uuid(),
});

const optionalText = (maximumLength: number) =>
  z
    .string()
    .trim()
    .max(maximumLength)
    .transform((value) => value || null)
    .nullable()
    .optional();

const branchCodeSchema = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .regex(/^[A-Z0-9][A-Z0-9_-]*$/, "Use uppercase letters, numbers, hyphens, or underscores")
  .transform((value) => value.toUpperCase());

const createBranchSchema = {
  body: z.object({
    code: branchCodeSchema,
    name: z.string().trim().min(1).max(160),
    email: optionalText(254).refine(
      (value) => value === undefined || value === null || z.email().safeParse(value).success,
      "Enter a valid email address",
    ),
    phone: optionalText(40),
    address: optionalText(500),
    city: optionalText(120),
  }),
} as const;

const updateBranchSchema = {
  params: branchIdSchema,
  body: z
    .object({
      name: z.string().trim().min(1).max(160).optional(),
      email: optionalText(254).refine(
        (value) => value === undefined || value === null || z.email().safeParse(value).success,
        "Enter a valid email address",
      ),
      phone: optionalText(40),
      address: optionalText(500),
      city: optionalText(120),
    })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Provide at least one branch field to update",
    }),
} as const;

const branchParamsSchema = {
  params: branchIdSchema,
} as const;

const listBranchesSchema = {
  query: z.object({
    status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional(),
  }),
} as const;

export { branchParamsSchema, createBranchSchema, listBranchesSchema, updateBranchSchema };
