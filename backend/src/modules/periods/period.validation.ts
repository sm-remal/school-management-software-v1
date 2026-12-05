import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const periodParams = branchParams.extend({ periodId: z.uuid() });

// 24-hour HH:MM, matching the Period_*_time_format_check database constraints.
const time = z
  .string()
  .trim()
  .regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/, "Use 24-hour HH:MM time");

const fields = {
  name: z.string().trim().min(1).max(60),
  periodNo: z.int().min(1).max(50),
  startTime: time,
  endTime: time,
  isBreak: z.boolean(),
};

const timeOrder = (value: { startTime?: string | undefined; endTime?: string | undefined }) =>
  value.startTime === undefined || value.endTime === undefined || value.startTime < value.endTime;

const createPeriodSchema = {
  params: branchParams,
  body: z
    .object({ ...fields, isBreak: fields.isBreak.optional() })
    .refine(timeOrder, { message: "End time must be after start time", path: ["endTime"] }),
} as const;

const updatePeriodSchema = {
  params: periodParams,
  body: z
    .object({
      name: fields.name.optional(),
      periodNo: fields.periodNo.optional(),
      startTime: fields.startTime.optional(),
      endTime: fields.endTime.optional(),
      isBreak: fields.isBreak.optional(),
    })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Provide at least one period field to update",
    })
    .refine(timeOrder, { message: "End time must be after start time", path: ["endTime"] }),
} as const;

const listPeriodsSchema = { params: branchParams } as const;
const periodParamsSchema = { params: periodParams } as const;

export { createPeriodSchema, listPeriodsSchema, periodParamsSchema, updatePeriodSchema };
