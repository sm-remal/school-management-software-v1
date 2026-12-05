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

const typeFields = {
  name: z.string().trim().min(2, "Give the leave type a name").max(60),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{1,19}$/, "Use 2–20 capital letters, digits or _ (e.g. CASUAL)"),
  isPaid: z.boolean(),
  annualQuota: z.number().int().min(1).max(365).nullable(),
};

const createTypeSchema = { body: z.object(typeFields) } as const;
const updateTypeSchema = {
  params: z.object({ leaveTypeId: z.uuid() }),
  body: z
    .object({
      name: typeFields.name.optional(),
      code: typeFields.code.optional(),
      isPaid: typeFields.isPaid.optional(),
      annualQuota: typeFields.annualQuota.optional(),
      status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
    })
    .refine((value) => Object.keys(value).length > 0, { message: "Nothing to change" }),
} as const;

const branchParams = z.object({ branchId: z.uuid() });
const requestParams = z.object({ branchId: z.uuid(), requestId: z.uuid() });

const listSchema = {
  params: branchParams,
  query: z.object({
    status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
    employeeId: z.uuid().optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
  }),
} as const;

const previewSchema = {
  params: branchParams,
  query: z.object({ employeeId: z.uuid(), fromDate: requiredDate, toDate: requiredDate }),
} as const;

const balancesSchema = {
  params: branchParams,
  query: z.object({ year: z.coerce.number().int().min(2000).max(2100) }),
} as const;

const createRequestSchema = {
  params: branchParams,
  body: z
    .object({
      employeeId: z.uuid(),
      leaveTypeId: z.uuid(),
      fromDate: requiredDate,
      toDate: requiredDate,
      reason: optionalText(500),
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
  balancesSchema,
  createRequestSchema,
  createTypeSchema,
  decisionSchema,
  listSchema,
  previewSchema,
  updateTypeSchema,
};
