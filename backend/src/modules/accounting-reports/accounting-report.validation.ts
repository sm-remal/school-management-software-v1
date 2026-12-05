import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const date = z.iso.date().transform((value) => new Date(`${value}T00:00:00.000Z`));

const range = z.object({ from: date, to: date }).refine((query) => query.from <= query.to, {
  message: "The start date must be on or before the end date",
  path: ["to"],
});

const ledgerSchema = {
  params: branchParams,
  query: z
    .object({ accountId: z.uuid(), from: date, to: date })
    .refine((query) => query.from <= query.to, {
      message: "The start date must be on or before the end date",
      path: ["to"],
    }),
} as const;

// A cash or bank book: one ledger, or every cash (bank) ledger.
const bookSchema = {
  params: branchParams,
  query: z
    .object({ accountId: z.uuid().optional(), from: date, to: date })
    .refine((query) => query.from <= query.to, {
      message: "The start date must be on or before the end date",
      path: ["to"],
    }),
} as const;

const rangeSchema = { params: branchParams, query: range } as const;
const asOnSchema = { params: branchParams, query: z.object({ date }) } as const;

export { asOnSchema, bookSchema, ledgerSchema, rangeSchema };
