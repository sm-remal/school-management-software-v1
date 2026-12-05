import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .default(null)
    .transform((value) => value || null);

const branchParams = z.object({ branchId: z.uuid() });
const certificateParams = z.object({ branchId: z.uuid(), issueId: z.uuid() });

const checkSchema = { params: z.object({ branchId: z.uuid(), studentId: z.uuid() }) } as const;

// A public examination, typed in by hand on a testimonial.
const exam = z.object({
  name: z.string().trim().min(2).max(100),
  board: optionalText(100),
  year: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Give the year as four digits"),
  roll: optionalText(30),
  registrationNo: optionalText(30),
  result: optionalText(30),
});

const issueSchema = {
  params: branchParams,
  body: z.object({
    kind: z.enum(["TESTIMONIAL", "STUDENTSHIP", "TRANSCRIPT"]),
    studentId: z.uuid(),
    conduct: z.string().trim().max(100).default("Good"),
    purpose: optionalText(200),
    exam: exam.nullable().default(null),
    // Transcripts: the years to print; omitted or null for every published year.
    academicYearIds: z
      .array(z.uuid())
      .min(1)
      .max(20)
      .nullable()
      .default(null)
      .transform((ids) => (ids ? [...new Set(ids)] : null)),
  }),
} as const;

const listSchema = { params: branchParams } as const;
const certificateSchema = { params: certificateParams } as const;
const cancelSchema = {
  params: certificateParams,
  body: z.object({ reason: z.string().trim().min(3).max(500) }),
} as const;

export { cancelSchema, certificateSchema, checkSchema, issueSchema, listSchema };
