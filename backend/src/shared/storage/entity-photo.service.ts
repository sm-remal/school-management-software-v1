import { createHash, randomUUID } from "node:crypto";
import type { ReadStream } from "node:fs";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import { type FileStorage, getFileStorage } from "./file-storage";
import { type ProcessedImage, processProfileImage } from "./image-processing";

// Shared photo workflow for any record with a single photo (students, admission
// applications; later employees and guardians). The caller supplies how to find
// the owner and how to link the file; this module owns the safe order of work:
//   validate + re-encode → write file → database transaction → delete old file.

type EntityPhotoOwner = Readonly<{
  branchId: string;
  // Human-readable reference for the audit log (student ID, application no.).
  label: string;
  photoFileId: string | null;
  // False when the record's state no longer allows changing its photo.
  editable: boolean;
}>;

type EntityStoredPhoto = Readonly<{
  id: string;
  relativePath: string;
  mimeType: string;
  status: string;
  checksum: string | null;
}>;

type NewPhotoFile = Readonly<{
  id: string;
  branchId: string;
  uploadedById: string;
  originalName: string;
  storedName: string;
  relativePath: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  checksum: string;
}>;

type EntityPhotoRepository = Readonly<{
  findOwner(ownerId: string): Promise<EntityPhotoOwner | null>;
  findFile(fileId: string): Promise<EntityStoredPhoto | null>;
  // One transaction: create the file record, point the owner at it, mark the
  // previous file deleted.
  replacePhoto(ownerId: string, file: NewPhotoFile, previousFileId: string | null): Promise<void>;
  removePhoto(ownerId: string, previousFileId: string): Promise<void>;
}>;

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type EntityPhotoConfig = Readonly<{
  module: string;
  entityType: string;
  auditPrefix: string;
  labelKey: string;
  folder: (branchId: string) => string;
  notFound: () => AppError;
  noPhoto: () => AppError;
  notEditable: () => AppError;
}>;

type EntityPhotoServiceOptions = Readonly<{
  repository: EntityPhotoRepository;
  storage?: FileStorage | undefined;
  processImage?: ((input: Buffer) => Promise<ProcessedImage>) | undefined;
  audit?: AuditServiceOptions | undefined;
}>;

type UploadedImage = Readonly<{ buffer: Buffer; originalName: string }>;

type OpenedPhoto = Readonly<{
  stream: ReadStream;
  size: number;
  mimeType: string;
  etag: string | null;
}>;

const actorRequired = () =>
  new AppError(401, "Sign in again to upload files", { code: "AUTHENTICATION_REQUIRED" });

const createEntityPhotoService = (
  config: EntityPhotoConfig,
  options: EntityPhotoServiceOptions,
) => {
  const { repository } = options;
  const storage = options.storage ?? getFileStorage();
  const processImage = options.processImage ?? processProfileImage;

  const ownerForBranch = async (ownerId: string, branchId: string): Promise<EntityPhotoOwner> => {
    const owner = await repository.findOwner(ownerId);
    if (!owner || owner.branchId !== branchId) {
      throw config.notFound();
    }
    return owner;
  };

  const audit = (
    action: string,
    ownerId: string,
    branchId: string,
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

  const setPhoto = async (
    ownerId: string,
    branchId: string,
    upload: UploadedImage,
    context: AuditContext,
  ): Promise<Readonly<{ photoFileId: string }>> => {
    if (!context.actorId) {
      throw actorRequired();
    }
    const owner = await ownerForBranch(ownerId, branchId);
    if (!owner.editable) {
      throw config.notEditable();
    }
    // Validation and re-encoding happen before anything touches the disk.
    const image = await processImage(upload.buffer);

    const fileId = randomUUID();
    const storedName = `${fileId}.${image.extension}`;
    // Branch IDs and UUIDs come from the server, never from the request.
    const relativePath = `${config.folder(branchId)}/${storedName}`;
    await storage.write(relativePath, image.content);

    const previous = owner.photoFileId ? await repository.findFile(owner.photoFileId) : null;
    try {
      await repository.replacePhoto(
        ownerId,
        {
          id: fileId,
          branchId,
          uploadedById: context.actorId,
          originalName: upload.originalName,
          storedName,
          relativePath,
          mimeType: image.mimeType,
          extension: image.extension,
          sizeBytes: image.content.length,
          checksum: createHash("sha256").update(image.content).digest("hex"),
        },
        previous?.id ?? null,
      );
    } catch (error) {
      // The database did not accept the new photo: drop the file just written.
      await storage.remove(relativePath);
      throw error;
    }

    // The old file is removed only after the database change has committed.
    if (previous) {
      await storage.remove(previous.relativePath);
    }

    await audit(previous ? "REPLACED" : "ADDED", ownerId, branchId, context, {
      [config.labelKey]: owner.label,
      fileId,
      sizeBytes: image.content.length,
      width: image.width,
      height: image.height,
    });
    return { photoFileId: fileId };
  };

  const removePhoto = async (
    ownerId: string,
    branchId: string,
    context: AuditContext,
  ): Promise<void> => {
    const owner = await ownerForBranch(ownerId, branchId);
    if (!owner.photoFileId) {
      throw config.noPhoto();
    }
    if (!owner.editable) {
      throw config.notEditable();
    }
    const previous = await repository.findFile(owner.photoFileId);
    await repository.removePhoto(ownerId, owner.photoFileId);
    if (previous) {
      await storage.remove(previous.relativePath);
    }
    await audit("REMOVED", ownerId, branchId, context, {
      [config.labelKey]: owner.label,
      fileId: owner.photoFileId,
    });
  };

  const openPhoto = async (ownerId: string, branchId: string): Promise<OpenedPhoto> => {
    const owner = await ownerForBranch(ownerId, branchId);
    if (!owner.photoFileId) {
      throw config.noPhoto();
    }
    const file = await repository.findFile(owner.photoFileId);
    if (file?.status !== "ACTIVE") {
      throw config.noPhoto();
    }
    const { stream, size } = await storage.open(file.relativePath);
    return { stream, size, mimeType: file.mimeType, etag: file.checksum };
  };

  return { openPhoto, removePhoto, setPhoto };
};

export { createEntityPhotoService };
export type {
  EntityPhotoConfig,
  EntityPhotoOwner,
  EntityPhotoRepository,
  EntityStoredPhoto,
  NewPhotoFile,
  OpenedPhoto,
  UploadedImage,
};
