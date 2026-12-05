import { z } from "zod";

const examParams = z.object({ branchId: z.uuid(), examId: z.uuid() });

const examResultSchema = { params: examParams } as const;

const unpublishSchema = {
  params: examParams,
  body: z.object({ reason: z.string().trim().min(3).max(500) }),
} as const;

export { examResultSchema, unpublishSchema };
