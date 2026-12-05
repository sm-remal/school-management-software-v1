import { createHash, randomUUID } from "node:crypto";
import type { ReadStream } from "node:fs";
import path from "node:path";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { type ValidatedDocument, validateDocument } from "./document-validation";
import { type FileStorage, getFileStorage } from "./file-storage";

// Shared workflow for a record with one attachment (syllabus, class note,
// notice). branchId is null for an organization-wide record (a notice for all
// branches); its file is then stored without a branch.
// Same safe order as photos (entity-photo.service.ts):
//   validate content → write file → database transaction → delete old file.
// Permission checks (who may change this record) are the caller's job and
// must happen before setFile/removeFile is called.

type AttachmentOwner = Readonly<{
  branchId: string | null;
  label: string;
  fileId: string | null;
}>;

type StoredAttachment = Readonly<{
  id: string;
  relativePath: string;
  mimeType: string;
  extension: string | null;
  originalName: string;
  sizeBytes: number;
  status: string;
  checksum: string | null;
}>;

type NewAttachmentFile = Readonly<{
  id: string;
  branchId: string | null;
  uploadedById: string;
  originalName: string;
  storedName: string;
  relativePath: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  checksum: string;
}>;

type AttachmentRepository = Readonly<{
  findOwner(ownerId: string): Promise<AttachmentOwner | null>;
  findFile(fileId: string): Promise<StoredAttachment | null>;
  // One transaction: create the file record, point the owner at it, mark the
  // previous file deleted.
  replaceFile(
    ownerId: string,
    file: NewAttachmentFile,
    previousFileId: string | null,
  ): Promise<void>;
  removeFile(ownerId: string, previousFileId: string): Promise<void>;
}>;

type AttachmentConfig = Readonly<{
  module: string;
  entityType: string;
  auditPrefix: string;
  labelKey: string;
  folder: (branchId: string | null) => string;
  notFound: () => AppError;
}>;

type AttachmentServiceOptions = Readonly<{
  repository: AttachmentRepository;
  storage?: FileStorage | undefined;
  validate?: ((content: Buffer, originalName: string) => Promise<ValidatedDocument>) | undefined;
  audit?: AuditServiceOptions | undefined;
}>;

type UploadedDocument = Readonly<{ buffer: Buffer; originalName: string }>;

type OpenedAttachment = Readonly<{
  stream: ReadStream;
  size: number;
  mimeType: string;
  etag: string | null;
  fileName: string;
}>;

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

const noFile = () =>
  new AppError(404, "This record has no attached file", { code: "ATTACHMENT_NOT_FOUND" });

// The download keeps the uploaded name but the stored extension (an image is
// re-encoded to WebP).
const downloadName = (file: StoredAttachment): string => {
  const base = path.parse(file.originalName).name || "attachment";
  return file.extension ? `${base}.${file.extension}` : base;
};

const createEntityAttachmentService = (
  config: AttachmentConfig,
  options: AttachmentServiceOptions,
) => {
  const { repository } = options;
  const storage = options.storage ?? getFileStorage();
  const validate = options.validate ?? validateDocument;

  const ownerForBranch = async (ownerId: string, branchId: string | null) => {
    const owner = await repository.findOwner(ownerId);
    if (!owner || owner.branchId !== branchId) throw config.notFound();
    return owner;
  };

  const audit = (
    action: string,
    ownerId: string,
    branchId: string | null,
    context: AuditContext,
    afterData: Record<string, unknown>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action: `${config.auditPrefix}_${action}`,
        module: config.module,
        branchId,
        entityType: config.entityType,
        entityId: ownerId,
        afterData,
      },
      options.audit,
    );

  const setFile = async (
    ownerId: string,
    branchId: string | null,
    upload: UploadedDocument,
    context: AuditContext,
  ) => {
    if (!context.actorId) {
      throw new AppError(401, "Sign in again to upload files", { code: "AUTHENTICATION_REQUIRED" });
    }
    const owner = await ownerForBranch(ownerId, branchId);
    // Content validation happens before anything touches the disk.
    const document = await validate(upload.buffer, upload.originalName);

    const fileId = randomUUID();
    const storedName = `${fileId}.${document.extension}`;
    // Branch IDs and UUIDs come from the server, never from the request.
    const relativePath = `${config.folder(branchId)}/${storedName}`;
    await storage.write(relativePath, document.content);

    const previous = owner.fileId ? await repository.findFile(owner.fileId) : null;
    try {
      await repository.replaceFile(
        ownerId,
        {
          id: fileId,
          branchId,
          uploadedById: context.actorId,
          originalName: upload.originalName,
          storedName,
          relativePath,
          mimeType: document.mimeType,
          extension: document.extension,
          sizeBytes: document.content.length,
          checksum: createHash("sha256").update(document.content).digest("hex"),
        },
        previous?.id ?? null,
      );
    } catch (error) {
      await storage.remove(relativePath);
      throw error;
    }
    // The old file is removed only after the database change has committed.
    if (previous) await storage.remove(previous.relativePath);

    await audit(previous ? "FILE_REPLACED" : "FILE_ADDED", ownerId, branchId, context, {
      [config.labelKey]: owner.label,
      fileId,
      kind: document.kind,
      sizeBytes: document.content.length,
    });
    return {
      fileId,
      fileName: downloadName({
        id: fileId,
        relativePath,
        mimeType: document.mimeType,
        extension: document.extension,
        originalName: upload.originalName,
        sizeBytes: document.content.length,
        status: "ACTIVE",
        checksum: null,
      }),
      mimeType: document.mimeType,
      sizeBytes: document.content.length,
    };
  };

  const removeFile = async (ownerId: string, branchId: string | null, context: AuditContext) => {
    const owner = await ownerForBranch(ownerId, branchId);
    if (!owner.fileId) throw noFile();
    const previous = await repository.findFile(owner.fileId);
    await repository.removeFile(ownerId, owner.fileId);
    if (previous) await storage.remove(previous.relativePath);
    await audit("FILE_REMOVED", ownerId, branchId, context, {
      [config.labelKey]: owner.label,
      fileId: owner.fileId,
    });
  };

  const openFile = async (ownerId: string, branchId: string | null): Promise<OpenedAttachment> => {
    const owner = await ownerForBranch(ownerId, branchId);
    if (!owner.fileId) throw noFile();
    const file = await repository.findFile(owner.fileId);
    if (file?.status !== "ACTIVE") throw noFile();
    const { stream, size } = await storage.open(file.relativePath);
    return {
      stream,
      size,
      mimeType: file.mimeType,
      etag: file.checksum,
      fileName: downloadName(file),
    };
  };

  return { openFile, removeFile, setFile };
};

export { createEntityAttachmentService, downloadName };
export type {
  AttachmentConfig,
  AttachmentOwner,
  AttachmentRepository,
  NewAttachmentFile,
  OpenedAttachment,
  StoredAttachment,
  UploadedDocument,
};
