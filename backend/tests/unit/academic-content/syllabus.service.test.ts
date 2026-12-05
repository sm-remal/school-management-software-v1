import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  Assignment,
  SyllabusRecord,
  SyllabusRepository,
} from "../../../src/modules/academic-content/academic-content.interface";
import { createSyllabusService } from "../../../src/modules/academic-content/syllabus.service";
import type { BranchScope } from "../../../src/modules/roles-permissions/branch-access.repository";
import type { AccessScope } from "../../../src/modules/users/user.interface";
import type { AttachmentRepository } from "../../../src/shared/storage/entity-attachment.service";
import type { FileStorage } from "../../../src/shared/storage/file-storage";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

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

const assignment: Assignment = { academicYearId: "y26", classId: "c12", subjectId: "math" };

const syllabus = (overrides: Partial<SyllabusRecord> = {}): SyllabusRecord => ({
  id: "syl-1",
  branchId: mugdaId,
  academicYearId: "y26",
  academicYearName: "2026",
  classId: "c12",
  className: "Class 12",
  subjectId: "math",
  subjectName: "Mathematics",
  subjectCode: "MATH",
  title: "Mathematics syllabus 2026",
  description: null,
  isPublished: false,
  attachmentFileId: "file-1",
  file: {
    id: "file-1",
    relativePath: "academic/x/syllabi/file-1.pdf",
    mimeType: "application/pdf",
    extension: "pdf",
    originalName: "গণিত সিলেবাস.pdf",
    sizeBytes: 1234,
    status: "ACTIVE",
    checksum: "abc",
  },
  createdById: teacherUser,
  createdByName: "Abdur Rahman",
  createdAt: new Date("2026-11-18T00:00:00Z"),
  updatedAt: new Date("2026-11-18T00:00:00Z"),
  ...overrides,
});

type Fixture = Readonly<{
  record?: SyllabusRecord | null;
  assignments?: readonly Assignment[];
  managerScope?: BranchScope;
  inactiveSubject?: boolean;
}>;

const createService = (fixture: Fixture = {}) => {
  const events: PersistedAuditEvent[] = [];
  const removedFiles: string[] = [];
  const removedRecords: { id: string; fileId: string | null }[] = [];
  const current = fixture.record === undefined ? syllabus() : fixture.record;
  const repository: SyllabusRepository = {
    list: async () => (current ? [current] : []),
    find: async () => current,
    findYear: async () => ({ branchId: mugdaId, status: "ACTIVE" }),
    findClass: async () => ({ branchId: mugdaId, status: "ACTIVE" }),
    findSubject: async () => ({
      branchId: mugdaId,
      status: fixture.inactiveSubject ? "INACTIVE" : "ACTIVE",
    }),
    assignmentsOf: async () => fixture.assignments ?? [assignment],
    options: async () => ({
      years: [],
      classes: [],
      subjects: [],
      classSubjects: [],
      sections: [],
    }),
    create: async (data) =>
      syllabus({
        ...data,
        id: "syl-new",
        createdById: data.createdById,
        attachmentFileId: null,
        file: null,
      }),
    update: async (_id, changes) =>
      syllabus({
        ...(current ?? {}),
        ...Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined)),
      }),
    remove: async (id, fileId) => void removedRecords.push({ id, fileId }),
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
  const service = createSyllabusService({
    repository,
    attachments,
    access,
    storage,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, events, removedFiles, removedRecords };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const fields = {
  academicYearId: "y26",
  classId: "c12",
  subjectId: "math",
  title: "Mathematics syllabus 2026",
  description: null,
  isPublished: false,
};

describe("creating a syllabus", () => {
  it("lets a teacher add one for an assigned class and subject", async () => {
    const { service, events } = createService();
    const created = await service.create(teacherUser, mugdaId, fields, context);
    assert.equal(created.canEdit, true);
    assert.equal(events[0]?.action, "SYLLABUS_CREATED");
  });

  it("refuses a teacher for a subject they do not teach", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.create(teacherUser, mugdaId, { ...fields, subjectId: "english" }, context),
      hasCode("SYLLABUS_NOT_ASSIGNED"),
    );
  });

  it("lets a manager add one for any class and subject", async () => {
    const { service } = createService({
      assignments: [],
      managerScope: { kind: "assigned", branchIds: [mugdaId] },
    });
    const created = await service.create(
      teacherUser,
      mugdaId,
      { ...fields, subjectId: "english" },
      context,
    );
    assert.equal(created.title, fields.title);
  });

  it("refuses an inactive subject", async () => {
    const { service } = createService({ inactiveSubject: true });
    await assert.rejects(
      () => service.create(teacherUser, mugdaId, fields, context),
      hasCode("SYLLABUS_REFERENCE_INACTIVE"),
    );
  });
});

