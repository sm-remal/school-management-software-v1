import type { Prisma } from "../../../generated/prisma/client";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type {
  AuditContext,
  AutomaticEvent,
  BulkAudience,
  MessageEvent,
  MessageFilters,
  MessageStatus,
  NewMessage,
  QueueRequest,
  SmsMessage,
  SmsRepository,
  SmsTemplate,
  TemplateChanges,
} from "./sms.interface";
import {
  allowedPlaceholders,
  inQuietHours,
  nextSendTime,
  normalizeMobile,
  QUIET_FROM_HOUR,
  QUIET_UNTIL_HOUR,
  renderTemplate,
  smsParts,
  unknownPlaceholders,
} from "./sms.text";

// SMS step 12a: templates, the outbox and its log. See docs/SMS.md.
// - Messages wait in OutboundMessage (QUEUED) and the worker sends them.
// - Each automatic message has one global template that can be switched on
//   or off; all start switched off.
// - A message without a valid Bangladeshi mobile number is logged as FAILED
//   and never sent.

const fail = (status: number, code: string, message: string): AppError =>
  new AppError(status, message, { code });

// ------------------------------------------------------------- repository

const templateSelect = { id: true, event: true, name: true, body: true, isActive: true } as const;
type TemplateRow = Prisma.MessageTemplateGetPayload<{ select: typeof templateSelect }>;
const toTemplate = (row: TemplateRow): SmsTemplate => ({
  id: row.id,
  event: row.event ?? "TEST",
  name: row.name,
  body: row.body,
  isActive: row.isActive,
});

const messageSelect = {
  id: true,
  branchId: true,
  event: true,
  recipientType: true,
  recipientId: true,
  recipient: true,
  body: true,
  status: true,
  provider: true,
  providerMessageId: true,
  attempts: true,
  scheduledAt: true,
  sentAt: true,
  lastError: true,
  relatedEntity: true,
  relatedEntityId: true,
  createdAt: true,
  createdBy: { select: { name: true } },
} as const;
type MessageRow = Prisma.OutboundMessageGetPayload<{ select: typeof messageSelect }>;
const toMessage = (row: MessageRow): SmsMessage => ({
  id: row.id,
  branchId: row.branchId,
  event: row.event,
  recipientType: row.recipientType,
  recipientId: row.recipientId,
  recipient: row.recipient,
  body: row.body,
  status: row.status,
  provider: row.provider,
  providerMessageId: row.providerMessageId,
  attempts: row.attempts,
  scheduledAt: row.scheduledAt,
  sentAt: row.sentAt,
  lastError: row.lastError,
  relatedEntity: row.relatedEntity,
  relatedEntityId: row.relatedEntityId,
  createdAt: row.createdAt,
  createdByName: row.createdBy?.name ?? null,
});

const globalTemplate = (event: MessageEvent): Prisma.MessageTemplateWhereInput => ({
  branchId: null,
  channel: "SMS",
  event,
});

