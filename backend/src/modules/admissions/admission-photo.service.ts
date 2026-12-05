import { prisma } from "../../lib/prisma";
import {
  createEntityPhotoService,
  type EntityPhotoRepository,
} from "../../shared/storage/entity-photo.service";
import type { FileStorage } from "../../shared/storage/file-storage";
import type { ProcessedImage } from "../../shared/storage/image-processing";
import { AppError } from "../../utility/AppError";
import type { AuditServiceOptions } from "../../utility/auditLog";
import { findStoredPhoto } from "../students/student-photo.service";

// Applicant photo. It can be changed while the application is open
// (SUBMITTED or APPROVED). On enrollment the same file is handed to the new
// student; on rejection or cancellation it is deleted (admission.service.ts).

const openStatuses = new Set(["SUBMITTED", "APPROVED"]);
const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const prismaAdmissionPhotoRepository: EntityPhotoRepository = {
  async findOwner(admissionId) {
    const admission = await prisma.admission.findUnique({
      where: { id: admissionId },
      select: { branchId: true, applicationNo: true, photoFileId: true, status: true },
    });
    return admission
      ? {
          branchId: admission.branchId,
          label: admission.applicationNo,
          photoFileId: admission.photoFileId,
          editable: openStatuses.has(admission.status),
        }
      : null;
  },
  findFile: findStoredPhoto,
  async replacePhoto(admissionId, file, previousFileId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.storedFile.create({
        data: {
          ...file,
          sizeBytes: BigInt(file.sizeBytes),
          category: "ADMISSION_PHOTO",
          relatedEntity: "Admission",
          relatedEntityId: admissionId,
          visibility: "PRIVATE",
          status: "ACTIVE",
        },
      });
      await transaction.admission.update({
        where: { id: admissionId },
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
  async removePhoto(admissionId, previousFileId) {
    await prisma.$transaction(async (transaction) => {
      await transaction.admission.update({
        where: { id: admissionId },
        data: { photoFileId: null },
      });
      await transaction.storedFile.update({
        where: { id: previousFileId },
        data: { status: "DELETED", deletedAt: new Date() },
      });
    }, transactionOptions);
  },
};

type AdmissionPhotoServiceOptions = Readonly<{
  repository?: EntityPhotoRepository;
  storage?: FileStorage;
  processImage?: (input: Buffer) => Promise<ProcessedImage>;
  audit?: AuditServiceOptions;
}>;

const createAdmissionPhotoService = (options: AdmissionPhotoServiceOptions = {}) =>
  createEntityPhotoService(
    {
      module: "admissions",
      entityType: "Admission",
      auditPrefix: "ADMISSION_PHOTO",
      labelKey: "applicationNo",
      folder: (branchId) => `admissions/${branchId}/photos`,
      notFound: () =>
        new AppError(404, "The requested admission application was not found", {
          code: "ADMISSION_NOT_FOUND",
        }),
      noPhoto: () =>
        new AppError(404, "This application has no photo", { code: "ADMISSION_PHOTO_NOT_FOUND" }),
      notEditable: () =>
        new AppError(
          409,
          "The photo can only be changed while the application is submitted or approved",
          { code: "ADMISSION_STATUS_INVALID" },
        ),
    },
    {
      repository: options.repository ?? prismaAdmissionPhotoRepository,
      storage: options.storage,
      processImage: options.processImage,
      audit: options.audit,
    },
  );

const admissionPhotoService = createAdmissionPhotoService();

export { admissionPhotoService, createAdmissionPhotoService, prismaAdmissionPhotoRepository };
