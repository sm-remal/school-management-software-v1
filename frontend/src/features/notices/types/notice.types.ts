// Mirrors /api/v1/notices (docs/NOTICE_BOARD.md).

const noticeTypes = ["GENERAL", "EXAM", "HOLIDAY", "FEE_DEADLINE", "ACADEMIC", "EVENT"] as const;
const noticeAudiences = ["STUDENTS", "PARENTS", "TEACHERS", "STAFF"] as const;
const noticeStates = ["LIVE", "SCHEDULED", "DRAFT", "EXPIRED", "ARCHIVED"] as const;

type NoticeType = (typeof noticeTypes)[number];
type NoticeAudience = (typeof noticeAudiences)[number];
type NoticeState = (typeof noticeStates)[number];
type NoticeStatusAction = "publish" | "unpublish" | "archive";

type AttachedFile = Readonly<{ fileName: string; mimeType: string; sizeBytes: number }>;

type Notice = Readonly<{
  id: string;
  branch: Readonly<{ id: string; name: string | null }> | null;
  isOrganizationWide: boolean;
  type: NoticeType;
  audiences: readonly NoticeAudience[];
  title: string;
  body: string;
  isPinned: boolean;
  isUrgent: boolean;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  state: NoticeState;
  publishOn: string | null;
  expiresOn: string | null;
  publishedAt: string | null;
  file: AttachedFile | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canDelete: boolean;
  canPublish: boolean;
}>;

type NoticeInput = Readonly<{
  organizationWide: boolean;
  type: NoticeType;
  audiences: readonly NoticeAudience[];
  title: string;
  body: string;
  isPinned: boolean;
  isUrgent: boolean;
  publishOn: string | null;
  expiresOn: string | null;
}>;

type NoticeChanges = Partial<Omit<NoticeInput, "organizationWide">>;

type NoticeFilters = Readonly<{ state?: NoticeState | ""; type?: NoticeType | ""; search?: string }>;

const typeLabels: Readonly<Record<NoticeType, string>> = {
  GENERAL: "General",
  EXAM: "Exam",
  HOLIDAY: "Holiday",
  FEE_DEADLINE: "Fee deadline",
  ACADEMIC: "Academic news",
  EVENT: "Event",
};

const audienceLabels: Readonly<Record<NoticeAudience, string>> = {
  STUDENTS: "Students",
  PARENTS: "Parents",
  TEACHERS: "Teachers",
  STAFF: "Staff",
};

const stateLabels: Readonly<Record<NoticeState, string>> = {
  LIVE: "Live",
  SCHEDULED: "Scheduled",
  DRAFT: "Draft",
  EXPIRED: "Expired",
  ARCHIVED: "Archived",
};

const stateClassNames: Readonly<Record<NoticeState, string>> = {
  LIVE: "border-green-300 bg-green-50 text-green-900",
  SCHEDULED: "border-blue-300 bg-blue-50 text-blue-900",
  DRAFT: "border-border bg-muted text-muted-foreground",
  EXPIRED: "border-amber-300 bg-amber-50 text-amber-900",
  ARCHIVED: "border-border bg-muted text-muted-foreground",
};

// Accepted attachment types (checked again by content on the server).
const attachmentAccept = ".pdf,.docx,.pptx,.xlsx,.jpg,.jpeg,.png,.webp";
const attachmentMaxBytes = 10_000_000;

const formatSize = (bytes: number): string =>
  bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1_000))} KB`;

// "Shown until …" text for a notice's dates.
const describeDates = (notice: Pick<Notice, "publishOn" | "expiresOn" | "state">): string => {
  const parts: string[] = [];
  if (notice.publishOn) parts.push(notice.state === "SCHEDULED" ? `Goes live ${notice.publishOn}` : `Published ${notice.publishOn}`);
  if (notice.expiresOn) parts.push(`shown until ${notice.expiresOn}`);
  return parts.join(" · ");
};

// The actions a notice offers, in display order.
const statusActionsFor = (notice: Pick<Notice, "status" | "canPublish">): readonly NoticeStatusAction[] => {
  if (!notice.canPublish) return [];
  if (notice.status === "PUBLISHED") return ["unpublish", "archive"];
  return ["publish"];
};

export {
  attachmentAccept,
  attachmentMaxBytes,
  audienceLabels,
  describeDates,
  formatSize,
  noticeAudiences,
  noticeStates,
  noticeTypes,
  stateClassNames,
  stateLabels,
  statusActionsFor,
  typeLabels,
};
export type {
  AttachedFile,
  Notice,
  NoticeAudience,
  NoticeChanges,
  NoticeFilters,
  NoticeInput,
  NoticeState,
  NoticeStatusAction,
  NoticeType,
};