const prismaSmsRepository: SmsRepository = {
  async listTemplates() {
    const rows = await prisma.messageTemplate.findMany({
      where: { branchId: null, channel: "SMS", event: { not: null } },
      select: templateSelect,
      orderBy: { name: "asc" },
    });
    return rows.map(toTemplate);
  },
  async findTemplate(event) {
    const row = await prisma.messageTemplate.findFirst({
      where: globalTemplate(event),
      select: templateSelect,
    });
    return row ? toTemplate(row) : null;
  },
  async updateTemplate(event, changes) {
    const row = await prisma.messageTemplate.findFirst({
      where: globalTemplate(event),
      select: { id: true },
    });
    if (!row) throw fail(404, "SMS_TEMPLATE_NOT_FOUND", "The template was not found");
    const updated = await prisma.messageTemplate.update({
      where: { id: row.id },
      data: {
        ...(changes.body === undefined ? {} : { body: changes.body }),
        ...(changes.isActive === undefined ? {} : { isActive: changes.isActive }),
      },
      select: templateSelect,
    });
    return toTemplate(updated);
  },
  async create(message) {
    const row = await prisma.outboundMessage.create({
      data: { channel: "SMS", ...message },
      select: messageSelect,
    });
    return toMessage(row);
  },
  async createMany(messages) {
    if (messages.length === 0) return 0;
    const result = await prisma.outboundMessage.createMany({
      data: messages.map((message) => ({ channel: "SMS" as const, ...message })),
    });
    return result.count;
  },
  async cancelRelated(event, relatedEntity, relatedEntityIds) {
    if (relatedEntityIds.length === 0) return 0;
    const result = await prisma.outboundMessage.updateMany({
      where: {
        channel: "SMS",
        event,
        status: "QUEUED",
        relatedEntity,
        relatedEntityId: { in: [...relatedEntityIds] },
      },
      data: { status: "CANCELLED" },
    });
    return result.count;
  },
  async bulkRecipients(branchId, audience) {
    const recipients: {
      recipientType: "GUARDIAN" | "EMPLOYEE";
      recipientId: string | null;
      phone: string | null;
    }[] = [];
    if (audience.guardians) {
      const students = await prisma.student.findMany({
        where: {
          branchId,
          status: "ACTIVE",
          enrollments: {
            some: {
              status: "ACTIVE",
              ...(audience.classIds.length > 0 ? { classId: { in: [...audience.classIds] } } : {}),
              ...(audience.sectionIds.length > 0
                ? { sectionId: { in: [...audience.sectionIds] } }
                : {}),
            },
          },
        },
        select: {
          guardians: {
            select: { isPrimary: true, guardian: { select: { id: true, phone: true } } },
          },
        },
      });
      for (const student of students) {
        const main =
          student.guardians.find((link) => link.isPrimary) ??
          student.guardians.find((link) => link.guardian.phone) ??
          null;
        recipients.push({
          recipientType: "GUARDIAN",
          recipientId: main?.guardian.id ?? null,
          phone: main?.guardian.phone ?? null,
        });
      }
    }
    if (audience.teachers || audience.staff) {
      const employees = await prisma.employee.findMany({
        where: {
          branchId,
          status: "ACTIVE",
          ...(audience.teachers && audience.staff
            ? {}
            : audience.teachers
              ? { employeeType: "TEACHER" }
              : { employeeType: { not: "TEACHER" } }),
        },
        select: { id: true, phone: true },
      });
      for (const employee of employees) {
        recipients.push({
          recipientType: "EMPLOYEE",
          recipientId: employee.id,
          phone: employee.phone,
        });
      }
    }
    return recipients;
  },
  async createCampaign(data) {
    const row = await prisma.messageCampaign.create({
      data: {
        branchId: data.branchId,
        channel: "SMS",
        name: data.name,
        body: data.body,
        audienceFilter: { ...data.audience },
        status: "PROCESSING",
        totalRecipients: data.totalRecipients,
        createdById: data.createdById,
      },
      select: { id: true },
    });
    return row.id;
  },
  async listCampaigns(branchId, limit) {
    const campaigns = await prisma.messageCampaign.findMany({
      where: { branchId, channel: "SMS" },
      select: {
        id: true,
        name: true,
        body: true,
        audienceFilter: true,
        status: true,
        totalRecipients: true,
        createdAt: true,
        createdBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    const counts =
      campaigns.length > 0
        ? await prisma.outboundMessage.groupBy({
            by: ["campaignId", "status"],
            where: { campaignId: { in: campaigns.map((campaign) => campaign.id) } },
            _count: { _all: true },
          })
        : [];
    return campaigns.map((campaign) => ({
      id: campaign.id,
      name: campaign.name,
      body: campaign.body,
      audience: campaign.audienceFilter,
      status: campaign.status,
      totalRecipients: campaign.totalRecipients,
      createdAt: campaign.createdAt,
      createdByName: campaign.createdBy?.name ?? null,
      counts: Object.fromEntries(
        counts
          .filter((row) => row.campaignId === campaign.id)
          .map((row) => [row.status, row._count._all]),
      ),
    }));
  },
  async findCampaignBranch(campaignId) {
    const row = await prisma.messageCampaign.findUnique({
      where: { id: campaignId },
      select: { branchId: true },
    });
    return row?.branchId ?? null;
  },
  async cancelCampaign(campaignId) {
    const [cancelled] = await prisma.$transaction([
      prisma.outboundMessage.updateMany({
        where: { campaignId, status: "QUEUED" },
        data: { status: "CANCELLED" },
      }),
      prisma.messageCampaign.update({ where: { id: campaignId }, data: { status: "CANCELLED" } }),
    ]);
    return cancelled.count;
  },
  async find(messageId) {
    const row = await prisma.outboundMessage.findUnique({
      where: { id: messageId },
      select: messageSelect,
    });
    return row ? toMessage(row) : null;
  },
  async list(branchId, filters) {
    const where: Prisma.OutboundMessageWhereInput = {
      branchId,
      channel: "SMS",
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.event ? { event: filters.event } : {}),
      ...(filters.from || filters.to
        ? {
            createdAt: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lt: new Date(filters.to.getTime() + 24 * 60 * 60 * 1000) } : {}),
            },
          }
        : {}),
      ...(filters.search
        ? {
            OR: [
              { recipient: { contains: filters.search } },
              { body: { contains: filters.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.outboundMessage.findMany({
        where,
        select: messageSelect,
        orderBy: { createdAt: "desc" },
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
      prisma.outboundMessage.count({ where }),
    ]);
    return { items: rows.map(toMessage), total };
  },
  async countByStatus(branchId) {
    const rows = await prisma.outboundMessage.groupBy({
      by: ["status"],
      where: { branchId, channel: "SMS" },
      _count: { _all: true },
    });
    return Object.fromEntries(rows.map((row) => [row.status, row._count._all])) as Partial<
      Record<MessageStatus, number>
    >;
  },
  async retry(messageId, at) {
    const updated = await prisma.outboundMessage.updateMany({
      where: { id: messageId, status: "FAILED" },
      data: { status: "QUEUED", attempts: 0, lastError: null, scheduledAt: at },
    });
    return updated.count > 0;
  },
  async cancel(messageId) {
    const updated = await prisma.outboundMessage.updateMany({
      where: { id: messageId, status: "QUEUED" },
      data: { status: "CANCELLED" },
    });
    return updated.count > 0;
  },
  async dueIds(now, limit) {
    const rows = await prisma.outboundMessage.findMany({
      where: {
        channel: "SMS",
        status: "QUEUED",
        OR: [{ scheduledAt: null }, { scheduledAt: { lte: now } }],
      },
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
    return rows.map((row) => row.id);
  },
  async claim(messageId, now) {
    // scheduledAt records when the worker took it, to find stuck messages.
    const updated = await prisma.outboundMessage.updateMany({
      where: { id: messageId, status: "QUEUED" },
      data: { status: "PROCESSING", scheduledAt: now },
    });
    return updated.count > 0;
  },
  async markSent(messageId, provider, providerMessageId, at) {
    await prisma.outboundMessage.update({
      where: { id: messageId },
      data: {
        status: "SENT",
        provider,
        providerMessageId,
        sentAt: at,
        lastError: null,
        attempts: { increment: 1 },
      },
    });
  },
  async markFailed(messageId, error, retryAt) {
    await prisma.outboundMessage.update({
      where: { id: messageId },
      data: {
        status: retryAt ? "QUEUED" : "FAILED",
        lastError: error,
        scheduledAt: retryAt,
        attempts: { increment: 1 },
      },
    });
  },
  async releaseStale(before) {
    const updated = await prisma.outboundMessage.updateMany({
      where: { channel: "SMS", status: "PROCESSING", scheduledAt: { lt: before } },
      data: { status: "QUEUED", scheduledAt: null },
    });
    return updated.count;
  },
};

// ---------------------------------------------------------------- service

const messageView = (message: SmsMessage) => ({
  ...message,
  scheduledAt: message.scheduledAt?.toISOString() ?? null,
  sentAt: message.sentAt?.toISOString() ?? null,
  createdAt: message.createdAt.toISOString(),
  ...smsParts(message.body),
});

const templateView = (template: SmsTemplate) => ({
  ...template,
  placeholders: allowedPlaceholders(template.event),
  ...smsParts(template.body),
});

// One student owing fees, as the dues list gives it.
type DueStudent = Readonly<{
  studentId: string;
  name: string;
  className: string | null;
  guardianPhone: string | null;
  due: number;
}>;

type DuesFilter = Readonly<{
  classId?: string | undefined;
  sectionId?: string | undefined;
  upToMonth?: string | undefined;
  overdueOnly?: boolean | undefined;
  minDue?: number | undefined;
}>;

type SmsServiceOptions = Readonly<{
  repository?: SmsRepository;
  audit?: AuditServiceOptions;
  now?: () => Date;
  provider?: string;
  // The dues list (fee reports) and the names for {schoolName} and
  // {branchName}; replaceable in tests.
  duesFor?: (branchId: string, filter: DuesFilter) => Promise<readonly DueStudent[]>;
  namesFor?: (branchId: string) => Promise<Readonly<{ schoolName: string; branchName: string }>>;
}>;

const prismaDues = async (branchId: string, filter: DuesFilter): Promise<readonly DueStudent[]> => {
  // Loaded here so fee reports and SMS do not load each other at start.
  const { feeReportService } = await import("../fee-reports/fee-report.service");
  return (await feeReportService.dues(branchId, filter)).rows;
};

const prismaNames = async (branchId: string) => {
  const [organization, branch] = await Promise.all([
    prisma.organization.findFirst({ select: { name: true } }),
    prisma.branch.findUnique({ where: { id: branchId }, select: { name: true } }),
  ]);
  return { schoolName: organization?.name ?? "", branchName: branch?.name ?? "" };
};

const createSmsService = (options: SmsServiceOptions = {}) => {
  const repository = options.repository ?? prismaSmsRepository;
  const now = options.now ?? (() => new Date());
  const provider = options.provider ?? config.sms_provider;
  const duesFor = options.duesFor ?? prismaDues;
  const namesFor = options.namesFor ?? prismaNames;

  const audit = (
    context: AuditContext,
    branchId: string | null,
    action: string,
    entityType: string,
    entityId: string,
    data: Readonly<{ beforeData?: Record<string, unknown>; afterData?: Record<string, unknown> }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "communication",
        branchId,
        entityType,
        entityId,
        ...(data.beforeData ? { beforeData: data.beforeData } : {}),
        ...(data.afterData ? { afterData: data.afterData } : {}),
      },
      options.audit,
    );

  const messageOf = async (branchId: string, messageId: string): Promise<SmsMessage> => {
    const message = await repository.find(messageId);
    if (!message || message.branchId !== branchId) {
      throw fail(404, "SMS_MESSAGE_NOT_FOUND", "The message was not found");
    }
    return message;
  };

  const templates = async () => (await repository.listTemplates()).map(templateView);

  const updateTemplate = async (
    event: MessageEvent,
    changes: TemplateChanges,
    context: AuditContext,
  ) => {
    if (event === "TEST" || event === "BULK") {
      throw fail(404, "SMS_TEMPLATE_NOT_FOUND", "The template was not found");
    }
    const before = await repository.findTemplate(event);
    if (!before) throw fail(404, "SMS_TEMPLATE_NOT_FOUND", "The template was not found");
    if (changes.body !== undefined) {
      const unknown = unknownPlaceholders(event, changes.body);
      if (unknown.length > 0) {
        throw new AppError(422, "The template uses words it cannot fill", {
          code: "SMS_TEMPLATE_PLACEHOLDER",
          details: unknown.map((name) => `{${name}} is not known for this message.`),
        });
      }
    }
    const template = await repository.updateTemplate(event, changes);
    await audit(context, null, "SMS_TEMPLATE_UPDATED", "MessageTemplate", template.id, {
      beforeData: { event, body: before.body, isActive: before.isActive },
      afterData: { event, body: template.body, isActive: template.isActive },
    });
    return templateView(template);
  };

  // Queues an automatic message (step 12b). Returns null when the event's
  // template is switched off, so nothing is made.
  const queue = async (event: AutomaticEvent, request: QueueRequest) => {
    const template = await repository.findTemplate(event);
    if (!template?.isActive) return null;
    const mobile = normalizeMobile(request.phone);
    const message: NewMessage = {
      branchId: request.branchId,
      event,
      templateId: template.id,
      recipientType: request.recipientType,
      recipientId: request.recipientId,
      recipient: mobile ?? (request.phone?.trim() || "—"),
      body: renderTemplate(template.body, request.values),
      status: mobile ? "QUEUED" : "FAILED",
      lastError: mobile ? null : "No valid mobile number",
      scheduledAt: nextSendTime(now()),
      relatedEntity: request.relatedEntity,
      relatedEntityId: request.relatedEntityId,
      createdById: request.createdById,
    };
    return messageView(await repository.create(message));
  };

  // Queues many automatic messages of one event in one write. Returns null
  // when the event is switched off, else how many were made and how many
  // had no valid number. delayMs holds them back (before quiet hours apply).
  const queueMany = async (
    event: AutomaticEvent,
    requests: readonly QueueRequest[],
    delayMs = 0,
  ) => {
    const template = await repository.findTemplate(event);
    if (!template?.isActive) return null;
    const at = nextSendTime(new Date(now().getTime() + delayMs));
    const messages: NewMessage[] = requests.map((request) => {
      const mobile = normalizeMobile(request.phone);
      return {
        branchId: request.branchId,
        event,
        templateId: template.id,
        recipientType: request.recipientType,
        recipientId: request.recipientId,
        recipient: mobile ?? (request.phone?.trim() || "—"),
        body: renderTemplate(template.body, request.values),
        status: mobile ? "QUEUED" : "FAILED",
        lastError: mobile ? null : "No valid mobile number",
        scheduledAt: at,
        relatedEntity: request.relatedEntity,
        relatedEntityId: request.relatedEntityId,
        createdById: request.createdById,
      };
    });
    await repository.createMany(messages);
    return {
      made: messages.length,
      withoutNumber: messages.filter((message) => message.status === "FAILED").length,
    };
  };

  const cancelRelated = (
    event: MessageEvent,
    relatedEntity: string,
    relatedEntityIds: readonly string[],
  ) => repository.cancelRelated(event, relatedEntity, relatedEntityIds);

  const sendTest = async (branchId: string, phone: string, body: string, context: AuditContext) => {
    const mobile = normalizeMobile(phone);
    if (!mobile) {
      throw fail(400, "SMS_PHONE_INVALID", "Enter a Bangladeshi mobile number such as 01712345678");
    }
    const message = await repository.create({
      branchId,
      event: "TEST",
      templateId: null,
      recipientType: "OTHER",
      recipientId: null,
      recipient: mobile,
      body,
      status: "QUEUED",
      lastError: null,
      scheduledAt: nextSendTime(now()),
      relatedEntity: null,
      relatedEntityId: null,
      createdById: context.actorId,
    });
    await audit(context, branchId, "SMS_TEST_QUEUED", "OutboundMessage", message.id, {
      afterData: { recipient: mobile, characters: smsParts(body).characters },
    });
    return messageView(message);
  };

  const list = async (branchId: string, filters: MessageFilters) => {
    const result = await repository.list(branchId, filters);
    return {
      items: result.items.map(messageView),
      total: result.total,
      page: filters.page,
      pageSize: filters.pageSize,
    };
  };

  const status = async (branchId: string) => {
    const at = now();
    return {
      provider,
      sending: provider !== "off",
      quietHours: `${String(QUIET_FROM_HOUR).padStart(2, "0")}:00–${String(QUIET_UNTIL_HOUR).padStart(2, "0")}:00`,
      quietNow: inQuietHours(at),
      counts: await repository.countByStatus(branchId),
    };
  };

  const retry = async (branchId: string, messageId: string, context: AuditContext) => {
    const message = await messageOf(branchId, messageId);
    if (message.status !== "FAILED") {
      throw fail(409, "SMS_NOT_FAILED", "Only a failed message can be sent again");
    }
    if (!normalizeMobile(message.recipient)) {
      throw fail(
        409,
        "SMS_PHONE_INVALID",
        "The message has no valid mobile number; fix the number and make it again",
      );
    }
    if (!(await repository.retry(messageId, nextSendTime(now())))) {
      throw fail(409, "SMS_NOT_FAILED", "Only a failed message can be sent again");
    }
    await audit(context, branchId, "SMS_RETRIED", "OutboundMessage", messageId, {
      afterData: { recipient: message.recipient, event: message.event },
    });
    return messageView((await repository.find(messageId)) ?? message);
  };

  const cancel = async (branchId: string, messageId: string, context: AuditContext) => {
    const message = await messageOf(branchId, messageId);
    if (message.status !== "QUEUED" || !(await repository.cancel(messageId))) {
      throw fail(409, "SMS_NOT_QUEUED", "Only a message still waiting to be sent can be cancelled");
    }
    await audit(context, branchId, "SMS_CANCELLED", "OutboundMessage", messageId, {
      afterData: { recipient: message.recipient, event: message.event },
    });
    return messageView((await repository.find(messageId)) ?? message);
  };

  // Dues reminders (step 12b): one message to each listed student's main
  // guardian with that student's due amount. Without send, only counts.
  const duesReminders = async (
    branchId: string,
    filter: DuesFilter,
    send: boolean,
    context: AuditContext,
  ) => {
    const template = await repository.findTemplate("DUES_REMINDER");
    if (!template?.isActive) {
      throw fail(409, "SMS_EVENT_OFF", "Switch on the fee dues reminder in SMS settings first");
    }
    const [rows, common] = await Promise.all([duesFor(branchId, filter), namesFor(branchId)]);
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(now());
    const requests: QueueRequest[] = rows.map((row) => ({
      branchId,
      recipientType: "GUARDIAN",
      recipientId: null,
      phone: row.guardianPhone,
      values: {
        ...common,
        studentName: row.name,
        className: row.className ?? "",
        amount: row.due,
        date,
      },
      relatedEntity: "Student",
      relatedEntityId: row.studentId,
      createdById: context.actorId,
    }));
    const withNumber = requests.filter((request) => normalizeMobile(request.phone) !== null).length;
    const first = requests[0];
    const summary = {
      students: requests.length,
      withNumber,
      withoutNumber: requests.length - withNumber,
      totalDue: Math.round(rows.reduce((sum, row) => sum + row.due, 0) * 100) / 100,
      sample: first ? renderTemplate(template.body, first.values) : null,
    };
    if (!send) return { ...summary, queued: 0 };
    if (requests.length > 2000) {
      throw fail(
        422,
        "SMS_TOO_MANY",
        "At most 2,000 reminders at a time; narrow the list by class",
      );
    }
    const result = await queueMany("DUES_REMINDER", requests);
    await audit(context, branchId, "SMS_DUES_REMINDERS_QUEUED", "Branch", branchId, {
      afterData: { ...filter, students: summary.students, withoutNumber: summary.withoutNumber },
    });
    return { ...summary, queued: result ? result.made - result.withoutNumber : 0 };
  };

  // ------------------------------------------------------------ Bulk SMS

  const BULK_LIMIT = 2000;

  // The valid numbers an audience reaches, each once (siblings share a
  // guardian; a teacher may also be a guardian).
  const bulkPlan = async (branchId: string, audience: BulkAudience) => {
    if (!audience.guardians && !audience.teachers && !audience.staff) {
      throw fail(422, "SMS_BULK_NO_AUDIENCE", "Choose guardians, teachers or staff");
    }
    const people = await repository.bulkRecipients(branchId, audience);
    const seen = new Set<string>();
    const reach: {
      recipientType: "GUARDIAN" | "EMPLOYEE" | "OTHER" | "STUDENT";
      recipientId: string | null;
      mobile: string;
    }[] = [];
    let withoutNumber = 0;
    for (const person of people) {
      const mobile = normalizeMobile(person.phone);
      if (!mobile) {
        withoutNumber += 1;
        continue;
      }
      if (seen.has(mobile)) continue;
      seen.add(mobile);
      reach.push({ recipientType: person.recipientType, recipientId: person.recipientId, mobile });
    }
    return { people: people.length, withoutNumber, reach };
  };

  const checkBulkBody = (body: string) => {
    // A name alone ("{schoolName}:") says nothing.
    if (!/[\p{L}\p{N}]/u.test(body.replace(/\{\w+\}/g, ""))) {
      throw fail(422, "SMS_BULK_NO_TEXT", "Write the message after {schoolName}:");
    }
    const unknown = unknownPlaceholders("BULK", body);
    if (unknown.length > 0) {
      throw new AppError(422, "The text uses words it cannot fill", {
        code: "SMS_TEMPLATE_PLACEHOLDER",
        details: unknown.map(
          (name) => `{${name}} cannot be filled in a Bulk SMS; only {schoolName} and {branchName}.`,
        ),
      });
    }
  };

  const bulkPreview = async (branchId: string, audience: BulkAudience, body: string) => {
    const plan = await bulkPlan(branchId, audience);
    const text = renderTemplate(body, await namesFor(branchId));
    const parts = smsParts(text);
    return {
      people: plan.people,
      withoutNumber: plan.withoutNumber,
      numbers: plan.reach.length,
      duplicates: plan.people - plan.withoutNumber - plan.reach.length,
      text,
      ...parts,
      totalParts: parts.parts * plan.reach.length,
      limit: BULK_LIMIT,
    };
  };

  const bulkSend = async (
    branchId: string,
    input: Readonly<{ audience: BulkAudience; body: string; name: string | null }>,
    context: AuditContext,
  ) => {
    checkBulkBody(input.body);
    const plan = await bulkPlan(branchId, input.audience);
    if (plan.reach.length === 0) {
      throw fail(422, "SMS_BULK_EMPTY", "Nobody in this audience has a valid mobile number");
    }
    if (plan.reach.length > BULK_LIMIT) {
      throw fail(
        422,
        "SMS_TOO_MANY",
        `At most ${BULK_LIMIT} numbers at a time; choose fewer classes`,
      );
    }
    const text = renderTemplate(input.body, await namesFor(branchId));
    const campaignId = await repository.createCampaign({
      branchId,
      name: input.name ?? text.slice(0, 60),
      body: text,
      audience: input.audience,
      totalRecipients: plan.reach.length,
      createdById: context.actorId,
    });
    const at = nextSendTime(now());
    await repository.createMany(
      plan.reach.map((person) => ({
        branchId,
        event: "BULK",
        templateId: null,
        recipientType: person.recipientType,
        recipientId: person.recipientId,
        recipient: person.mobile,
        body: text,
        status: "QUEUED",
        lastError: null,
        scheduledAt: at,
        relatedEntity: "MessageCampaign",
        relatedEntityId: campaignId,
        createdById: context.actorId,
        campaignId,
      })),
    );
    await audit(context, branchId, "SMS_BULK_QUEUED", "MessageCampaign", campaignId, {
      afterData: {
        audience: { ...input.audience },
        numbers: plan.reach.length,
        withoutNumber: plan.withoutNumber,
        characters: smsParts(text).characters,
      },
    });
    return {
      campaignId,
      queued: plan.reach.length,
      withoutNumber: plan.withoutNumber,
      scheduledAt: at.toISOString(),
    };
  };

  const campaigns = async (branchId: string) =>
    (await repository.listCampaigns(branchId, 50)).map((campaign) => ({
      ...campaign,
      createdAt: campaign.createdAt.toISOString(),
    }));

  const cancelCampaign = async (branchId: string, campaignId: string, context: AuditContext) => {
    if ((await repository.findCampaignBranch(campaignId)) !== branchId) {
      throw fail(404, "SMS_CAMPAIGN_NOT_FOUND", "The Bulk SMS was not found");
    }
    const cancelled = await repository.cancelCampaign(campaignId);
    await audit(context, branchId, "SMS_BULK_CANCELLED", "MessageCampaign", campaignId, {
      afterData: { cancelled },
    });
    return { cancelled };
  };

  return {
    bulkPreview,
    bulkSend,
    campaigns,
    cancelCampaign,
    cancel,
    cancelRelated,
    duesReminders,
    list,
    queue,
    queueMany,
    retry,
    sendTest,
    status,
    templates,
    updateTemplate,
  };
};

const smsService = createSmsService();

export { createSmsService, prismaSmsRepository, smsService };
export type { SmsServiceOptions };
