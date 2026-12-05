import { z } from "zod";
const branchParams = z.object({ branchId: z.uuid() });
const classParams = branchParams.extend({ classId: z.uuid() });
const code = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Z0-9][A-Z0-9_-]*$/)
  .transform((value) => value.toUpperCase());
const nullableCode = code.nullable().optional();
const fields = {
  name: z.string().trim().min(1).max(120),
  code: nullableCode,
  displayOrder: z.int().min(0).max(10_000),
};
const createClassSchema = {
  params: branchParams,
  body: z.object({ ...fields, displayOrder: fields.displayOrder.default(0) }),
} as const;
const updateClassSchema = {
  params: classParams,
  body: z
    .object({
      name: fields.name.optional(),
      code: nullableCode,
      displayOrder: fields.displayOrder.optional(),
    })
    .refine(
      (value) => Object.values(value).some((entry) => entry !== undefined),
      "Provide at least one class field to update",
    ),
} as const;
const classParamsSchema = { params: classParams } as const;
const listClassesSchema = {
  params: branchParams,
  query: z.object({ status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional() }),
} as const;
export { classParamsSchema, createClassSchema, listClassesSchema, updateClassSchema };
