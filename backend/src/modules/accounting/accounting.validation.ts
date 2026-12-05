import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const accountParams = branchParams.extend({ accountId: z.uuid() });
const fiscalYearParams = branchParams.extend({ fiscalYearId: z.uuid() });

const date = z.iso.date().transform((value) => new Date(`${value}T00:00:00.000Z`));
// Four digits; the first (1–5) gives the nature.
const code = z
  .string()
  .trim()
  .regex(
    /^[1-5]\d{3}$/,
    "Use four digits starting with 1 (asset), 2 (liability), 3 (fund), 4 (income) or 5 (expense)",
  );
const name = z.string().trim().min(1).max(120);
const accountType = z.enum(["CASH", "BANK", "RECEIVABLE", "PAYABLE", "INCOME", "EXPENSE", "OTHER"]);
// Taka with up to two decimals.
const amount = z
  .number()
  .min(0)
  .max(999_999_999_999)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
    message: "Use at most two decimals",
  });

const hasChange = (body: Record<string, unknown>) =>
  Object.values(body).some((value) => value !== undefined);
const nothingToChange = { message: "Nothing to change" } as const;

const branchSchema = { params: branchParams } as const;

const createAccountSchema = {
  params: branchParams,
  body: z
    .object({
      code,
      name,
      parentId: z.uuid().nullable().default(null),
      isGroup: z.boolean(),
      // A ledger without a type takes its nature's default; a group has none.
      accountType: accountType.nullable().default(null),
    })
    .refine((body) => !body.isGroup || body.accountType === null, {
      message: "A group has no ledger type",
      path: ["accountType"],
    }),
} as const;

const updateAccountSchema = {
  params: accountParams,
  body: z
    .object({
      code: code.optional(),
      name: name.optional(),
      parentId: z.uuid().nullable().optional(),
      accountType: accountType.optional(),
    })
    .refine(hasChange, nothingToChange),
} as const;

const accountParamsSchema = { params: accountParams } as const;

const accountStatusSchema = {
  params: accountParams,
  body: z.object({ isActive: z.boolean() }),
} as const;

const fiscalYearName = z.string().trim().min(1).max(40);

const createFiscalYearSchema = {
  params: branchParams,
  body: z
    .object({ name: fiscalYearName, startDate: date, endDate: date })
    .refine((body) => body.startDate <= body.endDate, {
      message: "The start date must be on or before the end date",
      path: ["endDate"],
    }),
} as const;

const updateFiscalYearSchema = {
  params: fiscalYearParams,
  body: z
    .object({
      name: fiscalYearName.optional(),
      startDate: date.optional(),
      endDate: date.optional(),
      isClosed: z.boolean().optional(),
    })
    .refine(hasChange, nothingToChange),
} as const;

const fiscalYearParamsSchema = { params: fiscalYearParams } as const;

const saveOpeningsSchema = {
  params: fiscalYearParams,
  body: z.object({
    entries: z
      .array(
        z
          .object({ accountId: z.uuid(), debit: amount, credit: amount })
          .refine((entry) => entry.debit === 0 || entry.credit === 0, {
            message: "An opening balance is either a debit or a credit",
          }),
      )
      .min(1)
      .max(2000)
      .refine(
        (entries) => new Set(entries.map((entry) => entry.accountId)).size === entries.length,
        {
          message: "An account appears more than once",
        },
      ),
  }),
} as const;

// The surplus account is optional: 3200 is used when it exists.
const carryForwardSchema = {
  params: fiscalYearParams,
  query: z.object({ surplusAccountId: z.uuid().optional() }),
} as const;

const carryForwardRunSchema = {
  params: fiscalYearParams,
  body: z.object({ surplusAccountId: z.uuid().optional() }),
} as const;

export {
  accountParamsSchema,
  carryForwardRunSchema,
  carryForwardSchema,
  accountStatusSchema,
  branchSchema,
  createAccountSchema,
  createFiscalYearSchema,
  fiscalYearParamsSchema,
  saveOpeningsSchema,
  updateAccountSchema,
  updateFiscalYearSchema,
};
