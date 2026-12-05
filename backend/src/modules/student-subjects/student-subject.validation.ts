import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const sectionParams = branchParams.extend({ sectionId: z.uuid() });

const choice = z.object({
  classSubjectId: z.uuid(),
  role: z.enum(["OPTIONAL", "FOURTH"]),
});

const optionsSchema = { params: branchParams } as const;
const sectionSchema = { params: sectionParams } as const;

const saveSectionSchema = {
  params: sectionParams,
  body: z.object({
    students: z
      .array(z.object({ enrollmentId: z.uuid(), choices: z.array(choice).max(20) }))
      .min(1)
      .max(500)
      .refine(
        (rows) => new Set(rows.map((row) => row.enrollmentId)).size === rows.length,
        "Each student may appear only once",
      ),
  }),
} as const;

export { optionsSchema, saveSectionSchema, sectionSchema };
