import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const month = z.string().regex(/^(20\d{2}|21\d{2})-(0[1-9]|1[0-2])$/, "Use the YYYY-MM format");
const method = z.enum(["CASH", "BANK", "BKASH", "NAGAD", "ROCKET", "CARD", "CHEQUE", "OTHER"]);

const paySchema = {
  params: z.object({ branchId: z.uuid(), month }),
  body: z.object({
    // null (or left out) pays every line still unpaid.
    itemIds: z.array(z.uuid()).min(1).max(1000).nullable().default(null),
    method,
    paidOn: isoDate,
    reference: z.string().trim().max(100).nullable().default(null),
  }),
} as const;

const reverseSchema = {
  params: z.object({ branchId: z.uuid(), paymentId: z.uuid() }),
  body: z.object({ reason: z.string().trim().min(3).max(500) }),
} as const;

const payslipsSchema = {
  params: z.object({ branchId: z.uuid(), employeeId: z.uuid() }),
} as const;

const branchSchema = { params: z.object({ branchId: z.uuid() }) } as const;

export { branchSchema, payslipsSchema, paySchema, reverseSchema };
