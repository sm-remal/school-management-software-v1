import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  Assignment,
  ClassNoteRecord,
  ClassNoteRepository,
  NoteSection,
} from "../../../src/modules/academic-content/academic-content.interface";
import { createClassNoteService } from "../../../src/modules/academic-content/class-note.service";
import type { BranchScope } from "../../../src/modules/roles-permissions/branch-access.repository";
import type { AccessScope } from "../../../src/modules/users/user.interface";
import type { AttachmentRepository } from "../../../src/shared/storage/entity-attachment.service";
import type { FileStorage } from "../../../src/shared/storage/file-storage";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const otherBranch = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const teacherUser = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const otherTeacher = "9e0b8f39-2a59-4c3e-9a51-6f1b2a3c4d5e";
const context = {
  actorId: teacherUser,
  requestId: "r1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};

// Teaches Mathematics in 12-A only.
const assignment: Assignment = {
  academicYearId: "y26",
  classId: "c12",
  subjectId: "math",
  sectionId: "sec-a",
};

const section = (overrides: Partial<NoteSection> = {}): NoteSection => ({
  branchId: mugdaId,
  status: "ACTIVE",
  classId: "c12",
  academicYearId: "y26",
  classStatus: "ACTIVE",
  yearStatus: "ACTIVE",
  ...overrides,
});

const note = (overrides: Partial<ClassNoteRecord> = {}): ClassNoteRecord => ({
  id: "note-1",
  branchId: mugdaId,
  sectionId: "sec-a",
  sectionName: "A",
  classId: "c12",
  className: "Class 12",
  academicYearId: "y26",
  academicYearName: "2026",
  subjectId: "math",
  subjectName: "Mathematics",
  subjectCode: "MATH",
  title: "Chapter 3: Algebra",
  content: "Read pages 40–52",
  linkUrl: "https://www.youtube.com/watch?v=abc",
  availableFrom: day("2026-11-20"),
  availableTo: day("2026-11-30"),
  isPublished: false,
  attachmentFileId: null,
  file: null,
  createdById: teacherUser,
  createdByName: "Abdur Rahman",
  createdAt: day("2026-11-18"),
  updatedAt: day("2026-11-18"),
  ...overrides,
});

type Fixture = Readonly<{
  record?: ClassNoteRecord | null;
  section?: NoteSection | null;
  assignments?: readonly Assignment[];
  managerScope?: BranchScope;
}>;

const createService = (fixture: Fixture = {}) => {
  const events: PersistedAuditEvent[] = [];
  const created: { classId: string; sectionId: string }[] = [];
  const removedFiles: string[] = [];
  const current = fixture.record === undefined ? note() : fixture.record;
  const repository: ClassNoteRepository = {
    list: async () => (current ? [current] : []),
    find: async () => current,
    findSection: async () => (fixture.section === undefined ? section() : fixture.section),
    findSubject: async () => ({ branchId: mugdaId, status: "ACTIVE" }),
    assignmentsOf: async () => fixture.assignments ?? [assignment],
    create: async (data) => {
      created.push(data);
      return note({ ...data, id: "note-new" });
    },
    update: async (_id, changes) =>
      note({
        ...(current ?? {}),
        ...Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)),
      }),
    remove: async () => undefined,
  };
  const attachments: AttachmentRepository = {
    findOwner: async () =>
      current
        ? { branchId: current.branchId, label: current.title, fileId: current.attachmentFileId }
        : null,
    findFile: async () => current?.file ?? null,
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
  const access: AccessScope = {
    scopeFor: async () => fixture.managerScope ?? { kind: "assigned", branchIds: [] },
    permissionsAt: async () => new Set(),
  };
  const service = createClassNoteService({
    repository,
    attachments,
    access,
    storage,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, events, created, removedFiles };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const fields = {
  sectionId: "sec-a",
  subjectId: "math",
  title: "Chapter 3: Algebra",
  content: null,
  linkUrl: null,
  availableFrom: null,
  availableTo: null,
  isPublished: false,
};

describe("creating a class note", () => {
  it("lets a teacher add a note for an assigned section and subject; class comes from the section", async () => {
    const { service, created, events } = createService();
    const result = await service.create(teacherUser, mugdaId, fields, context);
    assert.equal(result.canEdit, true);
    assert.equal(created[0]?.classId, "c12");
    assert.equal(events[0]?.action, "CLASS_NOTE_CREATED");
  });

  it("refuses another section of the same class, even with the same subject", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.create(teacherUser, mugdaId, { ...fields, sectionId: "sec-b" }, context),
      hasCode("CLASS_NOTE_NOT_ASSIGNED"),
    );
  });

  it("lets a manager add a note anywhere", async () => {
    const { service } = createService({
      assignments: [],
      managerScope: { kind: "all", branchIds: [] },
    });
    const result = await service.create(
      teacherUser,
      mugdaId,
      { ...fields, sectionId: "sec-b" },
      context,
    );
    assert.equal(result.title, fields.title);
  });

  it("refuses a section from another branch, an inactive section, and a reversed date range", async () => {
    await assert.rejects(
      () =>
        createService({ section: section({ branchId: otherBranch }) }).service.create(
          teacherUser,
          mugdaId,
          fields,
          context,
        ),
      hasCode("SECTION_NOT_FOUND"),
    );
    await assert.rejects(
      () =>
        createService({ section: section({ yearStatus: "INACTIVE" }) }).service.create(
          teacherUser,
          mugdaId,
          fields,
          context,
        ),
      hasCode("CLASS_NOTE_REFERENCE_INACTIVE"),
    );
    await assert.rejects(
      () =>
        createService().service.create(
          teacherUser,
          mugdaId,
          { ...fields, availableFrom: day("2026-12-01"), availableTo: day("2026-11-01") },
          context,
        ),
      hasCode("CLASS_NOTE_DATE_RANGE_INVALID"),
    );
  });
});

