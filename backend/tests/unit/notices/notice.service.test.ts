import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  BoardTarget,
  NoticeRecord,
  NoticeRepository,
} from "../../../src/modules/notices/notice.interface";
import { createNoticeService } from "../../../src/modules/notices/notice.service";
import type { BranchScope } from "../../../src/modules/roles-permissions/branch-access.repository";
import type { PermissionCode } from "../../../src/modules/roles-permissions/permission-catalogue";
import type { AttachmentRepository } from "../../../src/shared/storage/entity-attachment.service";
import type { FileStorage } from "../../../src/shared/storage/file-storage";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugda = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const uttara = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const writer = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const editor = "9e0b8f39-2a59-4c3e-9a51-6f1b2a3c4d5e";
// 2026-11-21 12:00 in Dhaka.
const now = new Date("2026-11-21T06:00:00.000Z");
const date = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: writer, requestId: "r1", ipAddress: "127.0.0.1", userAgent: "Vitest" };

const notice = (overrides: Partial<NoticeRecord> = {}): NoticeRecord => ({
  id: "n-1",
  branchId: mugda,
  branchName: "Mugda Campus",
  type: "GENERAL",
  audiences: ["STUDENTS", "PARENTS"],
  title: "Winter uniform",
  body: "Winter uniform is required from 1 December.",
  isPinned: false,
  isUrgent: false,
  status: "DRAFT",
  publishAt: null,
  expiresAt: null,
  attachmentFileId: null,
  file: null,
  createdById: writer,
  createdByName: "Office",
  createdAt: new Date("2026-11-20T04:00:00.000Z"),
  updatedAt: new Date("2026-11-20T04:00:00.000Z"),
  ...overrides,
});

const none: BranchScope = { kind: "assigned", branchIds: [] };
const all: BranchScope = { kind: "all", branchIds: [] };
const at = (...branchIds: string[]): BranchScope => ({ kind: "assigned", branchIds });

type Grants = Partial<Record<"create" | "update" | "publish", BranchScope>>;

type Fixture = Readonly<{
  records?: readonly NoticeRecord[];
  grants?: Grants;
  branchStatus?: string | null;
}>;

