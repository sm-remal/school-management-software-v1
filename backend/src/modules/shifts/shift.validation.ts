import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const shiftParams = branchParams.extend({ shiftId: z.uuid() });
const day = z.enum(["SATURDAY", "SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"]);
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use the 24-hour HH:mm format")
  .nullable()
  .optional();
const code = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Z0-9][A-Z0-9_-]*$/)
  .transform((value) => value.toUpperCase());

const fields = {
  name: z.string().trim().min(1).max(120),
  code,
  workingDays: z.array(day).default([]),
  offDays: z.array(day).default([]),
  startTime: time,
  endTime: time,
  lateAfter: time,
  earlyLeaveBefore: time,
};

const createShiftSchema = {
  params: branchParams,
  body: z.object(fields),
} as const;

const updateShiftSchema = {
  params: shiftParams,
  body: z
    .object({
      name: fields.name.optional(),
      code: fields.code.optional(),
      workingDays: z.array(day).optional(),
      offDays: z.array(day).optional(),
      startTime: time,
      endTime: time,
      lateAfter: time,
      earlyLeaveBefore: time,
    })
    .refine(
      (value) => Object.values(value).some((entry) => entry !== undefined),
      "Provide at least one shift field to update",
    ),
} as const;

const shiftParamsSchema = { params: shiftParams } as const;
const listShiftsSchema = {
  params: branchParams,
  query: z.object({ status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional() }),
} as const;

export { createShiftSchema, listShiftsSchema, shiftParamsSchema, updateShiftSchema };
