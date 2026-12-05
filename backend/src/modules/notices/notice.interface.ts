import type { StoredAttachment } from "../../shared/storage/entity-attachment.service";

// Notice board (12.5) types. See docs/NOTICE_BOARD.md.

const noticeTypes = ["GENERAL", "EXAM", "HOLIDAY", "FEE_DEADLINE", "ACADEMIC", "EVENT"] as const;
const noticeAudiences = ["STUDENTS", "PARENTS", "TEACHERS", "STAFF"] as const;
const noticeStates = ["DRAFT", "SCHEDULED", "LIVE", "EXPIRED", "ARCHIVED"] as const;

type NoticeType = (typeof noticeTypes)[number];
type NoticeAudience = (typeof noticeAudiences)[number];
type NoticeStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
type NoticeState = (typeof noticeStates)[number];
type StatusAction = "publish" | "unpublish" | "archive";

type NoticeRecord = Readonly<{
  id: string;
  branchId: string | null;
  branchName: string | null;
  type: NoticeType;
  audiences: readonly NoticeAudience[];
  title: string;
  body: string;
  isPinned: boolean;
  isUrgent: boolean;
  status: NoticeStatus;
  publishAt: Date | null;
  expiresAt: Date | null;
  attachmentFileId: string | null;
  file: StoredAttachment | null;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}>;

// publishOn / expiresOn are calendar dates (UTC midnight, as parsed by the
// route); expiresOn is the last day the notice is shown.
type NoticeFields = Readonly<{
  type: NoticeType;
  audiences: readonly NoticeAudience[];
  title: string;
  body: string;
  isPinned: boolean;
  isUrgent: boolean;
  publishOn: Date | null;
  expiresOn: Date | null;
}>;

type NoticeChanges = Readonly<{
  type?: NoticeType | undefined;
  audiences?: readonly NoticeAudience[] | undefined;
  title?: string | undefined;
  body?: string | undefined;
  isPinned?: boolean | undefined;
  isUrgent?: boolean | undefined;
  publishOn?: Date | null | undefined;
  expiresOn?: Date | null | undefined;
}>;

type NoticeData = Readonly<{
  type: NoticeType;
  audiences: readonly NoticeAudience[];
  title: string;
  body: string;
  isPinned: boolean;
  isUrgent: boolean;
  status: NoticeStatus;
  publishAt: Date | null;
  expiresAt: Date | null;
}>;

// Fields left undefined are not changed.
type NoticeUpdate = Readonly<{ [Key in keyof NoticeData]?: NoticeData[Key] | undefined }>;

type NoticeFilters = Readonly<{
  state?: NoticeState | undefined;
  type?: NoticeType | undefined;
  search?: string | undefined;
}>;

// "all" = every branch; otherwise the listed branches. Organization-wide
// notices are always included.
type BoardTarget = "all" | readonly string[];

type NoticeRepository = Readonly<{
  // The branch's own notices plus organization-wide ones.
  list(
    branchId: string,
    filters: Readonly<{ type?: NoticeType | undefined; search?: string | undefined }>,
  ): Promise<readonly NoticeRecord[]>;
  live(target: BoardTarget, now: Date, limit: number): Promise<readonly NoticeRecord[]>;
  find(id: string): Promise<NoticeRecord | null>;
  findBranch(id: string): Promise<Readonly<{ status: string }> | null>;
  create(
    data: NoticeData & { branchId: string | null; createdById: string },
  ): Promise<NoticeRecord>;
  update(id: string, data: NoticeUpdate): Promise<NoticeRecord>;
  remove(id: string, fileId: string | null): Promise<void>;
}>;

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type {
  AuditContext,
  BoardTarget,
  NoticeAudience,
  NoticeChanges,
  NoticeData,
  NoticeFields,
  NoticeFilters,
  NoticeRecord,
  NoticeRepository,
  NoticeState,
  NoticeStatus,
  NoticeType,
  NoticeUpdate,
  StatusAction,
};
export { noticeAudiences, noticeStates, noticeTypes };
