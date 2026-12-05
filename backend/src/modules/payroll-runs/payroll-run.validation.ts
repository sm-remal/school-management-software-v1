import { z } from "zod";

const month = z.string().regex(/^(20\d{2}|21\d{2})-(0[1-9]|1[0-2])$/, "Use the YYYY-MM format");
const reason = z.string().trim().min(3).max(500);

const branchParams = z.object({ branchId: z.uuid() });
const monthParams = z.object({ branchId: z.uuid(), month });

const listSchema = { params: branchParams } as const;
const monthSchema = { params: monthParams } as const;

// Step 5 (Phase 10.5).
const submitSchema = {
  params: monthParams,
  body: z.object({ note: z.string().trim().max(500).nullable().default(null) }),
} as const;
const reasonSchema = { params: monthParams, body: z.object({ reason }) } as const;

export { listSchema, monthSchema, reasonSchema, submitSchema };
