import { prisma } from "../../lib/prisma";
import {
  type AttachmentRepository,
  createEntityAttachmentService,
  type StoredAttachment,
} from "../../shared/storage/entity-attachment.service";
import { type FileStorage, getFileStorage } from "../../shared/storage/file-storage";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { toDateText } from "../../utility/fieldSchemas";
import { type BranchScope, findBranchScopes } from "../roles-permissions/branch-access.repository";
import type { PermissionCode } from "../roles-permissions/permission-catalogue";
import type {
  AuditContext,
  BoardTarget,
  NoticeAudience,
  NoticeChanges,
  NoticeFields,
  NoticeFilters,
  NoticeRecord,
  NoticeRepository,
  NoticeState,
  NoticeStatus,
  NoticeType,
  NoticeUpdate,
  StatusAction,
} from "./notice.interface";
import type { SmsHooks } from "../sms/sms.interface";
import { noSmsHooks, smsHooks } from "../sms/sms.notify";

// Notice board (12.5). A notice belongs to one branch, or to every branch
// (branchId null, "organization-wide"). Lifecycle: DRAFT → PUBLISHED →
// ARCHIVED, with an optional go-live date and last day. Staff read the board
// in the app; portals and the public website come later.
// See docs/NOTICE_BOARD.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const fileSelect = {
  id: true,
  relativePath: true,
  mimeType: true,
  extension: true,
  originalName: true,
  sizeBytes: true,
  status: true,
  checksum: true,
} as const;

const noticeSelect = {
  id: true,
  branchId: true,
  type: true,
  audiences: true,
  title: true,
  body: true,
  isPinned: true,
  isUrgent: true,
  status: true,
  publishAt: true,
  expiresAt: true,
  attachmentFileId: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
  branch: { select: { name: true } },
  createdBy: { select: { name: true } },
  attachmentFile: { select: fileSelect },
} as const;

type FileRow = Omit<StoredAttachment, "sizeBytes"> & { sizeBytes: bigint };

const toAttachment = (file: FileRow | null): StoredAttachment | null =>
  file ? { ...file, sizeBytes: Number(file.sizeBytes) } : null;

type NoticeRow = Readonly<{
  id: string;
  branchId: string | null;
  type: NoticeType;
  audiences: NoticeAudience[];
  title: string;
  body: string;
  isPinned: boolean;
  isUrgent: boolean;
  status: NoticeStatus;
  publishAt: Date | null;
  expiresAt: Date | null;
  attachmentFileId: string | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
  branch: { name: string } | null;
  createdBy: { name: string } | null;
  attachmentFile: FileRow | null;
}>;

const toRecord = (row: NoticeRow): NoticeRecord => ({
  id: row.id,
  branchId: row.branchId,
  branchName: row.branch?.name ?? null,
  type: row.type,
  audiences: row.audiences,
  title: row.title,
  body: row.body,
  isPinned: row.isPinned,
  isUrgent: row.isUrgent,
  status: row.status,
  publishAt: row.publishAt,
  expiresAt: row.expiresAt,
  attachmentFileId: row.attachmentFileId,
  file: row.attachmentFile?.status === "ACTIVE" ? toAttachment(row.attachmentFile) : null,
  createdById: row.createdById,
  createdByName: row.createdBy?.name ?? null,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const withData = (data: NoticeUpdate) => ({
  ...Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)),
  ...(data.audiences ? { audiences: [...data.audiences] } : {}),
});

