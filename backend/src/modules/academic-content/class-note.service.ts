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
import type { AccessScope } from "../users/user.interface";
import { prismaAccessScope } from "../users/user.repository";
import type {
  Assignment,
  AuditContext,
  ClassNoteRecord,
  ClassNoteRepository,
  NoteChanges,
  NoteFields,
  NoteFilters,
} from "./academic-content.interface";
import { prismaSyllabusRepository } from "./syllabus.service";

// Class notes per section + subject: text, an optional web link, an optional
// attachment, and optional availability dates. Same rights as syllabi, but a
// teacher's assignment must match the exact section (TeacherAssignment).
// See docs/ACADEMIC_CONTENT.md.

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

const noteSelect = {
  id: true,
  branchId: true,
  sectionId: true,
  classId: true,
  subjectId: true,
  title: true,
  content: true,
  linkUrl: true,
  availableFrom: true,
  availableTo: true,
  isPublished: true,
  attachmentFileId: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
  section: {
    select: { name: true, academicYearId: true, academicYear: { select: { name: true } } },
  },
  class: { select: { name: true } },
  subject: { select: { name: true, code: true } },
  createdBy: { select: { name: true } },
  attachmentFile: { select: fileSelect },
} as const;

type FileRow = Omit<StoredAttachment, "sizeBytes"> & { sizeBytes: bigint };

const toAttachment = (file: FileRow | null): StoredAttachment | null =>
  file ? { ...file, sizeBytes: Number(file.sizeBytes) } : null;

type NoteRow = Readonly<{
  id: string;
  branchId: string;
  sectionId: string | null;
  classId: string | null;
  subjectId: string | null;
  title: string;
  content: string | null;
  linkUrl: string | null;
  availableFrom: Date | null;
  availableTo: Date | null;
  isPublished: boolean;
  attachmentFileId: string | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
  section: { name: string; academicYearId: string; academicYear: { name: string } } | null;
  class: { name: string } | null;
  subject: { name: string; code: string } | null;
  createdBy: { name: string } | null;
  attachmentFile: FileRow | null;
}>;

const toRecord = (row: NoteRow): ClassNoteRecord => ({
  id: row.id,
  branchId: row.branchId,
  sectionId: row.sectionId,
  sectionName: row.section?.name ?? null,
  classId: row.classId,
  className: row.class?.name ?? null,
  academicYearId: row.section?.academicYearId ?? null,
  academicYearName: row.section?.academicYear.name ?? null,
  subjectId: row.subjectId,
  subjectName: row.subject?.name ?? null,
  subjectCode: row.subject?.code ?? null,
  title: row.title,
  content: row.content,
  linkUrl: row.linkUrl,
  availableFrom: row.availableFrom,
  availableTo: row.availableTo,
  isPublished: row.isPublished,
  attachmentFileId: row.attachmentFileId,
  file: row.attachmentFile?.status === "ACTIVE" ? toAttachment(row.attachmentFile) : null,
  createdById: row.createdById,
  createdByName: row.createdBy?.name ?? null,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const prismaClassNoteRepository: ClassNoteRepository = {
  async list(branchId, filters) {
    const rows = await prisma.classNote.findMany({
      where: {
        branchId,
        ...(filters.academicYearId ? { section: { academicYearId: filters.academicYearId } } : {}),
        ...(filters.classId ? { classId: filters.classId } : {}),
        ...(filters.sectionId ? { sectionId: filters.sectionId } : {}),
        ...(filters.subjectId ? { subjectId: filters.subjectId } : {}),
      },
      orderBy: [{ createdAt: "desc" }],
      take: 500,
      select: noteSelect,
    });
    return rows.map(toRecord);
  },
  async find(id) {
    const row = await prisma.classNote.findUnique({ where: { id }, select: noteSelect });
    return row ? toRecord(row) : null;
  },
  async findSection(id) {
    const row = await prisma.section.findUnique({
      where: { id },
      select: {
        branchId: true,
        status: true,
        classId: true,
        academicYearId: true,
        class: { select: { status: true } },
        academicYear: { select: { status: true } },
      },
    });
    return row
      ? {
          branchId: row.branchId,
          status: row.status,
          classId: row.classId,
          academicYearId: row.academicYearId,
          classStatus: row.class.status,
          yearStatus: row.academicYear.status,
        }
      : null;
  },
  findSubject: (id) =>
    prisma.subject.findUnique({ where: { id }, select: { branchId: true, status: true } }),
  assignmentsOf: (userId, branchId) => prismaSyllabusRepository.assignmentsOf(userId, branchId),
  async create(data) {
    return toRecord(await prisma.classNote.create({ data, select: noteSelect }));
  },
  async update(id, changes) {
    return toRecord(
      await prisma.classNote.update({
        where: { id },
        data: Object.fromEntries(
          Object.entries(changes).filter(([, value]) => value !== undefined),
        ),
        select: noteSelect,
      }),
    );
  },
  async remove(id, fileId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.classNote.delete({ where: { id } });
      if (fileId) {
        await transaction.storedFile.update({
          where: { id: fileId },
          data: { status: "DELETED", deletedAt: new Date() },
        });
      }
    }, transactionOptions);
  },
};

