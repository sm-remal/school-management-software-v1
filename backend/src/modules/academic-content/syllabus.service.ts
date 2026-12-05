import { prisma } from "../../lib/prisma";
import {
  type AttachmentRepository,
  createEntityAttachmentService,
  type StoredAttachment,
} from "../../shared/storage/entity-attachment.service";
import { type FileStorage, getFileStorage } from "../../shared/storage/file-storage";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type { AccessScope } from "../users/user.interface";
import { prismaAccessScope } from "../users/user.repository";
import type {
  Assignment,
  AuditContext,
  Reference,
  SyllabusChanges,
  SyllabusFields,
  SyllabusFilters,
  SyllabusRecord,
  SyllabusRepository,
} from "./academic-content.interface";

// Syllabus per academic year + class + subject, with one optional attachment.
// Who may change a syllabus:
// - "managers": academic-content.update in the branch (any syllabus);
// - teachers with academic-content.create: only for a class + subject they are
//   assigned to teach that year (TeacherAssignment), and only syllabi they
//   created. See docs/ACADEMIC_CONTENT.md.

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

const syllabusSelect = {
  id: true,
  branchId: true,
  academicYearId: true,
  classId: true,
  subjectId: true,
  title: true,
  description: true,
  isPublished: true,
  attachmentFileId: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
  academicYear: { select: { name: true } },
  class: { select: { name: true } },
  subject: { select: { name: true, code: true } },
  createdBy: { select: { name: true } },
  attachmentFile: { select: fileSelect },
} as const;

type FileRow = Omit<StoredAttachment, "sizeBytes"> & { sizeBytes: bigint };

const toAttachment = (file: FileRow | null): StoredAttachment | null =>
  file ? { ...file, sizeBytes: Number(file.sizeBytes) } : null;

type SyllabusRow = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  classId: string | null;
  subjectId: string;
  title: string;
  description: string | null;
  isPublished: boolean;
  attachmentFileId: string | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
  academicYear: { name: string };
  class: { name: string } | null;
  subject: { name: string; code: string };
  createdBy: { name: string } | null;
  attachmentFile: FileRow | null;
}>;

const toRecord = (row: SyllabusRow): SyllabusRecord => ({
  id: row.id,
  branchId: row.branchId,
  academicYearId: row.academicYearId,
  academicYearName: row.academicYear.name,
  classId: row.classId,
  className: row.class?.name ?? null,
  subjectId: row.subjectId,
  subjectName: row.subject.name,
  subjectCode: row.subject.code,
  title: row.title,
  description: row.description,
  isPublished: row.isPublished,
  attachmentFileId: row.attachmentFileId,
  file: row.attachmentFile?.status === "ACTIVE" ? toAttachment(row.attachmentFile) : null,
  createdById: row.createdById,
  createdByName: row.createdBy?.name ?? null,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const prismaSyllabusRepository: SyllabusRepository = {
  async list(branchId, filters) {
    const rows = await prisma.syllabus.findMany({
      where: {
        branchId,
        ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
        ...(filters.classId ? { classId: filters.classId } : {}),
        ...(filters.subjectId ? { subjectId: filters.subjectId } : {}),
      },
      orderBy: [{ class: { displayOrder: "asc" } }, { subject: { name: "asc" } }, { title: "asc" }],
      take: 500,
      select: syllabusSelect,
    });
    return rows.map(toRecord);
  },
  async find(id) {
    const row = await prisma.syllabus.findUnique({ where: { id }, select: syllabusSelect });
    return row ? toRecord(row) : null;
  },
  findYear: (id) =>
    prisma.academicYear.findUnique({ where: { id }, select: { branchId: true, status: true } }),
  findClass: (id) =>
    prisma.class.findUnique({ where: { id }, select: { branchId: true, status: true } }),
  findSubject: (id) =>
    prisma.subject.findUnique({ where: { id }, select: { branchId: true, status: true } }),
  async assignmentsOf(userId, branchId) {
    const rows = await prisma.teacherAssignment.findMany({
      where: { branchId, employee: { userId } },
      select: {
        academicYearId: true,
        subjectId: true,
        sectionId: true,
        section: { select: { classId: true } },
      },
    });
    return rows.map((row) => ({
      academicYearId: row.academicYearId,
      classId: row.section.classId,
      subjectId: row.subjectId,
      sectionId: row.sectionId,
    }));
  },
  async options(branchId) {
    const [years, classes, subjects] = await Promise.all([
      prisma.academicYear.findMany({
        where: { branchId, status: "ACTIVE" },
        orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
        select: { id: true, name: true, isCurrent: true },
      }),
      prisma.class.findMany({
        where: { branchId, status: "ACTIVE" },
        orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
        select: { id: true, name: true },
      }),
      prisma.subject.findMany({
        where: { branchId, status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true },
      }),
    ]);
    const classSubjects = await prisma.classSubject.findMany({
      where: {
        academicYearId: { in: years.map((year) => year.id) },
        classId: { in: classes.map((item) => item.id) },
        subject: { status: "ACTIVE" },
      },
      select: { academicYearId: true, classId: true, subjectId: true },
    });
    const sections = await prisma.section.findMany({
      where: {
        branchId,
        status: "ACTIVE",
        academicYearId: { in: years.map((year) => year.id) },
        classId: { in: classes.map((item) => item.id) },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, classId: true, academicYearId: true },
    });
    return { years, classes, subjects, classSubjects, sections };
  },
  async create(data) {
    return toRecord(await prisma.syllabus.create({ data, select: syllabusSelect }));
  },
  async update(id, changes) {
    return toRecord(
      await prisma.syllabus.update({
        where: { id },
        data: Object.fromEntries(
          Object.entries(changes).filter(([, value]) => value !== undefined),
        ),
        select: syllabusSelect,
      }),
    );
  },
  async remove(id, fileId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.syllabus.delete({ where: { id } });
      if (fileId) {
        await transaction.storedFile.update({
          where: { id: fileId },
          data: { status: "DELETED", deletedAt: new Date() },
        });
      }
    }, transactionOptions);
  },
};

