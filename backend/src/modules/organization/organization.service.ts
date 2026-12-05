import { createHash, randomUUID } from "node:crypto";
import { prisma } from "../../lib/prisma";
import type { OpenedPhoto, UploadedImage } from "../../shared/storage/entity-photo.service";
import { type FileStorage, getFileStorage } from "../../shared/storage/file-storage";
import { type ProcessedImage, processProfileImage } from "../../shared/storage/image-processing";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type {
  AuditContext,
  OrganizationProfile,
  OrganizationRepository,
  OrganizationRow,
  UpdateOrganizationInput,
} from "./organization.interface";

// The organization's profile and logo, shown on report cards, admit cards and
// printed reports. Branch addresses and phones live on each branch (Branches
// page). There is one organization. See docs/ORGANIZATION.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;
// Large enough to print sharply at the top of an A4 page.
const LOGO_MAX_DIMENSION = 800;

const select = {
  id: true,
  name: true,
  legalName: true,
  email: true,
  phone: true,
  website: true,
  address: true,
  logoFileId: true,
} as const;

const prismaOrganizationRepository: OrganizationRepository = {
  find: () => prisma.organization.findFirst({ select, orderBy: { createdAt: "asc" } }),
  update: (id, data) =>
    prisma.organization.update({
      where: { id },
      // Only the fields sent; `undefined` means "leave as is".
      data: Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)),
      select,
    }),
  findFile: (fileId) =>
    prisma.storedFile.findUnique({
      where: { id: fileId },
      select: { id: true, relativePath: true, mimeType: true, status: true, checksum: true },
    }),
  async replaceLogo(organizationId, file, previousFileId) {
    await prisma.$transaction(async (tx) => {
      await tx.storedFile.create({
        data: {
          ...file,
          branchId: null,
          sizeBytes: BigInt(file.sizeBytes),
          category: "ORGANIZATION_LOGO",
          relatedEntity: "Organization",
          relatedEntityId: organizationId,
          visibility: "PRIVATE",
          status: "ACTIVE",
        },
      });
      await tx.organization.update({
        where: { id: organizationId },
        data: { logoFileId: file.id },
      });
      if (previousFileId) {
        await tx.storedFile.update({
          where: { id: previousFileId },
          data: { status: "DELETED", deletedAt: new Date() },
        });
      }
    }, transactionOptions);
  },
  async removeLogo(organizationId, previousFileId) {
    await prisma.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: organizationId }, data: { logoFileId: null } });
      await tx.storedFile.update({
        where: { id: previousFileId },
        data: { status: "DELETED", deletedAt: new Date() },
      });
    }, transactionOptions);
  },
};

const notFound = () =>
  new AppError(404, "The organization profile was not found", { code: "ORGANIZATION_NOT_FOUND" });
const noLogo = () =>
  new AppError(404, "No logo has been uploaded", { code: "ORGANIZATION_LOGO_NOT_FOUND" });
const actorRequired = () =>
  new AppError(401, "Sign in again to upload files", { code: "AUTHENTICATION_REQUIRED" });

const toProfile = (row: OrganizationRow): OrganizationProfile => {
  const { logoFileId, ...rest } = row;
  return { ...rest, hasLogo: logoFileId !== null, logoVersion: logoFileId };
};

type OrganizationServiceOptions = Readonly<{
  repository?: OrganizationRepository;
  storage?: FileStorage;
  processImage?: (input: Buffer) => Promise<ProcessedImage>;
  audit?: AuditServiceOptions;
}>;

const createOrganizationService = (options: OrganizationServiceOptions = {}) => {
  const repository = options.repository ?? prismaOrganizationRepository;
  const storage = options.storage ?? getFileStorage();
  const processImage =
    options.processImage ?? ((input: Buffer) => processProfileImage(input, LOGO_MAX_DIMENSION));

  const load = async (): Promise<OrganizationRow> => {
    const row = await repository.find();
    if (!row) throw notFound();
    return row;
  };

  const audit = (action: string, organizationId: string, context: AuditContext, data: object) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "system-settings",
        branchId: null,
        entityType: "Organization",
        entityId: organizationId,
        afterData: { ...data },
      },
      options.audit,
    );

  const getProfile = async (): Promise<OrganizationProfile> => toProfile(await load());

  const updateProfile = async (
    input: UpdateOrganizationInput,
    context: AuditContext,
  ): Promise<OrganizationProfile> => {
    const before = await load();
    const changes = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    ) as UpdateOrganizationInput;
    const row = await repository.update(before.id, changes);
    await audit("ORGANIZATION_UPDATED", row.id, context, {
      changedFields: Object.keys(changes),
    });
    return toProfile(row);
  };

  // Same safe order as student photos: validate and re-encode, write the file,
  // commit the database change, then delete the old file.
  const setLogo = async (
    upload: UploadedImage,
    context: AuditContext,
  ): Promise<OrganizationProfile> => {
    if (!context.actorId) throw actorRequired();
    const organization = await load();
    const image = await processImage(upload.buffer);
    const fileId = randomUUID();
    const storedName = `${fileId}.${image.extension}`;
    const relativePath = `organization/logo/${storedName}`;
    await storage.write(relativePath, image.content);

    const previous = organization.logoFileId
      ? await repository.findFile(organization.logoFileId)
      : null;
    try {
      await repository.replaceLogo(
        organization.id,
        {
          id: fileId,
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
      await storage.remove(relativePath);
      throw error;
    }
    if (previous) await storage.remove(previous.relativePath);
    await audit(
      previous ? "ORGANIZATION_LOGO_REPLACED" : "ORGANIZATION_LOGO_ADDED",
      organization.id,
      context,
      {
        fileId,
        width: image.width,
        height: image.height,
      },
    );
    return toProfile({ ...organization, logoFileId: fileId });
  };

  const removeLogo = async (context: AuditContext): Promise<OrganizationProfile> => {
    const organization = await load();
    if (!organization.logoFileId) throw noLogo();
    const previous = await repository.findFile(organization.logoFileId);
    await repository.removeLogo(organization.id, organization.logoFileId);
    if (previous) await storage.remove(previous.relativePath);
    await audit("ORGANIZATION_LOGO_REMOVED", organization.id, context, {
      fileId: organization.logoFileId,
    });
    return toProfile({ ...organization, logoFileId: null });
  };

  const openLogo = async (): Promise<OpenedPhoto> => {
    const organization = await load();
    if (!organization.logoFileId) throw noLogo();
    const file = await repository.findFile(organization.logoFileId);
    if (file?.status !== "ACTIVE") throw noLogo();
    const { stream, size } = await storage.open(file.relativePath);
    return { stream, size, mimeType: file.mimeType, etag: file.checksum };
  };

  return { getProfile, openLogo, removeLogo, setLogo, updateProfile };
};

const organizationService = createOrganizationService();

export type { OrganizationServiceOptions };
export { createOrganizationService, organizationService, prismaOrganizationRepository };
