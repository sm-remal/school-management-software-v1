import { z } from "zod";

const reason = z.string().trim().min(3).max(500);
const examParams = z.object({ branchId: z.uuid(), examId: z.uuid() });

const admitCardsSchema = {
  params: examParams,
  query: z.object({ sectionId: z.uuid().optional() }),
} as const;

const issueAdmitCardsSchema = {
  params: examParams,
  body: z.object({
    sectionId: z.uuid().optional(),
    studentIds: z.array(z.uuid()).min(1).max(500).optional(),
  }),
} as const;

const waiveSchema = {
  params: z.object({ branchId: z.uuid() }),
  body: z
    .object({
      kind: z.enum(["ADMIT_CARD", "EXAM_RESULT", "ANNUAL_RESULT"]),
      examId: z.uuid().optional(),
      academicYearId: z.uuid().optional(),
      studentId: z.uuid(),
      reason,
    })
    .refine(
      (value) =>
        value.kind === "ANNUAL_RESULT"
          ? value.academicYearId !== undefined && value.examId === undefined
          : value.examId !== undefined && value.academicYearId === undefined,
      { message: "An annual waiver names a year; the others name an exam" },
    ),
} as const;

const withdrawSchema = {
  params: z.object({ branchId: z.uuid(), waiverId: z.uuid() }),
  body: z.object({ reason }),
} as const;

export { admitCardsSchema, issueAdmitCardsSchema, waiveSchema, withdrawSchema };
