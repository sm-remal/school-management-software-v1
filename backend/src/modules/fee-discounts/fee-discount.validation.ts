import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const note = z.string().trim().min(3).max(500);
const branchParams = z.object({ branchId: z.uuid() });
const discountParams = branchParams.extend({ discountId: z.uuid() });

const listSchema = {
  params: branchParams,
  query: z.object({
    status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
    studentId: z.uuid().optional(),
  }),
} as const;

const studentSearchSchema = {
  params: branchParams,
  query: z.object({ search: z.string().trim().min(2).max(100) }),
} as const;

const previewSchema = {
  params: branchParams.extend({ studentId: z.uuid() }),
  query: z.object({ date: isoDate.optional() }),
} as const;

const createSchema = {
  params: branchParams,
  body: z.object({
    studentId: z.uuid(),
    feeCategoryId: z.uuid().nullable(),
    kind: z.enum(["DISCOUNT", "SCHOLARSHIP", "SIBLING", "OTHER"]),
    type: z.enum(["PERCENTAGE", "FIXED_AMOUNT"]),
    value: z
      .number()
      .gt(0)
      .max(10_000_000)
      .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
        message: "Use at most two decimals",
      }),
    validFrom: isoDate,
    validTo: isoDate.nullable(),
    reason: note,
  }),
} as const;

const approveSchema = {
  params: discountParams,
  body: z.object({ note: note.nullable().default(null) }),
} as const;

const noteSchema = { params: discountParams, body: z.object({ note }) } as const;

const endSchema = {
  params: discountParams,
  body: z.object({ endDate: isoDate, reason: note }),
} as const;

export {
  approveSchema,
  createSchema,
  endSchema,
  listSchema,
  noteSchema,
  previewSchema,
  studentSearchSchema,
};
