import { z } from "zod";
import { requiredDate } from "../../utility/fieldSchemas";
import { attendanceStatuses } from "./attendance.interface";

const branchParams = z.object({ branchId: z.uuid() });

const sheetQuerySchema = {
  params: branchParams,
  query: z.object({ sectionId: z.uuid(), date: requiredDate }),
} as const;

const saveSheetSchema = {
  params: branchParams,
  body: z
    .object({
      sectionId: z.uuid(),
      date: requiredDate,
      // Set after the user confirms the holiday warning.
      confirmHoliday: z.boolean().default(false),
      entries: z
        .array(
          z.object({
            studentId: z.uuid(),
            status: z.enum(attendanceStatuses),
            remarks: z
              .string()
              .trim()
              .max(200)
              .transform((value) => value || null)
              .nullable()
              .optional(),
          }),
        )
        .min(1, "Mark at least one student")
        .max(300),
    })
    .refine(
      (value) =>
        new Set(value.entries.map((entry) => entry.studentId)).size === value.entries.length,
      {
        message: "A student appears twice",
        path: ["entries"],
      },
    ),
} as const;

// ----------------------------------------------------------------- reports

const monthlyReportSchema = {
  params: branchParams,
  query: z.object({
    sectionId: z.uuid(),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM"),
  }),
} as const;

const alertsSchema = {
  params: branchParams,
  query: z.object({
    date: requiredDate.optional(),
    classId: z.uuid().optional(),
    sectionId: z.uuid().optional(),
    minStreak: z.coerce.number().int().min(2).max(30).default(3),
    belowPercent: z.coerce.number().int().min(1).max(100).default(75),
  }),
} as const;

const studentReportSchema = {
  params: branchParams.extend({ studentId: z.uuid() }),
  query: z.object({ academicYearId: z.uuid().optional() }),
} as const;

export {
  alertsSchema,
  monthlyReportSchema,
  saveSheetSchema,
  sheetQuerySchema,
  studentReportSchema,
};
