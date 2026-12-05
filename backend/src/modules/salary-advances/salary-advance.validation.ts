import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use the YYYY-MM format");
const method = z.enum(["CASH", "BANK", "BKASH", "NAGAD", "ROCKET", "CARD", "CHEQUE", "OTHER"]);
const reason = z.string().trim().min(3).max(500);
const reference = z.string().trim().max(100).nullable().default(null);
// Taka with up to two decimals.
const amount = z
  .number()
  .positive()
  .max(1_000_000)
  .refine((entry) => Math.abs(entry * 100 - Math.round(entry * 100)) < 1e-6, {
    message: "Use at most two decimals",
  });

const branchParams = z.object({ branchId: z.uuid() });
const advanceParams = z.object({ branchId: z.uuid(), advanceId: z.uuid() });

const listSchema = {
  params: branchParams,
  query: z.object({
    status: z.enum(["ACTIVE", "CLOSED", "CANCELLED"]).optional(),
    search: z.string().trim().max(100).optional(),
  }),
} as const;

const detailSchema = { params: advanceParams } as const;

const giveSchema = {
  params: branchParams,
  body: z.object({
    employeeId: z.uuid(),
    amount,
    givenOn: isoDate,
    method,
    reference,
    reason,
    instalmentCount: z.number().int().min(1).max(36),
    firstMonth: month,
  }),
} as const;

const postponeSchema = {
  params: advanceParams,
  body: z.object({ month, reason }),
} as const;

const repaySchema = {
  params: advanceParams,
  body: z.object({
    repaidOn: isoDate,
    method,
    reference,
    note: z.string().trim().max(500).nullable().default(null),
  }),
} as const;

const cancelSchema = { params: advanceParams, body: z.object({ reason }) } as const;

export { cancelSchema, detailSchema, giveSchema, listSchema, postponeSchema, repaySchema };
