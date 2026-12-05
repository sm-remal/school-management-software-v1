import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const messageParams = branchParams.extend({ messageId: z.uuid() });
const date = z.iso.date().transform((value) => new Date(`${value}T00:00:00.000Z`));
const event = z.enum([
  "ABSENCE",
  "DUES_REMINDER",
  "FEE_RECEIPT",
  "RESULT_PUBLISHED",
  "LEAVE_DECISION",
  "NOTICE",
  "SUBSTITUTE",
  "TEST",
  "BULK",
]);
const status = z.enum(["QUEUED", "PROCESSING", "SENT", "DELIVERED", "FAILED", "CANCELLED"]);
// At most three SMS parts of plain text.
const body = z.string().trim().min(1).max(459);

const templateSchema = {
  params: z.object({ event: event.exclude(["TEST", "BULK"]) }),
  body: z
    .object({ body: body.optional(), isActive: z.boolean().optional() })
    .refine((value) => value.body !== undefined || value.isActive !== undefined, {
      message: "Nothing to change",
    }),
} as const;

const branchSchema = { params: branchParams } as const;

const testSchema = {
  params: branchParams,
  body: z.object({ phone: z.string().trim().min(1).max(20), body }),
} as const;

const listSchema = {
  params: branchParams,
  query: z.object({
    status: status.optional(),
    event: event.optional(),
    from: date.optional(),
    to: date.optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  }),
} as const;

const messageSchema = { params: messageParams } as const;

// The dues list filters (fee reports), and whether to send or only count.
const duesRemindersSchema = {
  params: branchParams,
  body: z.object({
    classId: z.uuid().optional(),
    sectionId: z.uuid().optional(),
    upToMonth: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use the YYYY-MM format")
      .optional(),
    overdueOnly: z.boolean().default(false),
    minDue: z.number().min(0).max(10_000_000).optional(),
    send: z.boolean().default(false),
  }),
} as const;

const audience = z
  .object({
    guardians: z.boolean().default(false),
    classIds: z.array(z.uuid()).max(100).default([]),
    sectionIds: z.array(z.uuid()).max(300).default([]),
    teachers: z.boolean().default(false),
    staff: z.boolean().default(false),
  })
  .refine((value) => value.guardians || value.teachers || value.staff, {
    message: "Choose guardians, teachers or staff",
  });

const bulkPreviewSchema = {
  params: branchParams,
  body: z.object({ audience, body: z.string().trim().max(459).default("") }),
} as const;

const bulkSendSchema = {
  params: branchParams,
  body: z.object({
    audience,
    body,
    name: z
      .string()
      .trim()
      .max(80)
      .nullable()
      .default(null)
      .transform((value) => value || null),
  }),
} as const;

const campaignSchema = { params: branchParams.extend({ campaignId: z.uuid() }) } as const;

export {
  bulkPreviewSchema,
  bulkSendSchema,
  campaignSchema,
  branchSchema,
  duesRemindersSchema,
  listSchema,
  messageSchema,
  templateSchema,
  testSchema,
};
