import { z } from "zod";

const params = z.object({ mediumId: z.uuid() });
const code = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Z0-9][A-Z0-9_-]*$/)
  .transform((value) => value.toUpperCase());
const fields = { name: z.string().trim().min(1).max(120), code };

const createMediumSchema = { body: z.object(fields) } as const;
const updateMediumSchema = {
  params,
  body: z
    .object({ name: fields.name.optional(), code: fields.code.optional() })
    .refine(
      (value) => Object.values(value).some((entry) => entry !== undefined),
      "Provide at least one medium field to update",
    ),
} as const;
const mediumParamsSchema = { params } as const;
const listMediumsSchema = {
  query: z.object({ status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional() }),
} as const;

export { createMediumSchema, listMediumsSchema, mediumParamsSchema, updateMediumSchema };
