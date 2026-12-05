import { z } from "zod";

const summarySchema = {
  query: z.object({ branchId: z.uuid().optional() }),
} as const;

export { summarySchema };
