import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const subjectParams = branchParams.extend({ subjectId: z.uuid() });

const subjectCode = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Z0-9][A-Z0-9_-]*$/)
  .transform((value) => value.toUpperCase());

const optionalText = (maxLength: number) => z.string().trim().max(maxLength).nullable().optional();

const createSubjectSchema = {
  params: branchParams,
  body: z.object({
    name: z.string().trim().min(1).max(120),
    code: subjectCode,
    abbreviation: optionalText(40),
    description: optionalText(2_000),
    isHifz: z.boolean().default(false),
  }),
} as const;

const updateSubjectSchema = {
  params: subjectParams,
  body: z
    .object({
      name: z.string().trim().min(1).max(120).optional(),
      code: subjectCode.optional(),
      abbreviation: optionalText(40),
      description: optionalText(2_000),
      isHifz: z.boolean().optional(),
    })
    .refine(
      (value) => Object.values(value).some((entry) => entry !== undefined),
      "Provide at least one subject field to update",
    ),
} as const;

const subjectParamsSchema = { params: subjectParams } as const;

const listSubjectsSchema = {
  params: branchParams,
  query: z.object({
    status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional(),
  }),
} as const;

export { createSubjectSchema, listSubjectsSchema, subjectParamsSchema, updateSubjectSchema };