const syllabusAttachmentRepository: AttachmentRepository = {
  async findOwner(id) {
    const row = await prisma.syllabus.findUnique({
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
          category: "SYLLABUS",
          relatedEntity: "Syllabus",
          relatedEntityId: id,
          visibility: "PRIVATE",
          status: "ACTIVE",
        },
      });
      await transaction.syllabus.update({ where: { id }, data: { attachmentFileId: file.id } });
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
      await transaction.syllabus.update({ where: { id }, data: { attachmentFileId: null } });
      await transaction.storedFile.update({
        where: { id: previousFileId },
        data: { status: "DELETED", deletedAt: new Date() },
      });
    }, transactionOptions);
  },
};

const error = (status: number, code: string, message: string) =>
  new AppError(status, message, { code });
const notFound = () => error(404, "SYLLABUS_NOT_FOUND", "The requested syllabus was not found");

type SyllabusServiceOptions = Readonly<{
  repository?: SyllabusRepository;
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

const createSyllabusService = (options: SyllabusServiceOptions = {}) => {
  const repository = options.repository ?? prismaSyllabusRepository;
  const access = options.access ?? prismaAccessScope;
  const storage = options.storage ?? getFileStorage();
  const files = createEntityAttachmentService(
    {
      module: "academic-content",
      entityType: "Syllabus",
      auditPrefix: "SYLLABUS",
      labelKey: "title",
      folder: (branchId) => `academic/${branchId}/syllabi`,
      notFound,
    },
    {
      repository: options.attachments ?? syllabusAttachmentRepository,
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
        entityType: "Syllabus",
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

  const teaches = (assignments: readonly Assignment[], target: Assignment) =>
    assignments.some(
      (assignment) =>
        assignment.academicYearId === target.academicYearId &&
        assignment.classId === target.classId &&
        assignment.subjectId === target.subjectId,
    );

  // Managers edit anything; a teacher edits only what they created and still teach.
  const canEdit = (
    actorId: string,
    manager: boolean,
    assignments: readonly Assignment[],
    syllabus: SyllabusRecord,
  ) =>
    manager ||
    (syllabus.createdById === actorId &&
      syllabus.classId !== null &&
      teaches(assignments, {
        academicYearId: syllabus.academicYearId,
        classId: syllabus.classId,
        subjectId: syllabus.subjectId,
      }));

  const present = (syllabus: SyllabusRecord, editable: boolean) => ({
    id: syllabus.id,
    academicYear: { id: syllabus.academicYearId, name: syllabus.academicYearName },
    class: syllabus.classId ? { id: syllabus.classId, name: syllabus.className } : null,
    subject: { id: syllabus.subjectId, name: syllabus.subjectName, code: syllabus.subjectCode },
    title: syllabus.title,
    description: syllabus.description,
    isPublished: syllabus.isPublished,
    file: presentFile(syllabus.file),
    createdByName: syllabus.createdByName,
    createdAt: syllabus.createdAt,
    updatedAt: syllabus.updatedAt,
    canEdit: editable,
  });

  const loadEditable = async (actorId: string, branchId: string, id: string) => {
    const syllabus = await repository.find(id);
    if (!syllabus || syllabus.branchId !== branchId) throw notFound();
    const [manager, assignments] = await Promise.all([
      isManager(actorId, branchId),
      repository.assignmentsOf(actorId, branchId),
    ]);
    if (!canEdit(actorId, manager, assignments, syllabus)) {
      throw error(
        403,
        "SYLLABUS_EDIT_FORBIDDEN",
        "Only the teacher who added this syllabus (and still teaches it) or an academic administrator can change it",
      );
    }
    return syllabus;
  };

  const getOptions = async (actorId: string, branchId: string) => {
    const [options, manager, assignments] = await Promise.all([
      repository.options(branchId),
      isManager(actorId, branchId),
      repository.assignmentsOf(actorId, branchId),
    ]);
    return { ...options, canManage: manager, myAssignments: assignments };
  };

  const list = async (actorId: string, branchId: string, filters: SyllabusFilters) => {
    const [rows, manager, assignments] = await Promise.all([
      repository.list(branchId, filters),
      isManager(actorId, branchId),
      repository.assignmentsOf(actorId, branchId),
    ]);
    return rows.map((row) => present(row, canEdit(actorId, manager, assignments, row)));
  };

  const assertReference = async (
    branchId: string,
    lookup: Promise<Reference | null>,
    code: string,
    label: string,
  ) => {
    const reference = await lookup;
    if (!reference || reference.branchId !== branchId) {
      throw error(404, code, `The selected ${label} was not found in this branch`);
    }
    if (reference.status !== "ACTIVE") {
      throw error(422, "SYLLABUS_REFERENCE_INACTIVE", `The selected ${label} is not active`);
    }
  };

  const create = async (
    actorId: string,
    branchId: string,
    fields: SyllabusFields,
    context: AuditContext,
  ) => {
    await Promise.all([
      assertReference(
        branchId,
        repository.findYear(fields.academicYearId),
        "ACADEMIC_YEAR_NOT_FOUND",
        "academic year",
      ),
      assertReference(branchId, repository.findClass(fields.classId), "CLASS_NOT_FOUND", "class"),
      assertReference(
        branchId,
        repository.findSubject(fields.subjectId),
        "SUBJECT_NOT_FOUND",
        "subject",
      ),
    ]);
    if (!(await isManager(actorId, branchId))) {
      const assignments = await repository.assignmentsOf(actorId, branchId);
      if (!teaches(assignments, fields)) {
        throw error(
          403,
          "SYLLABUS_NOT_ASSIGNED",
          "You can add a syllabus only for a class and subject you are assigned to teach this year",
        );
      }
    }
    const created = await repository.create({ ...fields, branchId, createdById: actorId });
    await audit("SYLLABUS_CREATED", branchId, created.id, context, {
      afterData: {
        title: created.title,
        class: created.className,
        subject: created.subjectCode,
        academicYear: created.academicYearName,
        isPublished: created.isPublished,
      },
    });
    return present(created, true);
  };

  const update = async (
    actorId: string,
    branchId: string,
    id: string,
    changes: SyllabusChanges,
    context: AuditContext,
  ) => {
    const before = await loadEditable(actorId, branchId, id);
    const updated = await repository.update(id, changes);
    await audit(
      changes.isPublished !== undefined && changes.isPublished !== before.isPublished
        ? changes.isPublished
          ? "SYLLABUS_PUBLISHED"
          : "SYLLABUS_UNPUBLISHED"
        : "SYLLABUS_UPDATED",
      branchId,
      id,
      context,
      {
        beforeData: {
          title: before.title,
          description: before.description,
          isPublished: before.isPublished,
        },
        afterData: {
          title: updated.title,
          description: updated.description,
          isPublished: updated.isPublished,
        },
      },
    );
    return present(updated, true);
  };

  const remove = async (actorId: string, branchId: string, id: string, context: AuditContext) => {
    const syllabus = await loadEditable(actorId, branchId, id);
    await repository.remove(id, syllabus.attachmentFileId);
    // The file goes only after the delete has committed.
    if (syllabus.file) await storage.remove(syllabus.file.relativePath);
    await audit("SYLLABUS_DELETED", branchId, id, context, {
      beforeData: {
        title: syllabus.title,
        class: syllabus.className,
        subject: syllabus.subjectCode,
        academicYear: syllabus.academicYearName,
        hadFile: syllabus.file !== null,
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

  return { create, getOptions, list, openFile, remove, removeFile, setFile, update };
};

const syllabusService = createSyllabusService();

export type { SyllabusServiceOptions };
export {
  createSyllabusService,
  prismaSyllabusRepository,
  syllabusAttachmentRepository,
  syllabusService,
};
