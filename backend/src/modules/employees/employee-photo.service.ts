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
  employeeNo: string;
  photoFileId: string | null;
}>;

type StoredPhoto = EntityStoredPhoto;

type EmployeePhotoRepository = Readonly<{
  findOwner(employeeId: string): Promise<PhotoOwner | null>;
  findFile(fileId: string): Promise<StoredPhoto | null>;
  // Creates the file record, points the employee at it, and marks the previous
  // file deleted, all in one transaction.
  replacePhoto(
    employeeId: string,
    file: NewPhotoFile,
    previousFileId: string | null,
  ): Promise<void>;
  removePhoto(employeeId: string, previousFileId: string): Promise<void>;
}>;

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const findStoredPhoto = (fileId: string) =>
  prisma.storedFile.findUnique({
    where: { id: fileId },
    select: { id: true, relativePath: true, mimeType: true, status: true, checksum: true },
  });

const prismaEmployeePhotoRepository: EmployeePhotoRepository = {
  async findOwner(employeeId) {
    return prisma.employee.findUnique({
      where: { id: employeeId },
      select: { branchId: true, employeeNo: true, photoFileId: true },
    });
  },
  findFile: findStoredPhoto,
  async replacePhoto(employeeId, file, previousFileId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.storedFile.create({
        data: {
          ...file,
          sizeBytes: BigInt(file.sizeBytes),
          category: "EMPLOYEE_PHOTO",
          relatedEntity: "Employee",
          relatedEntityId: employeeId,
          visibility: "PRIVATE",
          status: "ACTIVE",
        },
      });
      await transaction.employee.update({
        where: { id: employeeId },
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
  async removePhoto(employeeId, previousFileId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.employee.update({ where: { id: employeeId }, data: { photoFileId: null } });
      await transaction.storedFile.update({
        where: { id: previousFileId },
        data: { status: "DELETED", deletedAt: new Date() },
      });
    }, transactionOptions);
  },
};

type EmployeePhotoServiceOptions = Readonly<{
  repository?: EmployeePhotoRepository;
  storage?: FileStorage;
  processImage?: (input: Buffer) => Promise<ProcessedImage>;
  audit?: AuditServiceOptions;
}>;

const createEmployeePhotoService = (options: EmployeePhotoServiceOptions = {}) => {
  const repository = options.repository ?? prismaEmployeePhotoRepository;
  return createEntityPhotoService(
    {
      module: "employees",
      entityType: "Employee",
      auditPrefix: "EMPLOYEE_PHOTO",
      labelKey: "employeeNo",
      folder: (branchId) => `employees/${branchId}/profiles`,
      notFound: () =>
        new AppError(404, "The requested employee was not found", { code: "EMPLOYEE_NOT_FOUND" }),
      noPhoto: () =>
        new AppError(404, "This employee has no photo", { code: "EMPLOYEE_PHOTO_NOT_FOUND" }),
      // An employee's photo can always be changed while the record exists.
      notEditable: () =>
        new AppError(409, "This employee's photo cannot be changed", {
          code: "EMPLOYEE_PHOTO_LOCKED",
        }),
    },
    {
      repository: {
        async findOwner(employeeId) {
          const owner = await repository.findOwner(employeeId);
          return owner
            ? {
                branchId: owner.branchId,
                label: owner.employeeNo,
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

const employeePhotoService = createEmployeePhotoService();

export {
  createEmployeePhotoService,
  findStoredPhoto,
  prismaEmployeePhotoRepository,
  employeePhotoService,
};
export type { NewPhotoFile, PhotoOwner, StoredPhoto, EmployeePhotoRepository };
