// SMS step 12a: templates, the outbox and its log. See docs/SMS.md. The
// automatic messages are wired to their events in step 12b.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type MessageEvent =
  | "ABSENCE"
  | "DUES_REMINDER"
  | "FEE_RECEIPT"
  | "RESULT_PUBLISHED"
  | "LEAVE_DECISION"
  | "NOTICE"
  | "SUBSTITUTE"
  | "TEST"
  | "BULK";

// The seven messages made automatically from events, each with a template.
type AutomaticEvent = Exclude<MessageEvent, "TEST" | "BULK">;

type MessageStatus = "QUEUED" | "PROCESSING" | "SENT" | "DELIVERED" | "FAILED" | "CANCELLED";
type RecipientType = "STUDENT" | "GUARDIAN" | "EMPLOYEE" | "OTHER";

type SmsTemplate = Readonly<{
  id: string;
  event: MessageEvent;
  name: string;
  body: string;
  isActive: boolean;
}>;

type TemplateChanges = Readonly<{ body?: string | undefined; isActive?: boolean | undefined }>;

type SmsMessage = Readonly<{
  id: string;
  branchId: string | null;
  event: MessageEvent | null;
  recipientType: RecipientType;
  recipientId: string | null;
  recipient: string;
  body: string;
  status: MessageStatus;
  provider: string | null;
  providerMessageId: string | null;
  attempts: number;
  scheduledAt: Date | null;
  sentAt: Date | null;
  lastError: string | null;
  relatedEntity: string | null;
  relatedEntityId: string | null;
  createdAt: Date;
  createdByName: string | null;
}>;

type NewMessage = Readonly<{
  branchId: string | null;
  event: MessageEvent;
  templateId: string | null;
  recipientType: RecipientType;
  recipientId: string | null;
  recipient: string;
  body: string;
  // FAILED at once when there is no valid number.
  status: "QUEUED" | "FAILED";
  lastError: string | null;
  scheduledAt: Date;
  relatedEntity: string | null;
  relatedEntityId: string | null;
  createdById: string | null;
  campaignId?: string | null;
}>;

// Who a Bulk SMS goes to (step 12c). Guardians are the main guardians of the
// branch's active students, of every class or only the chosen classes and
// sections.
type BulkAudience = Readonly<{
  guardians: boolean;
  classIds: readonly string[];
  sectionIds: readonly string[];
  teachers: boolean;
  staff: boolean;
}>;

type BulkRecipient = Readonly<{
  recipientType: RecipientType;
  recipientId: string | null;
  phone: string | null;
}>;

type CampaignRow = Readonly<{
  id: string;
  name: string;
  body: string;
  audience: unknown;
  status: string;
  totalRecipients: number;
  createdAt: Date;
  createdByName: string | null;
  counts: Readonly<Partial<Record<MessageStatus, number>>>;
}>;

type MessageFilters = Readonly<{
  status?: MessageStatus | undefined;
  event?: MessageEvent | undefined;
  from?: Date | undefined;
  to?: Date | undefined;
  search?: string | undefined;
  page: number;
  pageSize: number;
}>;

type SmsRepository = Readonly<{
  listTemplates(): Promise<readonly SmsTemplate[]>;
  findTemplate(event: MessageEvent): Promise<SmsTemplate | null>;
  updateTemplate(event: MessageEvent, changes: TemplateChanges): Promise<SmsTemplate>;
  create(message: NewMessage): Promise<SmsMessage>;
  // Writes many messages at once; returns how many were written.
  createMany(messages: readonly NewMessage[]): Promise<number>;
  // Cancels the waiting messages of an event made for these records.
  cancelRelated(
    event: MessageEvent,
    relatedEntity: string,
    relatedEntityIds: readonly string[],
  ): Promise<number>;
  find(messageId: string): Promise<SmsMessage | null>;
  list(
    branchId: string,
    filters: MessageFilters,
  ): Promise<Readonly<{ items: readonly SmsMessage[]; total: number }>>;
  countByStatus(branchId: string): Promise<Readonly<Partial<Record<MessageStatus, number>>>>;
  // FAILED → QUEUED with a fresh count of tries; false when not FAILED.
  retry(messageId: string, at: Date): Promise<boolean>;
  // QUEUED → CANCELLED; false when not QUEUED.
  cancel(messageId: string): Promise<boolean>;
  // Bulk SMS: the people an audience reaches, before numbers are checked.
  bulkRecipients(branchId: string, audience: BulkAudience): Promise<readonly BulkRecipient[]>;
  createCampaign(
    data: Readonly<{
      branchId: string;
      name: string;
      body: string;
      audience: BulkAudience;
      totalRecipients: number;
      createdById: string | null;
    }>,
  ): Promise<string>;
  listCampaigns(branchId: string, limit: number): Promise<readonly CampaignRow[]>;
  findCampaignBranch(campaignId: string): Promise<string | null>;
  // Cancels the waiting messages of a campaign; returns how many.
  cancelCampaign(campaignId: string): Promise<number>;
  // Worker: queued messages due by now, oldest first.
  dueIds(now: Date, limit: number): Promise<readonly string[]>;
  // Worker: QUEUED → PROCESSING; false when another run took it.
  claim(messageId: string, now: Date): Promise<boolean>;
  markSent(messageId: string, provider: string, providerMessageId: string, at: Date): Promise<void>;
  // Counts the try; queues again at retryAt, or fails when it is null.
  markFailed(messageId: string, error: string, retryAt: Date | null): Promise<void>;
  // Worker: PROCESSING since before `before` → QUEUED.
  releaseStale(before: Date): Promise<number>;
}>;

// Sends one text. Throws on failure; the message says why.
type SmsProvider = Readonly<{
  name: string;
  send(to: string, body: string): Promise<Readonly<{ providerMessageId: string }>>;
}>;

// What step 12b passes to queue an automatic message.
type QueueRequest = Readonly<{
  branchId: string | null;
  recipientType: RecipientType;
  recipientId: string | null;
  phone: string | null | undefined;
  values: Readonly<Record<string, string | number | null | undefined>>;
  relatedEntity: string | null;
  relatedEntityId: string | null;
  createdById: string | null;
}>;

// What other modules call when something happens (step 12b). Each call
// returns at once and makes its messages in the background; a failure there
// is logged and never reaches the caller.
type SmsHooks = Readonly<{
  absences(
    input: Readonly<{
      branchId: string;
      date: Date;
      absentStudentIds: readonly string[];
      // Students no longer absent: their waiting message is cancelled.
      clearedStudentIds: readonly string[];
      actorId: string | null;
    }>,
  ): void;
  feeReceipt(paymentId: string, actorId: string | null): void;
  examResult(examId: string, actorId: string | null): void;
  annualResult(
    branchId: string,
    academicYearId: string,
    classId: string,
    actorId: string | null,
  ): void;
  leaveDecision(requestId: string, actorId: string | null): void;
  notice(noticeId: string, actorId: string | null): void;
  substitute(routineId: string, actorId: string | null): void;
}>;

export type {
  AuditContext,
  AutomaticEvent,
  BulkAudience,
  BulkRecipient,
  CampaignRow,
  SmsHooks,
  MessageEvent,
  MessageFilters,
  MessageStatus,
  NewMessage,
  QueueRequest,
  RecipientType,
  SmsMessage,
  SmsProvider,
  SmsRepository,
  SmsTemplate,
  TemplateChanges,
};
