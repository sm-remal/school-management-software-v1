import { z } from "zod";

const reportCardSchema = {
  params: z.object({
    branchId: z.uuid(),
    academicYearId: z.uuid(),
    classId: z.uuid(),
  }),
  query: z.object({
    sectionId: z.uuid().optional(),
    studentId: z.uuid().optional(),
  }),
} as const;

export { reportCardSchema };
