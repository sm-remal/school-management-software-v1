import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const methods = ["CASH", "BANK", "CHEQUE", "BKASH", "NAGAD", "ROCKET", "CARD", "OTHER"] as const;
const branchParams = z.object({ branchId: z.uuid() });
// Taka above 0 with up to two decimals.
const taka = z
  .number()
  .gt(0)
  .max(10_000_000)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
    message: "Use at most two decimals",
  });
const reason = z.string().trim().min(3).max(500);

const duesSchema = { params: branchParams.extend({ studentId: z.uuid() }) } as const;

const collectSchema = {
  params: branchParams,
  body: z.object({
    studentId: z.uuid(),
    invoiceIds: z.array(z.uuid()).min(1).max(50),
    amount: taka,
    method: z.enum(methods),
    reference: z.string().trim().max(100).nullable().optional(),
    paidOn: isoDate.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    idempotencyKey: z.uuid(),
  }),
} as const;

const listSchema = {
  params: branchParams,
  query: z.object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    method: z.enum(methods).optional(),
    studentId: z.uuid().optional(),
    search: z.string().trim().min(1).max(100).optional(),
  }),
} as const;

const receiptSchema = { params: branchParams.extend({ paymentId: z.uuid() }) } as const;

const addFineSchema = {
  params: branchParams.extend({ invoiceId: z.uuid() }),
  body: z.object({ amount: taka, reason }),
} as const;

const waiveFineSchema = {
  params: branchParams.extend({ fineId: z.uuid() }),
  body: z.object({ reason }),
} as const;

const reverseSchema = {
  params: branchParams.extend({ paymentId: z.uuid() }),
  body: z.object({ reason }),
} as const;

const refundSchema = {
  params: branchParams.extend({ paymentId: z.uuid() }),
  body: z.object({
    reason,
    method: z.enum(methods),
    reference: z.string().trim().max(100).nullable().optional(),
    refundedOn: isoDate.optional(),
  }),
} as const;

export {
  addFineSchema,
  collectSchema,
  duesSchema,
  listSchema,
  receiptSchema,
  refundSchema,
  reverseSchema,
  waiveFineSchema,
};