const prismaNoticeRepository: NoticeRepository = {
  async list(branchId, filters) {
    const rows = await prisma.notice.findMany({
      where: {
        OR: [{ branchId }, { branchId: null }],
        ...(filters.type ? { type: filters.type } : {}),
        ...(filters.search ? { title: { contains: filters.search, mode: "insensitive" } } : {}),
      },
      orderBy: [{ createdAt: "desc" }],
      take: 500,
      select: noticeSelect,
    });
    return rows.map(toRecord);
  },
  async live(target, now, limit) {
    const rows = await prisma.notice.findMany({
      where: {
        status: "PUBLISHED",
        AND: [
          { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
          { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          ...(target === "all"
            ? []
            : [{ OR: [{ branchId: null }, { branchId: { in: [...target] } }] }]),
        ],
      },
      orderBy: [{ isPinned: "desc" }, { publishAt: "desc" }, { createdAt: "desc" }],
      take: limit,
      select: noticeSelect,
    });
    return rows.map(toRecord);
  },
  async find(id) {
    const row = await prisma.notice.findUnique({ where: { id }, select: noticeSelect });
    return row ? toRecord(row) : null;
  },
  findBranch: (id) => prisma.branch.findUnique({ where: { id }, select: { status: true } }),
  async create(data) {
    return toRecord(
      await prisma.notice.create({
        data: { ...data, audiences: [...data.audiences] },
        select: noticeSelect,
      }),
    );
  },
  async update(id, data) {
    return toRecord(
      await prisma.notice.update({ where: { id }, data: withData(data), select: noticeSelect }),
    );
  },
  async remove(id, fileId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.notice.delete({ where: { id } });
      if (fileId) {
        await transaction.storedFile.update({
          where: { id: fileId },
          data: { status: "DELETED", deletedAt: new Date() },
        });
      }
    }, transactionOptions);
  },
};

const noticeAttachmentRepository: AttachmentRepository = {
  async findOwner(id) {
    const row = await prisma.notice.findUnique({
      where: { id },
      select: { branchId: true, title: true, attachmentFileId: true },
    });
    return row ? { branchId: row.branchId, label: row.title, fileId: row.attachmentFileId } : null;
  },
  async findFile(fileId) {
    return toAttachment(
      await prisma.storedFile.findUnique({ where: { id: fileId }, select: fileSelect }),
    );
  },
  async replaceFile(id, file, previousFileId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.storedFile.create({
        data: {
          ...file,
          sizeBytes: BigInt(file.sizeBytes),
          category: "NOTICE",
          relatedEntity: "Notice",
          relatedEntityId: id,
          visibility: "PRIVATE",
          status: "ACTIVE",
        },
      });
      await transaction.notice.update({ where: { id }, data: { attachmentFileId: file.id } });
      if (previousFileId) {
        await transaction.storedFile.update({
          where: { id: previousFileId },
          data: { status: "DELETED", deletedAt: new Date() },
        });
      }
    }, transactionOptions);
  },
  async removeFile(id, previousFileId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.notice.update({ where: { id }, data: { attachmentFileId: null } });
      await transaction.storedFile.update({
        where: { id: previousFileId },
        data: { status: "DELETED", deletedAt: new Date() },
      });
    }, transactionOptions);
  },
};

// ------------------------------------------------------------------ dates

// Asia/Dhaka is UTC+6 all year. A date "2026-12-01" starts at
// 2026-11-30T18:00Z there.
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDhakaDay = (date: Date) => new Date(date.getTime() - DHAKA_OFFSET_MS);
const endOfDhakaDay = (date: Date) => new Date(date.getTime() + DAY_MS - DHAKA_OFFSET_MS);
const dhakaDateOf = (moment: Date | null) =>
  moment ? toDateText(new Date(moment.getTime() + DHAKA_OFFSET_MS)) : null;
// expiresAt is the first moment after the last day.
const lastDayOf = (expiresAt: Date | null) =>
  expiresAt ? toDateText(new Date(expiresAt.getTime() + DHAKA_OFFSET_MS - 1)) : null;

const stateOf = (notice: NoticeRecord, now: Date): NoticeState => {
  if (notice.status === "DRAFT") return "DRAFT";
  if (notice.status === "ARCHIVED") return "ARCHIVED";
  if (notice.expiresAt && notice.expiresAt <= now) return "EXPIRED";
  if (notice.publishAt && notice.publishAt > now) return "SCHEDULED";
  return "LIVE";
};

