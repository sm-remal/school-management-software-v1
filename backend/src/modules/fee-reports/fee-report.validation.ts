import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use the YYYY-MM format");
const branchParams = z.object({ branchId: z.uuid() });
const noParams = z.object({});

const duesSchema = {
  params: branchParams,
  query: z.object({
    classId: z.uuid().optional(),
    sectionId: z.uuid().optional(),
    upToMonth: month.optional(),
    overdueOnly: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => value === "true"),
    minDue: z.coerce.number().min(0).max(10_000_000).optional(),
  }),
} as const;

// Dues by age: the dues list filters, without the month, and a sort order.
const agingSchema = {
  params: branchParams,
  query: z.object({
    classId: z.uuid().optional(),
    sectionId: z.uuid().optional(),
    overdueOnly: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => value === "true"),
    minDue: z.coerce.number().min(0).max(10_000_000).optional(),
    sort: z.enum(["oldest", "class"]).default("oldest"),
  }),
} as const;

const collectionQuery = z.object({ from: isoDate, to: isoDate });
const collectionSchema = { params: branchParams, query: collectionQuery } as const;
const allCollectionSchema = { params: noParams, query: collectionQuery } as const;

const ledgerSchema = {
  params: branchParams.extend({ studentId: z.uuid() }),
  query: z.object({ academicYearId: z.uuid().optional() }),
} as const;

const monthlyQuery = z.object({ month });
const monthlySchema = { params: branchParams, query: monthlyQuery } as const;
const allMonthlySchema = { params: noParams, query: monthlyQuery } as const;

export {
  agingSchema,
  allCollectionSchema,
  allMonthlySchema,
  collectionSchema,
  duesSchema,
  ledgerSchema,
  monthlySchema,
};
