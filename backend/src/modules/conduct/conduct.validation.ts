import { z } from "zod";

const semesterParams = z.object({ branchId: z.uuid(), semesterId: z.uuid() });
const sheetParams = semesterParams.extend({ sectionId: z.uuid() });

const entry = z.object({
  studentId: z.uuid(),
  // null removes the student's grade.
  grade: z.enum(["A", "B", "C", "D"]).nullable(),
  remarks: z.string().trim().max(200).nullable().optional(),
});

const overviewSchema = { params: semesterParams } as const;
const sheetSchema = { params: sheetParams } as const;

const saveSheetSchema = {
  params: sheetParams,
  body: z.object({
    entries: z
      .array(entry)
      .min(1)
      .max(500)
      .refine(
        (rows) => new Set(rows.map((row) => row.studentId)).size === rows.length,
        "Each student may appear only once",
      ),
  }),
} as const;

export { overviewSchema, saveSheetSchema, sheetSchema };