// ----------------------------------------------------------------- service

const error = (status: number, code: string, message: string) =>
  new AppError(status, message, { code });
const notFound = () => error(404, "NOTICE_NOT_FOUND", "The requested notice was not found");

type ScopeLookup = (
  actorId: string,
  permissions: readonly PermissionCode[],
) => Promise<ReadonlyMap<PermissionCode, BranchScope>>;

type NoticeServiceOptions = Readonly<{
  repository?: NoticeRepository;
  sms?: SmsHooks;
  attachments?: AttachmentRepository;
  scopesFor?: ScopeLookup;
  storage?: FileStorage;
  audit?: AuditServiceOptions;
  now?: () => Date;
}>;

const managePermissions = ["notices.create", "notices.update", "notices.publish"] as const;

type Scopes = Readonly<{ create: BranchScope; update: BranchScope; publish: BranchScope }>;

const none: BranchScope = { kind: "assigned", branchIds: [] };

// An organization-wide notice (branchId null) needs an organization-wide grant.
const covers = (scope: BranchScope, branchId: string | null) =>
  scope.kind === "all" || (branchId !== null && scope.branchIds.includes(branchId));

const presentFile = (file: StoredAttachment | null) =>
  file
    ? {
        fileName: `${file.originalName.replace(/\.[^.]+$/, "") || "attachment"}${file.extension ? `.${file.extension}` : ""}`,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
      }
    : null;

