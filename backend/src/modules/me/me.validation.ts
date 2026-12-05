import { z } from "zod";
import { requiredDate } from "../../utility/fieldSchemas";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable()
    .optional()
    .transform((value) => value ?? null);

const leaveOverviewSchema = {
  query: z.object({
    year: z.coerce
      .number()
      .int()
      .min(2000)
      .max(2100)
      .optional()
      .transform((value) => value ?? new Date().getUTCFullYear()),
  }),
} as const;

const previewSchema = {
  query: z
    .object({ fromDate: requiredDate, toDate: requiredDate })
    .refine((value) => value.toDate >= value.fromDate, {
      message: "The end date must be on or after the start date",
      path: ["toDate"],
    }),
} as const;

const applySchema = {
  body: z
    .object({
      leaveTypeId: z.uuid(),
      fromDate: requiredDate,
      toDate: requiredDate,
      reason: optionalText(500),
    })
    .refine((value) => value.toDate >= value.fromDate, {
      message: "The end date must be on or after the start date",
      path: ["toDate"],
    }),
} as const;

const withdrawSchema = { params: z.object({ requestId: z.uuid() }) } as const;

export { applySchema, leaveOverviewSchema, previewSchema, withdrawSchema };
