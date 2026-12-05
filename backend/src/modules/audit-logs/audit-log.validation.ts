import { z } from "zod";

// Audit log viewer filters (docs/AUDIT_LOG.md). Dates are Asia/Dhaka days;
// without them the last seven days are shown.

const MAX_RANGE_DAYS = 366;
const DAY_MS = 86_400_000;

const dhakaToday = (): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const daysBefore = (date: string, days: number): string =>
  new Date(new Date(`${date}T00:00:00.000Z`).getTime() - days * DAY_MS).toISOString().slice(0, 10);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || null);

const listAuditLogsSchema = {
  query: z
    .object({
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      branchId: z
        .union([z.uuid(), z.literal("none")])
        .optional()
        .transform((value) => value ?? null),
      module: optionalText(60),
      action: optionalText(80),
      actorId: z
        .uuid()
        .optional()
        .transform((value) => value ?? null),
      entityId: optionalText(80),
      requestId: optionalText(80),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(50),
    })
    .transform((query) => {
      const to = query.to ?? dhakaToday();
      return { ...query, to, from: query.from ?? daysBefore(to, 6) };
    })
    .refine((query) => query.from <= query.to, {
      message: "The start date must not be after the end date",
      path: ["from"],
    })
    .refine(
      (query) =>
        (new Date(query.to).getTime() - new Date(query.from).getTime()) / DAY_MS < MAX_RANGE_DAYS,
      { message: `Choose at most ${MAX_RANGE_DAYS} days`, path: ["from"] },
    ),
} as const;

const auditLogOptionsSchema = {} as const;

// The same filters as the list; page and page size are ignored.
const exportAuditLogsSchema = listAuditLogsSchema;

const historyPage = z.object({ page: z.coerce.number().int().min(1).default(1) });

const studentHistorySchema = {
  params: z.object({ studentId: z.uuid() }),
  query: historyPage,
} as const;

const employeeHistorySchema = {
  params: z.object({ employeeId: z.uuid() }),
  query: historyPage,
} as const;

export {
  auditLogOptionsSchema,
  employeeHistorySchema,
  exportAuditLogsSchema,
  listAuditLogsSchema,
  MAX_RANGE_DAYS,
  studentHistorySchema,
};
