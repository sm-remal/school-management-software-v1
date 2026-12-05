import { z } from "zod";

const params = z.object({ groupStreamId: z.uuid() });
const code = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Z0-9][A-Z0-9_-]*$/)
  .transform((value) => value.toUpperCase());
const fields = {
  name: z.string().trim().min(1).max(120),
  code,
  description: z.string().trim().max(2_000).nullable().optional(),
};
const createGroupStreamSchema = { body: z.object(fields) } as const;
const updateGroupStreamSchema = {
  params,
  body: z
    .object({
      name: fields.name.optional(),
      code: fields.code.optional(),
      description: fields.description,
    })
    .refine(
      (value) => Object.values(value).some((entry) => entry !== undefined),
      "Provide at least one group/stream field to update",
    ),
} as const;
const groupStreamParamsSchema = { params } as const;
const listGroupStreamsSchema = {
  query: z.object({
    status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional(),
  }),
} as const;
export {
  createGroupStreamSchema,
  groupStreamParamsSchema,
  listGroupStreamsSchema,
  updateGroupStreamSchema,
};
