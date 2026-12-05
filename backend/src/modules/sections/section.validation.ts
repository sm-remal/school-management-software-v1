import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const sectionParams = branchParams.extend({ sectionId: z.uuid() });

const code = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Z0-9][A-Z0-9_-]*$/)
  .transform((value) => value.toUpperCase());

const fields = {
  name: z.string().trim().min(1).max(120),
  code: code.nullable().optional(),
  capacity: z.int().positive().nullable().optional(),
};

const createSectionSchema = {
  params: branchParams,
  body: z.object({
    academicYearId: z.uuid(),
    classId: z.uuid(),
    ...fields,
  }),
} as const;

const updateSectionSchema = {
  params: sectionParams,
  body: z
    .object(fields)
    .refine(
      (value) => Object.values(value).some((entry) => entry !== undefined),
      "Provide at least one section field to update",
    ),
} as const;

const sectionParamsSchema = { params: sectionParams } as const;

const setClassTeacherSchema = {
  params: sectionParams,
  body: z.object({ employeeId: z.uuid().nullable() }),
} as const;

const listSectionsSchema = {
  params: branchParams,
  query: z.object({
    academicYearId: z.uuid().optional(),
    classId: z.uuid().optional(),
    status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional(),
  }),
} as const;

export {
  createSectionSchema,
  listSectionsSchema,
  sectionParamsSchema,
  setClassTeacherSchema,
  updateSectionSchema,
};