const classNoteAttachmentRepository: AttachmentRepository = {
  async findOwner(id) {
    const row = await prisma.classNote.findUnique({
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
          category: "CLASS_NOTE",
          relatedEntity: "ClassNote",
          relatedEntityId: id,
          visibility: "PRIVATE",
          status: "ACTIVE",
        },
      });
      await transaction.classNote.update({ where: { id }, data: { attachmentFileId: file.id } });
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
      await transaction.classNote.update({ where: { id }, data: { attachmentFileId: null } });
      await transaction.storedFile.update({
        where: { id: previousFileId },
        data: { status: "DELETED", deletedAt: new Date() },
      });
    }, transactionOptions);
  },
};

const error = (status: number, code: string, message: string) =>
  new AppError(status, message, { code });
const notFound = () => error(404, "CLASS_NOTE_NOT_FOUND", "The requested class note was not found");

type ClassNoteServiceOptions = Readonly<{
  repository?: ClassNoteRepository;
  attachments?: AttachmentRepository;
  access?: AccessScope;
  storage?: FileStorage;
  audit?: AuditServiceOptions;
}>;

const presentFile = (file: StoredAttachment | null) =>
  file
    ? {
        fileName: `${file.originalName.replace(/\.[^.]+$/, "") || "attachment"}${file.extension ? `.${file.extension}` : ""}`,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
      }
    : null;

