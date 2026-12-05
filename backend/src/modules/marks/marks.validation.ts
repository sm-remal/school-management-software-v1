import { z } from "zod";

const examParams = z.object({ branchId: z.uuid(), examId: z.uuid() });
const sheetParams = examParams.extend({ sectionId: z.uuid(), subjectId: z.uuid() });

const twoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
const marks = z
  .number()
  .min(0)
  .max(300)
  .refine(twoDecimals, { message: "Use at most two decimal places" })
  .nullable();

const entry = z.object({
  studentId: z.uuid(),
  cqMarks: marks,
  mcqMarks: marks,
  isAbsent: z.boolean().default(false),
  remarks: z.string().trim().max(200).nullable().optional(),
});

const reason = z.object({ reason: z.string().trim().min(3).max(500) });

const overviewSchema = { params: examParams } as const;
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

const reasonSchema = { params: sheetParams, body: reason } as const;

export { overviewSchema, reasonSchema, saveSheetSchema, sheetSchema };
