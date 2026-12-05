import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const years = { fromYearId: z.uuid(), toYearId: z.uuid() };
const reason = z.string().trim().min(3).max(500);

const planSchema = { params: branchParams, query: z.object(years) } as const;

const runBody = z.object({
  ...years,
  classId: z.uuid(),
  // A chosen next class; null: this is the last class (promoted students graduate).
  targetClassId: z.uuid().nullable().optional(),
  // For a class with no annual result: promote everyone, with a reason.
  promoteAllReason: reason.optional(),
  decisions: z
    .array(z.object({ studentId: z.uuid(), action: z.enum(["PROMOTE", "REPEAT", "SKIP"]) }))
    .max(1000)
    .optional(),
});

const previewSchema = { params: branchParams, body: runBody } as const;
const runSchema = { params: branchParams, body: runBody } as const;

const undoSchema = {
  params: branchParams,
  body: z.object({ ...years, classId: z.uuid(), reason }),
} as const;

export { planSchema, previewSchema, runSchema, undoSchema };
