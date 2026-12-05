import { z } from "zod";
import { requiredDate } from "../../utility/fieldSchemas";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable()
    .optional();

const branchParams = z.object({ branchId: z.uuid() });
const requestParams = z.object({ branchId: z.uuid(), requestId: z.uuid() });

const listSchema = {
  params: branchParams,
  query: z.object({
    status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
    studentId: z.uuid().optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
  }),
} as const;

const searchSchema = {
  params: branchParams,
  query: z.object({ search: z.string().trim().min(2, "Type at least 2 characters").max(60) }),
} as const;

const sectionsSchema = { params: branchParams } as const;
const sectionStudentsSchema = {
  params: z.object({ branchId: z.uuid(), sectionId: z.uuid() }),
} as const;

const previewSchema = {
  params: branchParams,
  query: z.object({ studentId: z.uuid(), fromDate: requiredDate, toDate: requiredDate }),
} as const;

const createSchema = {
  params: branchParams,
  body: z
    .object({
      studentId: z.uuid(),
      fromDate: requiredDate,
      toDate: requiredDate,
      reason: z.string().trim().min(2, "Give a reason").max(500),
      requestedBy: optionalText(120),
    })
    .refine((value) => value.toDate >= value.fromDate, {
      message: "The end date must be on or after the start date",
      path: ["toDate"],
    }),
} as const;

const decisionSchema = {
  params: requestParams,
  body: z.object({ remarks: optionalText(500) }),
} as const;

export {
  createSchema,
  decisionSchema,
  listSchema,
  previewSchema,
  searchSchema,
  sectionStudentsSchema,
  sectionsSchema,
};
