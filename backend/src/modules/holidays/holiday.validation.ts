import { z } from "zod";
import { requiredDate } from "../../utility/fieldSchemas";

const holidayParams = z.object({ holidayId: z.uuid() });

const fields = {
  title: z.string().trim().min(2, "Give the holiday a name").max(120),
  description: z
    .string()
    .trim()
    .max(500)
    .transform((value) => value || null)
    .nullable()
    .optional(),
  startDate: requiredDate,
  endDate: requiredDate,
  isRecurring: z.boolean().optional(),
  appliesToStudents: z.boolean().optional(),
  appliesToTeachers: z.boolean().optional(),
  appliesToStaff: z.boolean().optional(),
};

const listSchema = {
  query: z.object({ year: z.coerce.number().int().min(2000).max(2100) }),
} as const;

const checkSchema = {
  query: z.object({
    date: requiredDate,
    audience: z.enum(["students", "teachers", "staff"]).default("students"),
  }),
} as const;

const createSchema = {
  body: z.object(fields).refine((value) => value.endDate >= value.startDate, {
    message: "The end date must be on or after the start date",
    path: ["endDate"],
  }),
} as const;

const updateSchema = {
  params: holidayParams,
  body: z
    .object({
      title: fields.title.optional(),
      description: fields.description,
      startDate: fields.startDate.optional(),
      endDate: fields.endDate.optional(),
      isRecurring: fields.isRecurring,
      appliesToStudents: fields.appliesToStudents,
      appliesToTeachers: fields.appliesToTeachers,
      appliesToStaff: fields.appliesToStaff,
    })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Provide at least one field to update",
    }),
} as const;

const paramsSchema = { params: holidayParams } as const;

export { checkSchema, createSchema, listSchema, paramsSchema, updateSchema };