const createService = (fixture: Fixture = {}) => {
  const events: PersistedAuditEvent[] = [];
  const removedFiles: string[] = [];
  const saved: Record<string, unknown>[] = [];
  const boardTargets: BoardTarget[] = [];
  const records = new Map((fixture.records ?? [notice()]).map((record) => [record.id, record]));
  const repository: NoticeRepository = {
    list: async (branchId) =>
      [...records.values()].filter((row) => row.branchId === null || row.branchId === branchId),
    live: async (target) => {
      boardTargets.push(target);
      return [...records.values()];
    },
    find: async (id) => records.get(id) ?? null,
    findBranch: async () =>
      fixture.branchStatus === null ? null : { status: fixture.branchStatus ?? "ACTIVE" },
    create: async (data) => {
      saved.push(data);
      const created = notice({ ...data, id: "n-new", branchName: null });
      records.set(created.id, created);
      return created;
    },
    update: async (id, data) => {
      saved.push(data);
      const current = records.get(id);
      if (!current) throw new Error("missing");
      const updated = notice({
        ...current,
        ...Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)),
      });
      records.set(id, updated);
      return updated;
    },
    remove: async (id) => void records.delete(id),
  };
  const attachments: AttachmentRepository = {
    findOwner: async (id) => {
      const row = records.get(id);
      return row
        ? { branchId: row.branchId, label: row.title, fileId: row.attachmentFileId }
        : null;
    },
    findFile: async () => null,
    replaceFile: async () => undefined,
    removeFile: async () => undefined,
  };
  const storage: FileStorage = {
    write: async () => undefined,
    remove: async (relativePath) => void removedFiles.push(relativePath),
    open: async () => {
      throw new Error("not used");
    },
  };
  const grants = fixture.grants ?? {};
  const scopesFor = async (_actorId: string, permissions: readonly PermissionCode[]) =>
    new Map(
      permissions.map((permission) => {
        const key = permission.split(".")[1] as keyof Grants;
        return [permission, grants[key] ?? none] as const;
      }),
    );
  const service = createNoticeService({
    repository,
    attachments,
    scopesFor,
    storage,
    now: () => now,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, events, removedFiles, saved, boardTargets };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const fields = {
  type: "GENERAL" as const,
  audiences: ["STUDENTS" as const],
  title: "Annual sports day",
  body: "Sports day on 10 December.",
  isPinned: false,
  isUrgent: false,
  publishOn: null,
  expiresOn: null,
  organizationWide: false,
};

// One notice in each state.
const mixed = [
  notice({ id: "draft", status: "DRAFT", createdById: editor }),
  notice({ id: "own-draft", status: "DRAFT", createdById: writer }),
  notice({
    id: "live",
    status: "PUBLISHED",
    publishAt: new Date("2026-11-19T00:00:00.000Z"),
  }),
  notice({
    id: "pinned",
    status: "PUBLISHED",
    isPinned: true,
    publishAt: new Date("2026-11-10T00:00:00.000Z"),
    branchId: null,
    branchName: null,
  }),
  notice({ id: "scheduled", status: "PUBLISHED", publishAt: new Date("2026-11-30T18:00:00.000Z") }),
  notice({
    id: "expired",
    status: "PUBLISHED",
    publishAt: new Date("2026-11-01T00:00:00.000Z"),
    expiresAt: new Date("2026-11-20T18:00:00.000Z"),
  }),
  notice({ id: "archived", status: "ARCHIVED", publishAt: new Date("2026-10-01T00:00:00.000Z") }),
  notice({ id: "other-branch", status: "PUBLISHED", branchId: uttara }),
];

describe("listing notices", () => {
  it("shows readers only live notices of the branch and all-branch notices, pinned first", async () => {
    const { service } = createService({ records: mixed });
    const rows = await service.list(writer, mugda, {});
    assert.deepEqual(
      rows.map((row) => row.id),
      ["pinned", "live"],
    );
    assert.equal(rows[0]?.isOrganizationWide, true);
    assert.equal(rows[1]?.canEdit, false);
  });

  it("shows a writer their own draft but not someone else's", async () => {
    const { service } = createService({ records: mixed, grants: { create: at(mugda) } });
    const rows = await service.list(writer, mugda, {});
    assert.ok(rows.some((row) => row.id === "own-draft" && row.canEdit && row.canDelete));
    assert.equal(
      rows.some((row) => row.id === "draft"),
      false,
    );
  });

  it("shows editors every state and filters by state", async () => {
    const { service } = createService({ records: mixed, grants: { update: at(mugda) } });
    const rows = await service.list(editor, mugda, {});
    const states = Object.fromEntries(rows.map((row) => [row.id, row.state]));
    assert.deepEqual(states, {
      pinned: "LIVE",
      live: "LIVE",
      draft: "DRAFT",
      "own-draft": "DRAFT",
      scheduled: "SCHEDULED",
      expired: "EXPIRED",
      archived: "ARCHIVED",
    });
    // A branch editor cannot edit the all-branch notice.
    assert.equal(rows.find((row) => row.id === "pinned")?.canEdit, false);
    const scheduled = await service.list(editor, mugda, { state: "SCHEDULED" });
    assert.deepEqual(
      scheduled.map((row) => row.id),
      ["scheduled"],
    );
  });

  it("shows dates as Dhaka calendar days (last day inclusive)", async () => {
    const { service } = createService({ records: mixed, grants: { update: at(mugda) } });
    const rows = await service.list(editor, mugda, {});
    const scheduled = rows.find((row) => row.id === "scheduled");
    assert.equal(scheduled?.publishOn, "2026-12-01");
    assert.equal(rows.find((row) => row.id === "expired")?.expiresOn, "2026-11-20");
  });
});

describe("creating a notice", () => {
  it("saves a branch draft with Dhaka start and end of day", async () => {
    const { service, saved, events } = createService({ grants: { create: at(mugda) } });
    const result = await service.create(
      writer,
      mugda,
      { ...fields, publishOn: date("2026-12-01"), expiresOn: date("2026-12-05") },
      context,
    );
    assert.equal(result.status, "DRAFT");
    assert.equal(saved[0]?.branchId, mugda);
    assert.deepEqual(saved[0]?.publishAt, new Date("2026-11-30T18:00:00.000Z"));
    assert.deepEqual(saved[0]?.expiresAt, new Date("2026-12-05T18:00:00.000Z"));
    assert.equal(result.publishOn, "2026-12-01");
    assert.equal(result.expiresOn, "2026-12-05");
    assert.equal(events[0]?.action, "NOTICE_CREATED");
  });

  it("needs organization-wide access for an all-branch notice", async () => {
    await assert.rejects(
      () =>
        createService({ grants: { create: at(mugda) } }).service.create(
          writer,
          mugda,
          { ...fields, organizationWide: true },
          context,
        ),
      hasCode("NOTICE_SCOPE_FORBIDDEN"),
    );
    const { service, saved } = createService({ grants: { create: all } });
    const result = await service.create(
      writer,
      mugda,
      { ...fields, organizationWide: true },
      context,
    );
    assert.equal(saved[0]?.branchId, null);
    assert.equal(result.isOrganizationWide, true);
  });

  it("refuses an inactive branch and a last day before the publish date", async () => {
    await assert.rejects(
      () =>
        createService({ grants: { create: at(mugda) }, branchStatus: "INACTIVE" }).service.create(
          writer,
          mugda,
          fields,
          context,
        ),
      hasCode("BRANCH_INACTIVE"),
    );
    await assert.rejects(
      () =>
        createService({ grants: { create: at(mugda) } }).service.create(
          writer,
          mugda,
          { ...fields, publishOn: date("2026-12-05"), expiresOn: date("2026-12-01") },
          context,
        ),
      hasCode("NOTICE_DATE_RANGE_INVALID"),
    );
  });
});

describe("editing a notice", () => {
  it("lets the writer edit their own draft, but not once it is published", async () => {
    const { service } = createService({ grants: { create: at(mugda) } });
    const result = await service.update(
      writer,
      mugda,
      "n-1",
      { title: "Winter uniform (updated)" },
      context,
    );
    assert.equal(result.title, "Winter uniform (updated)");

    const published = createService({
      records: [notice({ status: "PUBLISHED", publishAt: now })],
      grants: { create: at(mugda) },
    });
    await assert.rejects(
      () => published.service.update(writer, mugda, "n-1", { title: "Changed" }, context),
      hasCode("NOTICE_EDIT_FORBIDDEN"),
    );
  });

  it("lets an editor correct a published notice; an all-branch notice needs organization-wide access", async () => {
    const records = [notice({ status: "PUBLISHED", publishAt: now, createdById: writer })];
    const { service, events } = createService({ records, grants: { update: at(mugda) } });
    await service.update(editor, mugda, "n-1", { isPinned: true }, context);
    assert.equal(events[0]?.action, "NOTICE_UPDATED");

    const orgWide = createService({
      records: [notice({ branchId: null, createdById: editor })],
      grants: { update: at(mugda), create: at(mugda) },
    });
    await assert.rejects(
      () => orgWide.service.update(editor, mugda, "n-1", { title: "Changed" }, context),
      hasCode("NOTICE_EDIT_FORBIDDEN"),
    );
  });

  it("treats another branch's notice as not found", async () => {
    const { service } = createService({
      records: [notice({ branchId: uttara })],
      grants: { update: all },
    });
    await assert.rejects(
      () => service.update(editor, mugda, "n-1", { title: "Changed" }, context),
      hasCode("NOTICE_NOT_FOUND"),
    );
  });

  it("checks a new last day against the stored publish date", async () => {
    const { service } = createService({
      records: [notice({ publishAt: new Date("2026-11-30T18:00:00.000Z") })],
      grants: { create: at(mugda) },
    });
    await assert.rejects(
      () => service.update(writer, mugda, "n-1", { expiresOn: date("2026-11-25") }, context),
      hasCode("NOTICE_DATE_RANGE_INVALID"),
    );
  });
});

describe("publishing", () => {
  it("publishes a draft without a date immediately", async () => {
    const { service, events } = createService({ grants: { publish: at(mugda) } });
    const result = await service.setStatus(editor, mugda, "n-1", "publish", context);
    assert.equal(result.state, "LIVE");
    assert.equal(result.publishedAt, now);
    assert.equal(events[0]?.action, "NOTICE_PUBLISHED");
  });

  it("keeps a future publish date as scheduled", async () => {
    const { service } = createService({
      records: [notice({ publishAt: new Date("2026-11-30T18:00:00.000Z") })],
      grants: { publish: at(mugda) },
    });
    const result = await service.setStatus(editor, mugda, "n-1", "publish", context);
    assert.equal(result.state, "SCHEDULED");
    assert.equal(result.publishOn, "2026-12-01");
  });

  it("refuses a notice whose last day has passed, a wrong transition, and a missing grant", async () => {
    await assert.rejects(
      () =>
        createService({
          records: [notice({ expiresAt: new Date("2026-11-20T18:00:00.000Z") })],
          grants: { publish: at(mugda) },
        }).service.setStatus(editor, mugda, "n-1", "publish", context),
      hasCode("NOTICE_EXPIRED"),
    );
    await assert.rejects(
      () =>
        createService({ grants: { publish: at(mugda) } }).service.setStatus(
          editor,
          mugda,
          "n-1",
          "archive",
          context,
        ),
      hasCode("NOTICE_STATUS_CONFLICT"),
    );
    await assert.rejects(
      () =>
        createService({
          records: [notice({ branchId: null })],
          grants: { publish: at(mugda) },
        }).service.setStatus(editor, mugda, "n-1", "publish", context),
      hasCode("NOTICE_PUBLISH_FORBIDDEN"),
    );
  });

  it("archives and unpublishes a published notice", async () => {
    const records = [notice({ status: "PUBLISHED", publishAt: now })];
    const archived = await createService({
      records,
      grants: { publish: at(mugda) },
    }).service.setStatus(editor, mugda, "n-1", "archive", context);
    assert.equal(archived.state, "ARCHIVED");
    const draft = await createService({
      records,
      grants: { publish: at(mugda) },
    }).service.setStatus(editor, mugda, "n-1", "unpublish", context);
    assert.equal(draft.state, "DRAFT");
  });
});

describe("deleting and files", () => {
  const file = {
    id: "f-1",
    relativePath: `notices/${mugda}/f-1.pdf`,
    mimeType: "application/pdf",
    extension: "pdf",
    originalName: "notice.pdf",
    sizeBytes: 1200,
    status: "ACTIVE",
    checksum: "abc",
  };

  it("deletes a draft and its file", async () => {
    const { service, removedFiles, events } = createService({
      records: [notice({ attachmentFileId: "f-1", file })],
      grants: { create: at(mugda) },
    });
    await service.remove(writer, mugda, "n-1", context);
    assert.deepEqual(removedFiles, [file.relativePath]);
    assert.equal(events[0]?.action, "NOTICE_DELETED");
  });

  it("refuses to delete a published notice", async () => {
    const { service } = createService({
      records: [notice({ status: "PUBLISHED", publishAt: now })],
      grants: { update: at(mugda) },
    });
    await assert.rejects(
      () => service.remove(editor, mugda, "n-1", context),
      hasCode("NOTICE_DELETE_PUBLISHED"),
    );
  });

  it("hides a draft's file from readers", async () => {
    const { service } = createService({ records: [notice({ attachmentFileId: "f-1", file })] });
    await assert.rejects(() => service.openFile(editor, mugda, "n-1"), hasCode("NOTICE_NOT_FOUND"));
  });
});

describe("dashboard board", () => {
  it("passes the target through and returns short items", async () => {
    const { service, boardTargets } = createService({
      records: [notice({ status: "PUBLISHED", publishAt: new Date("2026-11-19T00:00:00.000Z") })],
    });
    const items = await service.board([mugda], 5);
    assert.deepEqual(boardTargets, [[mugda]]);
    assert.equal(items[0]?.publishOn, "2026-11-19");
    assert.equal(items[0]?.branch?.name, "Mugda Campus");
  });
});
