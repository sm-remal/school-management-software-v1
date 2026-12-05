import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const voucherParams = branchParams.extend({ voucherId: z.uuid() });

const date = z.iso.date().transform((value) => new Date(`${value}T00:00:00.000Z`));
const voucherType = z.enum(["PAYMENT", "RECEIVE", "JOURNAL", "CONTRA", "EXPENSE"]);
const voucherStatus = z.enum(["DRAFT", "POSTED", "CANCELLED", "REVERSED"]);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .default(null)
    .transform((value) => (value === "" ? null : value));
// Taka with up to two decimals.
const amount = z
  .number()
  .min(0)
  .max(999_999_999_999)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
    message: "Use at most two decimals",
  });

const line = z
  .object({
    accountId: z.uuid(),
    description: optionalText(200),
    debit: amount,
    credit: amount,
  })
  .refine((entry) => entry.debit > 0 !== entry.credit > 0, {
    message: "Each line is either a debit or a credit, above zero",
  });

const details = {
  date,
  narration: optionalText(500),
  partyName: optionalText(150),
  reference: optionalText(80),
  lines: z.array(line).min(2).max(100),
};

const createVoucherSchema = {
  params: branchParams,
  body: z.object({ type: voucherType, ...details }),
} as const;

const updateVoucherSchema = {
  params: voucherParams,
  body: z.object(details),
} as const;

const voucherParamsSchema = { params: voucherParams } as const;

const reasonSchema = {
  params: voucherParams,
  body: z.object({ reason: z.string().trim().min(3).max(500) }),
} as const;

const reverseSchema = {
  params: voucherParams,
  body: z.object({ reason: z.string().trim().min(3).max(500), date }),
} as const;

const listVouchersSchema = {
  params: branchParams,
  query: z
    .object({
      from: date.optional(),
      to: date.optional(),
      type: voucherType.optional(),
      status: voucherStatus.optional(),
      search: z.string().trim().max(100).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(50),
    })
    .refine((query) => !query.from || !query.to || query.from <= query.to, {
      message: "The start date must be on or before the end date",
      path: ["to"],
    }),
} as const;

export {
  createVoucherSchema,
  listVouchersSchema,
  reasonSchema,
  reverseSchema,
  updateVoucherSchema,
  voucherParamsSchema,
};