const createClassNoteService = (options: ClassNoteServiceOptions = {}) => {
  const repository = options.repository ?? prismaClassNoteRepository;
  const access = options.access ?? prismaAccessScope;
  const storage = options.storage ?? getFileStorage();
  const files = createEntityAttachmentService(
    {
      module: "academic-content",
      entityType: "ClassNote",
      auditPrefix: "CLASS_NOTE",
      labelKey: "title",
      folder: (branchId) => `academic/${branchId}/class-notes`,
      notFound,
    },
    {
      repository: options.attachments ?? classNoteAttachmentRepository,
      storage,
      audit: options.audit,
    },
  );

  const audit = (
    action: string,
    branchId: string,
    id: string,
    context: AuditContext,
    data: Readonly<{ beforeData?: object; afterData?: object }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "academic-content",
        branchId,
        entityType: "ClassNote",
        entityId: id,
        ...(data.beforeData ? { beforeData: { ...data.beforeData } } : {}),
        ...(data.afterData ? { afterData: { ...data.afterData } } : {}),
      },
      options.audit,
    );

  const isManager = async (actorId: string, branchId: string) => {
    const scope = await access.scopeFor(actorId, "academic-content.update");
    return scope.kind === "all" || scope.branchIds.includes(branchId);
  };

  const teachesSection = (
    assignments: readonly Assignment[],
    sectionId: string | null,
    subjectId: string | null,
  ) =>
    sectionId !== null &&
    subjectId !== null &&
    assignments.some(
      (assignment) => assignment.sectionId === sectionId && assignment.subjectId === subjectId,
    );

  const canEdit = (
    actorId: string,
    manager: boolean,
    assignments: readonly Assignment[],
    note: ClassNoteRecord,
  ) =>
    manager ||
    (note.createdById === actorId && teachesSection(assignments, note.sectionId, note.subjectId));

  const present = (note: ClassNoteRecord, editable: boolean) => ({
    id: note.id,
    academicYear: note.academicYearId
      ? { id: note.academicYearId, name: note.academicYearName }
      : null,
    class: note.classId ? { id: note.classId, name: note.className } : null,
    section: note.sectionId ? { id: note.sectionId, name: note.sectionName } : null,
    subject: note.subjectId
      ? { id: note.subjectId, name: note.subjectName, code: note.subjectCode }
      : null,
    title: note.title,
    content: note.content,
    linkUrl: note.linkUrl,
    availableFrom: toDateText(note.availableFrom),
    availableTo: toDateText(note.availableTo),
    isPublished: note.isPublished,
    file: presentFile(note.file),
    createdByName: note.createdByName,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    canEdit: editable,
  });

  const loadEditable = async (actorId: string, branchId: string, id: string) => {
    const note = await repository.find(id);
    if (!note || note.branchId !== branchId) throw notFound();
    const [manager, assignments] = await Promise.all([
      isManager(actorId, branchId),
      repository.assignmentsOf(actorId, branchId),
    ]);
    if (!canEdit(actorId, manager, assignments, note)) {
      throw error(
        403,
        "CLASS_NOTE_EDIT_FORBIDDEN",
        "Only the teacher who added this note (and still teaches the section) or an academic administrator can change it",
      );
    }
    return note;
  };

  const assertRange = (from: Date | null, to: Date | null) => {
    if (from && to && to < from) {
      throw error(
        400,
        "CLASS_NOTE_DATE_RANGE_INVALID",
        "The end date must be on or after the start date",
      );
    }
  };

  const list = async (actorId: string, branchId: string, filters: NoteFilters) => {
    const [rows, manager, assignments] = await Promise.all([
      repository.list(branchId, filters),
      isManager(actorId, branchId),
      repository.assignmentsOf(actorId, branchId),
    ]);
    return rows.map((row) => present(row, canEdit(actorId, manager, assignments, row)));
  };

  const create = async (
    actorId: string,
    branchId: string,
    fields: NoteFields,
    context: AuditContext,
  ) => {
    assertRange(fields.availableFrom, fields.availableTo);
    const [section, subject] = await Promise.all([
      repository.findSection(fields.sectionId),
      repository.findSubject(fields.subjectId),
    ]);
    if (!section || section.branchId !== branchId) {
      throw error(404, "SECTION_NOT_FOUND", "The selected section was not found in this branch");
    }
    if (!subject || subject.branchId !== branchId) {
      throw error(404, "SUBJECT_NOT_FOUND", "The selected subject was not found in this branch");
    }
    if (
      section.status !== "ACTIVE" ||
      section.classStatus !== "ACTIVE" ||
      section.yearStatus !== "ACTIVE" ||
      subject.status !== "ACTIVE"
    ) {
      throw error(
        422,
        "CLASS_NOTE_REFERENCE_INACTIVE",
        "The section, its class or year, or the subject is not active",
      );
    }
    if (!(await isManager(actorId, branchId))) {
      const assignments = await repository.assignmentsOf(actorId, branchId);
      if (!teachesSection(assignments, fields.sectionId, fields.subjectId)) {
        throw error(
          403,
          "CLASS_NOTE_NOT_ASSIGNED",
          "You can add notes only for a section and subject you are assigned to teach",
        );
      }
    }
    const created = await repository.create({
      ...fields,
      branchId,
      // The class always comes from the section, never from the request.
      classId: section.classId,
      createdById: actorId,
    });
    await audit("CLASS_NOTE_CREATED", branchId, created.id, context, {
      afterData: {
        title: created.title,
        class: created.className,
        section: created.sectionName,
        subject: created.subjectCode,
        isPublished: created.isPublished,
        hasLink: created.linkUrl !== null,
      },
    });
    return present(created, true);
  };

  const update = async (
    actorId: string,
    branchId: string,
    id: string,
    changes: NoteChanges,
    context: AuditContext,
  ) => {
    const before = await loadEditable(actorId, branchId, id);
    assertRange(
      changes.availableFrom === undefined ? before.availableFrom : changes.availableFrom,
      changes.availableTo === undefined ? before.availableTo : changes.availableTo,
    );
    const updated = await repository.update(id, changes);
    const publishChanged =
      changes.isPublished !== undefined && changes.isPublished !== before.isPublished;
    await audit(
      publishChanged
        ? changes.isPublished
          ? "CLASS_NOTE_PUBLISHED"
          : "CLASS_NOTE_UNPUBLISHED"
        : "CLASS_NOTE_UPDATED",
      branchId,
      id,
      context,
      {
        beforeData: {
          title: before.title,
          linkUrl: before.linkUrl,
          availableFrom: toDateText(before.availableFrom),
          availableTo: toDateText(before.availableTo),
          isPublished: before.isPublished,
        },
        afterData: {
          title: updated.title,
          linkUrl: updated.linkUrl,
          availableFrom: toDateText(updated.availableFrom),
          availableTo: toDateText(updated.availableTo),
          isPublished: updated.isPublished,
        },
      },
    );
    return present(updated, true);
  };

  const remove = async (actorId: string, branchId: string, id: string, context: AuditContext) => {
    const note = await loadEditable(actorId, branchId, id);
    await repository.remove(id, note.attachmentFileId);
    // The file goes only after the delete has committed.
    if (note.file) await storage.remove(note.file.relativePath);
    await audit("CLASS_NOTE_DELETED", branchId, id, context, {
      beforeData: {
        title: note.title,
        class: note.className,
        section: note.sectionName,
        subject: note.subjectCode,
        hadFile: note.file !== null,
      },
    });
  };

  const setFile = async (
    actorId: string,
    branchId: string,
    id: string,
    upload: Readonly<{ buffer: Buffer; originalName: string }>,
    context: AuditContext,
  ) => {
    await loadEditable(actorId, branchId, id);
    return files.setFile(id, branchId, upload, context);
  };

  const removeFile = async (
    actorId: string,
    branchId: string,
    id: string,
    context: AuditContext,
  ) => {
    await loadEditable(actorId, branchId, id);
    await files.removeFile(id, branchId, context);
  };

  const openFile = (branchId: string, id: string) => files.openFile(id, branchId);

  return { create, list, openFile, remove, removeFile, setFile, update };
};

const classNoteService = createClassNoteService();

export type { ClassNoteServiceOptions };
export {
  classNoteAttachmentRepository,
  classNoteService,
  createClassNoteService,
  prismaClassNoteRepository,
};
