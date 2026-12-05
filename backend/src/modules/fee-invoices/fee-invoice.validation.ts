import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use the YYYY-MM format");
const branchParams = z.object({ branchId: z.uuid() });

const monthlyBody = z.object({ month, classId: z.uuid().optional() });
const oneTimeBody = z
  .object({
    title: z.string().trim().min(3).max(120),
    headIds: z.array(z.uuid()).min(1).max(20),
    dueDate: isoDate,
    classId: z.uuid().optional(),
    studentIds: z.array(z.uuid()).max(2000).optional(),
  })
  .refine((value) => value.classId || (value.studentIds && value.studentIds.length > 0), {
    message: "Choose a class or the students",
  });

const setupSchema = { params: branchParams } as const;
const monthlySchema = { params: branchParams, body: monthlyBody } as const;
const oneTimeSchema = { params: branchParams, body: oneTimeBody } as const;

const listSchema = {
  params: branchParams,
  query: z.object({
    kind: z.enum(["MONTHLY", "ONE_TIME"]).optional(),
    month: month.optional(),
    classId: z.uuid().optional(),
    state: z.enum(["UNPAID", "PARTIALLY_PAID", "PAID", "OVERDUE", "CANCELLED"]).optional(),
    search: z.string().trim().min(1).max(100).optional(),
  }),
} as const;

const billParams = branchParams.extend({ invoiceId: z.uuid() });
const detailSchema = { params: billParams } as const;
const cancelSchema = {
  params: billParams,
  body: z.object({ reason: z.string().trim().min(3).max(500) }),
} as const;

export { cancelSchema, detailSchema, listSchema, monthlySchema, oneTimeSchema, setupSchema };
