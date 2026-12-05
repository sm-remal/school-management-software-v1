import { z } from "zod";

const classParams = z.object({
  branchId: z.uuid(),
  academicYearId: z.uuid(),
  classId: z.uuid(),
});
const reasonBody = z.object({ reason: z.string().trim().min(3).max(500) });

const annualSchema = { params: classParams } as const;
const unpublishSchema = { params: classParams, body: reasonBody } as const;
// Promotion approval and withdrawal (part 4) both need a reason.
const promotionSchema = {
  params: classParams.extend({ studentId: z.uuid() }),
  body: reasonBody,
} as const;

export { annualSchema, promotionSchema, unpublishSchema };
