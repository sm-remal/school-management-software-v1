import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const academicYearParams = branchParams.extend({ academicYearId: z.uuid() });
const dateSchema = z.iso.date().transform((value) => new Date(`${value}T00:00:00.000Z`));

const dateRangeSchema = <TSchema extends z.ZodObject<z.core.$ZodLooseShape>>(schema: TSchema) =>
  schema.refine(
    (value) => {
      const { endDate, startDate } = value as { startDate?: Date; endDate?: Date };
      return !startDate || !endDate || startDate <= endDate;
    },
    { message: "Start date must be on or before end date", path: ["endDate"] },
  );

const createAcademicYearSchema = {
  params: branchParams,
  body: dateRangeSchema(
    z.object({
      name: z.string().trim().min(1).max(80),
      startDate: dateSchema,
      endDate: dateSchema,
      isCurrent: z.boolean().default(false),
    }),
  ),
} as const;

const updateAcademicYearSchema = {
  params: academicYearParams,
  body: dateRangeSchema(
    z
      .object({
        name: z.string().trim().min(1).max(80).optional(),
        startDate: dateSchema.optional(),
        endDate: dateSchema.optional(),
      })
      .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
        message: "Provide at least one academic-year field to update",
      }),
  ),
} as const;

const academicYearParamsSchema = { params: academicYearParams } as const;
const listAcademicYearsSchema = {
  params: branchParams,
  query: z.object({ status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional() }),
} as const;

export {
  academicYearParamsSchema,
  createAcademicYearSchema,
  listAcademicYearsSchema,
  updateAcademicYearSchema,
};