const createNoticeService = (options: NoticeServiceOptions = {}) => {
  const repository = options.repository ?? prismaNoticeRepository;
  // Automatic SMS (docs/SMS.md); none when a test repository is injected.
  const sms = options.sms ?? (options.repository ? noSmsHooks : smsHooks);
  const scopesFor = options.scopesFor ?? findBranchScopes;
  const storage = options.storage ?? getFileStorage();
  const now = options.now ?? (() => new Date());
  const files = createEntityAttachmentService(
    {
      module: "notices",
      entityType: "Notice",
      auditPrefix: "NOTICE",
      labelKey: "title",
      folder: (branchId) => `notices/${branchId ?? "organization"}`,
      notFound,
    },
    {
      repository: options.attachments ?? noticeAttachmentRepository,
      storage,
      audit: options.audit,
    },
  );

  const audit = (
    action: string,
    notice: Pick<NoticeRecord, "id" | "branchId">,
    context: AuditContext,
    data: Readonly<{ beforeData?: object; afterData?: object }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "notices",
        branchId: notice.branchId,
        entityType: "Notice",
        entityId: notice.id,
        ...(data.beforeData ? { beforeData: { ...data.beforeData } } : {}),
        ...(data.afterData ? { afterData: { ...data.afterData } } : {}),
      },
      options.audit,
    );

  const loadScopes = async (actorId: string): Promise<Scopes> => {
    const scopes = await scopesFor(actorId, managePermissions);
    return {
      create: scopes.get("notices.create") ?? none,
      update: scopes.get("notices.update") ?? none,
      publish: scopes.get("notices.publish") ?? none,
    };
  };

  // notices.update: edit anything in scope. notices.create: own drafts only.
  // notices.publish: status changes. Only drafts can be deleted.
  const rightsFor = (actorId: string, scopes: Scopes, notice: NoticeRecord) => {
    const manage = covers(scopes.update, notice.branchId);
    const publish = covers(scopes.publish, notice.branchId);
    const own = notice.createdById === actorId && covers(scopes.create, notice.branchId);
    const editable = manage || (own && notice.status === "DRAFT");
    return {
      canEdit: editable,
      canDelete: notice.status === "DRAFT" && editable,
      canPublish: publish,
      seesUnpublished: manage || publish || own,
    };
  };

  const present = (notice: NoticeRecord, at: Date, rights: ReturnType<typeof rightsFor>) => ({
    id: notice.id,
    branch: notice.branchId ? { id: notice.branchId, name: notice.branchName } : null,
    isOrganizationWide: notice.branchId === null,
    type: notice.type,
    audiences: notice.audiences,
    title: notice.title,
    body: notice.body,
    isPinned: notice.isPinned,
    isUrgent: notice.isUrgent,
    status: notice.status,
    state: stateOf(notice, at),
    publishOn: dhakaDateOf(notice.publishAt),
    expiresOn: lastDayOf(notice.expiresAt),
    publishedAt: notice.publishAt,
    file: presentFile(notice.file),
    createdByName: notice.createdByName,
    createdAt: notice.createdAt,
    updatedAt: notice.updatedAt,
    canEdit: rights.canEdit,
    canDelete: rights.canDelete,
    canPublish: rights.canPublish,
  });

  // Newest first, pinned on top.
  const sortKey = (notice: NoticeRecord) => (notice.publishAt ?? notice.createdAt).getTime();
  const byBoardOrder = (left: NoticeRecord, right: NoticeRecord) =>
    Number(right.isPinned) - Number(left.isPinned) || sortKey(right) - sortKey(left);

  // Reached through /branches/:branchId: the branch's own notices and
  // organization-wide ones. Anything else is "not found".
  const load = async (branchId: string, id: string) => {
    const notice = await repository.find(id);
    if (!notice || (notice.branchId !== null && notice.branchId !== branchId)) throw notFound();
    return notice;
  };

  const loadEditable = async (actorId: string, branchId: string, id: string) => {
    const notice = await load(branchId, id);
    const rights = rightsFor(actorId, await loadScopes(actorId), notice);
    if (!rights.canEdit) {
      throw error(
        403,
        "NOTICE_EDIT_FORBIDDEN",
        notice.branchId === null
          ? "Only an organization-wide notice editor can change a notice for all branches"
          : "You can change only your own drafts unless you may edit all notices",
      );
    }
    return { notice, rights };
  };

  const assertRange = (publishOn: Date | null, expiresOn: Date | null) => {
    if (publishOn && expiresOn && expiresOn < publishOn) {
      throw error(
        400,
        "NOTICE_DATE_RANGE_INVALID",
        "The last day must be on or after the publish date",
      );
    }
  };

  const summary = (notice: NoticeRecord) => ({
    title: notice.title,
    type: notice.type,
    audiences: notice.audiences,
    isPinned: notice.isPinned,
    isUrgent: notice.isUrgent,
    status: notice.status,
    publishOn: dhakaDateOf(notice.publishAt),
    expiresOn: lastDayOf(notice.expiresAt),
  });

  const list = async (actorId: string, branchId: string, filters: NoticeFilters) => {
    const [rows, scopes] = await Promise.all([
      repository.list(branchId, { type: filters.type, search: filters.search }),
      loadScopes(actorId),
    ]);
    const at = now();
    return [...rows]
      .sort(byBoardOrder)
      .map((row) => ({ row, rights: rightsFor(actorId, scopes, row), state: stateOf(row, at) }))
      .filter(({ rights, state }) => state === "LIVE" || rights.seesUnpublished)
      .filter(({ state }) => !filters.state || state === filters.state)
      .map(({ row, rights }) => present(row, at, rights));
  };

  const create = async (
    actorId: string,
    branchId: string,
    input: NoticeFields & { organizationWide: boolean },
    context: AuditContext,
  ) => {
    assertRange(input.publishOn, input.expiresOn);
    const scopes = await loadScopes(actorId);
    const target = input.organizationWide ? null : branchId;
    if (!covers(scopes.create, target)) {
      throw error(
        403,
        "NOTICE_SCOPE_FORBIDDEN",
        "Writing a notice for all branches needs organization-wide notice access",
      );
    }
    if (target !== null) {
      const branch = await repository.findBranch(target);
      if (!branch) throw error(404, "BRANCH_NOT_FOUND", "The branch was not found");
      if (branch.status !== "ACTIVE") {
        throw error(422, "BRANCH_INACTIVE", "Notices cannot be added to an inactive branch");
      }
    }
    const created = await repository.create({
      branchId: target,
      type: input.type,
      audiences: input.audiences,
      title: input.title,
      body: input.body,
      isPinned: input.isPinned,
      isUrgent: input.isUrgent,
      status: "DRAFT",
      publishAt: input.publishOn ? startOfDhakaDay(input.publishOn) : null,
      expiresAt: input.expiresOn ? endOfDhakaDay(input.expiresOn) : null,
      createdById: actorId,
    });
    await audit("NOTICE_CREATED", created, context, { afterData: summary(created) });
    return present(created, now(), rightsFor(actorId, scopes, created));
  };

  const update = async (
    actorId: string,
    branchId: string,
    id: string,
    changes: NoticeChanges,
    context: AuditContext,
  ) => {
    const { notice: before } = await loadEditable(actorId, branchId, id);
    const publishOn =
      changes.publishOn === undefined
        ? before.publishAt && new Date(`${dhakaDateOf(before.publishAt)}T00:00:00.000Z`)
        : changes.publishOn;
    const expiresOn =
      changes.expiresOn === undefined
        ? before.expiresAt && new Date(`${lastDayOf(before.expiresAt)}T00:00:00.000Z`)
        : changes.expiresOn;
    assertRange(publishOn, expiresOn);

    let publishAt: Date | null | undefined;
    if (changes.publishOn !== undefined) {
      publishAt = changes.publishOn
        ? startOfDhakaDay(changes.publishOn)
        : // A published notice without a date is live from now.
          before.status === "PUBLISHED"
          ? now()
          : null;
    }
    const expiresAt =
      changes.expiresOn === undefined
        ? undefined
        : changes.expiresOn
          ? endOfDhakaDay(changes.expiresOn)
          : null;
    const effectivePublish = publishAt === undefined ? before.publishAt : publishAt;
    const effectiveExpiry = expiresAt === undefined ? before.expiresAt : expiresAt;
    if (effectivePublish && effectiveExpiry && effectiveExpiry <= effectivePublish) {
      throw error(
        400,
        "NOTICE_DATE_RANGE_INVALID",
        "The last day must be on or after the publish date",
      );
    }

    const updated = await repository.update(id, {
      type: changes.type,
      audiences: changes.audiences,
      title: changes.title,
      body: changes.body,
      isPinned: changes.isPinned,
      isUrgent: changes.isUrgent,
      ...(publishAt === undefined ? {} : { publishAt }),
      ...(expiresAt === undefined ? {} : { expiresAt }),
    });
    await audit("NOTICE_UPDATED", updated, context, {
      beforeData: summary(before),
      afterData: summary(updated),
    });
    const scopes = await loadScopes(actorId);
    return present(updated, now(), rightsFor(actorId, scopes, updated));
  };

  const setStatus = async (
    actorId: string,
    branchId: string,
    id: string,
    action: StatusAction,
    context: AuditContext,
    // Publishing with "Also send SMS" ticked.
    sendSms = false,
  ) => {
    const before = await load(branchId, id);
    const scopes = await loadScopes(actorId);
    if (!covers(scopes.publish, before.branchId)) {
      throw error(
        403,
        "NOTICE_PUBLISH_FORBIDDEN",
        before.branchId === null
          ? "Publishing a notice for all branches needs organization-wide publish access"
          : "You may not publish notices in this branch",
      );
    }
    const allowedFrom: Record<StatusAction, readonly NoticeStatus[]> = {
      publish: ["DRAFT", "ARCHIVED"],
      unpublish: ["PUBLISHED"],
      archive: ["PUBLISHED"],
    };
    if (!allowedFrom[action].includes(before.status)) {
      throw error(
        409,
        "NOTICE_STATUS_CONFLICT",
        `A ${before.status.toLowerCase()} notice cannot be ${action === "publish" ? "published" : action === "archive" ? "archived" : "unpublished"}`,
      );
    }

    const at = now();
    let data: NoticeUpdate;
    if (action === "publish") {
      // A future date keeps the notice scheduled; otherwise it goes live now.
      const publishAt = before.publishAt && before.publishAt > at ? before.publishAt : at;
      if (before.expiresAt && before.expiresAt <= publishAt) {
        throw error(
          422,
          "NOTICE_EXPIRED",
          "The notice's last day has already passed; change it before publishing",
        );
      }
      data = { status: "PUBLISHED", publishAt };
    } else {
      data = { status: action === "archive" ? "ARCHIVED" : "DRAFT" };
    }
    const updated = await repository.update(id, data);
    const auditAction = {
      publish: "NOTICE_PUBLISHED",
      unpublish: "NOTICE_UNPUBLISHED",
      archive: "NOTICE_ARCHIVED",
    }[action];
    await audit(auditAction, updated, context, {
      beforeData: { status: before.status },
      afterData: {
        title: updated.title,
        status: updated.status,
        publishOn: dhakaDateOf(updated.publishAt),
      },
    });
    // A notice going live now; a scheduled one is not sent by SMS.
    if (action === "publish" && sendSms && updated.publishAt && updated.publishAt <= at) {
      sms.notice(updated.id, actorId);
    }
    return present(updated, at, rightsFor(actorId, scopes, updated));
  };

  const remove = async (actorId: string, branchId: string, id: string, context: AuditContext) => {
    const { notice, rights } = await loadEditable(actorId, branchId, id);
    if (!rights.canDelete) {
      throw error(
        409,
        "NOTICE_DELETE_PUBLISHED",
        "Only drafts can be deleted; archive a published notice instead",
      );
    }
    await repository.remove(id, notice.attachmentFileId);
    // The file goes only after the delete has committed.
    if (notice.file) await storage.remove(notice.file.relativePath);
    await audit("NOTICE_DELETED", notice, context, {
      beforeData: { ...summary(notice), hadFile: notice.file !== null },
    });
  };

  const setFile = async (
    actorId: string,
    branchId: string,
    id: string,
    upload: Readonly<{ buffer: Buffer; originalName: string }>,
    context: AuditContext,
  ) => {
    const { notice } = await loadEditable(actorId, branchId, id);
    return files.setFile(id, notice.branchId, upload, context);
  };

  const removeFile = async (
    actorId: string,
    branchId: string,
    id: string,
    context: AuditContext,
  ) => {
    const { notice } = await loadEditable(actorId, branchId, id);
    await files.removeFile(id, notice.branchId, context);
  };

  // Readers may download a live notice's file; drafts and the rest only for
  // those who can see them in the list.
  const openFile = async (actorId: string, branchId: string, id: string) => {
    const notice = await load(branchId, id);
    if (stateOf(notice, now()) !== "LIVE") {
      const rights = rightsFor(actorId, await loadScopes(actorId), notice);
      if (!rights.seesUnpublished) throw notFound();
    }
    return files.openFile(id, notice.branchId);
  };

  // Live notices for the dashboard card.
  const board = async (target: BoardTarget, limit: number) => {
    const at = now();
    const rows = await repository.live(target, at, limit);
    return rows.map((row) => ({
      id: row.id,
      branch: row.branchId ? { id: row.branchId, name: row.branchName } : null,
      type: row.type,
      title: row.title,
      isPinned: row.isPinned,
      isUrgent: row.isUrgent,
      publishOn: dhakaDateOf(row.publishAt),
      hasFile: row.file !== null,
    }));
  };

  return { board, create, list, openFile, remove, removeFile, setFile, setStatus, update };
};

const noticeService = createNoticeService();

export { createNoticeService, noticeAttachmentRepository, noticeService, prismaNoticeRepository };
