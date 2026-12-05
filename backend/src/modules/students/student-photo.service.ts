import { prisma } from "../../lib/prisma";
import {
  createEntityPhotoService,
  type EntityStoredPhoto,
  type NewPhotoFile,
} from "../../shared/storage/entity-photo.service";
import type { FileStorage } from "../../shared/storage/file-storage";
import type { ProcessedImage } from "../../shared/storage/image-processing";
import { AppError } from "../../utility/AppError";
import type { AuditServiceOptions } from "../../utility/auditLog";

type PhotoOwner = Readonly<{
  branchId: string;
  studentNumber: string;
  photoFileId: string | null;
}>;

type StoredPhoto = EntityStoredPhoto;

type StudentPhotoRepository = Readonly<{
  findOwner(studentId: string): Promise<PhotoOwner | null>;
  findFile(fileId: string): Promise<StoredPhoto | null>;
  // Creates the file record, points the student at it, and marks the previous
  // file deleted, all in one transaction.
  replacePhoto(studentId: string, file: NewPhotoFile, previousFileId: string | null): Promise<void>;
  removePhoto(studentId: string, previousFileId: string): Promise<void>;
}>;

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const findStoredPhoto = (fileId: string) =>
  prisma.storedFile.findUnique({
    where: { id: fileId },
    select: { id: true, relativePath: true, mimeType: true, status: true, checksum: true },
  });

const prismaStudentPhotoRepository: StudentPhotoRepository = {
  async findOwner(studentId) {
    return prisma.student.findUnique({
      where: { id: studentId },
      select: { branchId: true, studentNumber: true, photoFileId: true },
    });
  },
  findFile: findStoredPhoto,
  async replacePhoto(studentId, file, previousFileId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.storedFile.create({
        data: {
          ...file,
          sizeBytes: BigInt(file.sizeBytes),
          category: "STUDENT_PHOTO",
          relatedEntity: "Student",
          relatedEntityId: studentId,
          visibility: "PRIVATE",
          status: "ACTIVE",
        },
      });
      await transaction.student.update({
        where: { id: studentId },
        data: { photoFileId: file.id },
      });
      if (previousFileId) {
        await transaction.storedFile.update({
          where: { id: previousFileId },
          data: { status: "DELETED", deletedAt: new Date() },
        });
      }
    }, transactionOptions);
  },
  async removePhoto(studentId, previousFileId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.student.update({ where: { id: studentId }, data: { photoFileId: null } });
      await transaction.storedFile.update({
        where: { id: previousFileId },
        data: { status: "DELETED", deletedAt: new Date() },
      });
    }, transactionOptions);
  },
};

type StudentPhotoServiceOptions = Readonly<{
  repository?: StudentPhotoRepository;
  storage?: FileStorage;
  processImage?: (input: Buffer) => Promise<ProcessedImage>;
  audit?: AuditServiceOptions;
}>;

const createStudentPhotoService = (options: StudentPhotoServiceOptions = {}) => {
  const repository = options.repository ?? prismaStudentPhotoRepository;
  return createEntityPhotoService(
    {
      module: "students",
      entityType: "Student",
      auditPrefix: "STUDENT_PHOTO",
      labelKey: "studentNumber",
      folder: (branchId) => `students/${branchId}/profiles`,
      notFound: () =>
        new AppError(404, "The requested student was not found", { code: "STUDENT_NOT_FOUND" }),
      noPhoto: () =>
        new AppError(404, "This student has no photo", { code: "STUDENT_PHOTO_NOT_FOUND" }),
      // A student's photo can always be changed while the record exists.
      notEditable: () =>
        new AppError(409, "This student's photo cannot be changed", {
          code: "STUDENT_PHOTO_LOCKED",
        }),
    },
    {
      repository: {
        async findOwner(studentId) {
          const owner = await repository.findOwner(studentId);
          return owner
            ? {
                branchId: owner.branchId,
                label: owner.studentNumber,
                photoFileId: owner.photoFileId,
                editable: true,
              }
            : null;
        },
        findFile: repository.findFile,
        replacePhoto: repository.replacePhoto,
        removePhoto: repository.removePhoto,
      },
      storage: options.storage,
      processImage: options.processImage,
      audit: options.audit,
    },
  );
};

const studentPhotoService = createStudentPhotoService();

export {
  createStudentPhotoService,
  findStoredPhoto,
  prismaStudentPhotoRepository,
  studentPhotoService,
};
export type { NewPhotoFile, PhotoOwner, StoredPhoto, StudentPhotoRepository };
