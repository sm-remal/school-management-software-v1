import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const month = z.string().regex(/^(20\d{2}|21\d{2})-(0[1-9]|1[0-2])$/, "Use the YYYY-MM format");
const year = z.coerce.number().int().min(2000).max(2199);
const branchParams = z.object({ branchId: z.uuid() });

const monthlySchema = { params: branchParams, query: z.object({ month }) } as const;
const yearlySchema = { params: branchParams, query: z.object({ year }) } as const;
const componentSchema = {
  params: branchParams,
  // A salary component's id, or ABSENCE or ADVANCE.
  query: z.object({ year, component: z.union([z.uuid(), z.enum(["ABSENCE", "ADVANCE"])]) }),
} as const;
const employeeSchema = {
  params: z.object({ branchId: z.uuid(), employeeId: z.uuid() }),
  query: z.object({ year }),
} as const;
const paymentsSchema = {
  params: branchParams,
  query: z.object({ from: isoDate, to: isoDate }),
} as const;
const advancesSchema = {
  params: branchParams,
  query: z.object({ year: year.optional() }),
} as const;
const allSchema = { query: z.object({ month }) } as const;

export {
  advancesSchema,
  allSchema,
  componentSchema,
  employeeSchema,
  monthlySchema,
  paymentsSchema,
  yearlySchema,
};