describe("listing and changing class notes", () => {
  it("presents dates as text and marks editable rows", async () => {
    const [own] = await createService().service.list(teacherUser, mugdaId, {});
    assert.equal(own?.availableFrom, "2026-11-20");
    assert.equal(own?.section?.name, "A");
    assert.equal(own?.canEdit, true);
    const [colleague] = await createService({
      record: note({ createdById: otherTeacher }),
    }).service.list(teacherUser, mugdaId, {});
    assert.equal(colleague?.canEdit, false);
  });

  it("publishes own note and checks the merged date range on edit", async () => {
    const { service, events } = createService();
    const published = await service.update(
      teacherUser,
      mugdaId,
      "note-1",
      { isPublished: true },
      context,
    );
    assert.equal(published.isPublished, true);
    assert.equal(events[0]?.action, "CLASS_NOTE_PUBLISHED");
    // Moving only the end date before the stored start date is refused.
    await assert.rejects(
      () =>
        service.update(teacherUser, mugdaId, "note-1", { availableTo: day("2026-11-10") }, context),
      hasCode("CLASS_NOTE_DATE_RANGE_INVALID"),
    );
  });

  it("refuses a colleague's note and a note from another branch", async () => {
    await assert.rejects(
      () =>
        createService({ record: note({ createdById: otherTeacher }) }).service.remove(
          teacherUser,
          mugdaId,
          "note-1",
          context,
        ),
      hasCode("CLASS_NOTE_EDIT_FORBIDDEN"),
    );
    await assert.rejects(
      () =>
        createService({ record: note({ branchId: otherBranch }) }).service.remove(
          teacherUser,
          mugdaId,
          "note-1",
          context,
        ),
      hasCode("CLASS_NOTE_NOT_FOUND"),
    );
  });

  it("attaches a validated file to an editable note", async () => {
    const { service, events } = createService();
    const result = await service.setFile(
      teacherUser,
      mugdaId,
      "note-1",
      { buffer: Buffer.from("%PDF-1.7 notes"), originalName: "অধ্যায় ৩.pdf" },
      context,
    );
    assert.equal(result.fileName, "অধ্যায় ৩.pdf");
    assert.equal(events[0]?.action, "CLASS_NOTE_FILE_ADDED");
  });
});
