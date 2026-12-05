import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const note = z.string().trim().max(300).nullable().default(null);
// Taka (or percent) with up to two decimals. A percent is also checked
// against 100 by the service, which knows the component.
const value = z
  .number()
  .min(0)
  .max(1_000_000)
  .refine((entry) => Math.abs(entry * 100 - Math.round(entry * 100)) < 1e-6, {
    message: "Use at most two decimals",
  });

const branchParams = z.object({ branchId: z.uuid() });
const employeeParams = z.object({ branchId: z.uuid(), employeeId: z.uuid() });

const assignBody = z.object({
  structureId: z.uuid(),
  effectiveFrom: isoDate,
  note,
  values: z
    .array(z.object({ componentId: z.uuid(), value }))
    .max(100)
    .default([]),
});

const overviewSchema = {
  params: branchParams,
  query: z.object({ date: isoDate.optional() }),
} as const;

const employeeSalarySchema = {
  params: employeeParams,
  query: z.object({ date: isoDate.optional() }),
} as const;

const assignSchema = { params: employeeParams, body: assignBody } as const;

const assignManySchema = {
  params: branchParams,
  body: z.object({
    employeeIds: z.array(z.uuid()).min(1).max(500),
    structureId: z.uuid(),
    effectiveFrom: isoDate,
    note,
  }),
} as const;

const assignmentParamsSchema = {
  params: z.object({ branchId: z.uuid(), assignmentId: z.uuid() }),
} as const;

export {
  assignManySchema,
  assignmentParamsSchema,
  assignSchema,
  employeeSalarySchema,
  overviewSchema,
};
