import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const frequency = z.enum(["MONTHLY", "ONE_TIME"]);
const description = z.string().trim().max(500).nullable();
// Taka with up to two decimals.
const amount = z
  .number()
  .min(0)
  .max(10_000_000)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
    message: "Use at most two decimals",
  });

const headParams = z.object({ headId: z.uuid() });

const createHeadSchema = {
  body: z.object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_]{2,20}$/, "Use 2–20 letters, digits or underscores"),
    name: z.string().trim().min(1).max(100),
    description: description.default(null),
    frequency,
    displayOrder: z.number().int().min(0).max(999).default(0),
  }),
} as const;

const updateHeadSchema = {
  params: headParams,
  body: z
    .object({
      name: z.string().trim().min(1).max(100).optional(),
      description: description.optional(),
      frequency: frequency.optional(),
      displayOrder: z.number().int().min(0).max(999).optional(),
      status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
    })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Nothing to change",
    }),
} as const;

const headParamsSchema = { params: headParams } as const;

const feeListSchema = { query: z.object({ date: isoDate.optional() }) } as const;

const rateHistorySchema = {
  query: z.object({ className: z.string().trim().min(1).max(100) }),
} as const;

const setRatesSchema = {
  body: z.object({
    effectiveFrom: isoDate,
    rates: z
      .array(
        z.object({
          feeCategoryId: z.uuid(),
          className: z.string().trim().min(1).max(100),
          amount,
        }),
      )
      .min(1)
      .max(2000),
  }),
} as const;

const rateParamsSchema = { params: z.object({ rateId: z.uuid() }) } as const;

export {
  createHeadSchema,
  feeListSchema,
  headParamsSchema,
  rateHistorySchema,
  rateParamsSchema,
  setRatesSchema,
  updateHeadSchema,
};
