import { z } from "zod";
import { optionalDate } from "../../utility/fieldSchemas";
import { noticeAudiences, noticeStates, noticeTypes } from "./notice.interface";

const branchParams = z.object({ branchId: z.uuid() });
const noticeParams = branchParams.extend({ noticeId: z.uuid() });

const title = z.string().trim().min(3, "Give the notice a title").max(200);
const body = z.string().trim().min(1, "Write the notice").max(10_000);
const audiences = z
  .array(z.enum(noticeAudiences))
  .min(1, "Choose at least one audience")
  .max(noticeAudiences.length)
  .transform((values) => [...new Set(values)]);

const dateRange = (value: {
  publishOn?: Date | null | undefined;
  expiresOn?: Date | null | undefined;
}) => !value.publishOn || !value.expiresOn || value.expiresOn >= value.publishOn;
const rangeMessage = {
  message: "The last day must be on or after the publish date",
  path: ["expiresOn"],
};

const listNoticesSchema = {
  params: branchParams,
  query: z.object({
    state: z.enum(noticeStates).optional(),
    type: z.enum(noticeTypes).optional(),
    search: z
      .string()
      .trim()
      .max(100)
      .transform((value) => value || undefined)
      .optional(),
  }),
} as const;

const createNoticeSchema = {
  params: branchParams,
  body: z
    .object({
      organizationWide: z.boolean().default(false),
      type: z.enum(noticeTypes).default("GENERAL"),
      audiences,
      title,
      body,
      isPinned: z.boolean().default(false),
      isUrgent: z.boolean().default(false),
      publishOn: optionalDate,
      expiresOn: optionalDate,
    })
    .refine(dateRange, rangeMessage),
} as const;

const updateNoticeSchema = {
  params: noticeParams,
  body: z
    .object({
      type: z.enum(noticeTypes).optional(),
      audiences: audiences.optional(),
      title: title.optional(),
      body: body.optional(),
      isPinned: z.boolean().optional(),
      isUrgent: z.boolean().optional(),
      publishOn: optionalDate,
      expiresOn: optionalDate,
    })
    .refine((value) => Object.keys(value).length > 0, { message: "Nothing to change" })
    .refine(dateRange, rangeMessage),
} as const;

const noticeStatusSchema = {
  params: noticeParams,
  // sendSms: on publishing, also send the notice by SMS (docs/SMS.md).
  body: z.object({
    action: z.enum(["publish", "unpublish", "archive"]),
    sendSms: z.boolean().default(false),
  }),
} as const;

const noticeParamsSchema = { params: noticeParams } as const;

export {
  createNoticeSchema,
  listNoticesSchema,
  noticeParamsSchema,
  noticeStatusSchema,
  updateNoticeSchema,
};