describe("listing", () => {
  it("marks which rows the caller can edit and shows the file name", async () => {
    const own = createService();
    const [row] = await own.service.list(teacherUser, mugdaId, {});
    assert.equal(row?.canEdit, true);
    assert.deepEqual(row?.file, {
      fileName: "গণিত সিলেবাস.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1234,
    });

    const colleague = createService({ record: syllabus({ createdById: otherTeacher }) });
    const [other] = await colleague.service.list(teacherUser, mugdaId, {});
    assert.equal(other?.canEdit, false);
  });
});

describe("changing a syllabus", () => {
  it("publishes own syllabus and audits it as published", async () => {
    const { service, events } = createService();
    const updated = await service.update(
      teacherUser,
      mugdaId,
      "syl-1",
      { isPublished: true },
      context,
    );
    assert.equal(updated.isPublished, true);
    assert.equal(events[0]?.action, "SYLLABUS_PUBLISHED");
  });

  it("refuses a colleague's syllabus, or own after the assignment ended", async () => {
    await assert.rejects(
      () =>
        createService({ record: syllabus({ createdById: otherTeacher }) }).service.update(
          teacherUser,
          mugdaId,
          "syl-1",
          { title: "Changed" },
          context,
        ),
      hasCode("SYLLABUS_EDIT_FORBIDDEN"),
    );
    await assert.rejects(
      () =>
        createService({ assignments: [] }).service.update(
          teacherUser,
          mugdaId,
          "syl-1",
          { title: "Changed" },
          context,
        ),
      hasCode("SYLLABUS_EDIT_FORBIDDEN"),
    );
  });

  it("hides a syllabus from another branch", async () => {
    await assert.rejects(
      () =>
        createService({ record: syllabus({ branchId: otherBranch }) }).service.update(
          teacherUser,
          mugdaId,
          "syl-1",
          { title: "x" },
          context,
        ),
      hasCode("SYLLABUS_NOT_FOUND"),
    );
  });

  it("deletes the record first, then the file on disk", async () => {
    const { service, removedRecords, removedFiles, events } = createService();
    await service.remove(teacherUser, mugdaId, "syl-1", context);
    assert.deepEqual(removedRecords, [{ id: "syl-1", fileId: "file-1" }]);
    assert.deepEqual(removedFiles, ["academic/x/syllabi/file-1.pdf"]);
    assert.equal(events[0]?.action, "SYLLABUS_DELETED");
  });

  it("checks edit rights before accepting a file", async () => {
    const { service } = createService({ record: syllabus({ createdById: otherTeacher }) });
    await assert.rejects(
      () =>
        service.setFile(
          teacherUser,
          mugdaId,
          "syl-1",
          { buffer: Buffer.from("%PDF-1.7"), originalName: "a.pdf" },
          context,
        ),
      hasCode("SYLLABUS_EDIT_FORBIDDEN"),
    );
  });

  it("stores a validated file for an editable syllabus", async () => {
    const { service, events, removedFiles } = createService();
    const result = await service.setFile(
      teacherUser,
      mugdaId,
      "syl-1",
      { buffer: Buffer.from("%PDF-1.7 new"), originalName: "নতুন সিলেবাস.pdf" },
      context,
    );
    assert.equal(result.mimeType, "application/pdf");
    assert.equal(result.fileName, "নতুন সিলেবাস.pdf");
    // The replaced file is removed after the database change.
    assert.deepEqual(removedFiles, ["academic/x/syllabi/file-1.pdf"]);
    assert.equal(events[0]?.action, "SYLLABUS_FILE_REPLACED");
  });
});
