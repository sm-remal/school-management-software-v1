import { z } from "zod";
import { requiredDate } from "../../utility/fieldSchemas";
import { staffAttendanceStatuses } from "./staff-attendance.interface";

const branchParams = z.object({ branchId: z.uuid() });

const clock = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm (24-hour)")
  .nullable()
  .optional();

const sheetQuerySchema = {
  params: branchParams,
  query: z.object({ date: requiredDate }),
} as const;

const monthlyQuerySchema = {
  params: branchParams,
  query: z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM") }),
} as const;

const saveSheetSchema = {
  params: branchParams,
  body: z
    .object({
      date: requiredDate,
      // Set after the user confirms the holiday warning.
      confirmHoliday: z.boolean().default(false),
      entries: z
        .array(
          z
            .object({
              employeeId: z.uuid(),
              status: z.enum(staffAttendanceStatuses),
              checkIn: clock,
              checkOut: clock,
              remarks: z
                .string()
                .trim()
                .max(200)
                .transform((value) => value || null)
                .nullable()
                .optional(),
            })
            .refine(
              (entry) => !entry.checkIn || !entry.checkOut || entry.checkOut > entry.checkIn,
              { message: "Check-out must be after check-in", path: ["checkOut"] },
            ),
        )
        .min(1, "Mark at least one employee")
        .max(500),
    })
    .refine(
      (value) =>
        new Set(value.entries.map((entry) => entry.employeeId)).size === value.entries.length,
      { message: "An employee appears twice", path: ["entries"] },
    ),
} as const;

export { monthlyQuerySchema, saveSheetSchema, sheetQuerySchema };
