import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { createAdmissionPhotoService } from "../../../src/modules/admissions/admission-photo.service";
import type {
  EntityPhotoOwner,
  EntityPhotoRepository,
  NewPhotoFile,
} from "../../../src/shared/storage/entity-photo.service";
import type { FileStorage } from "../../../src/shared/storage/file-storage";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const admissionId = "5ab18fa6-bfaa-4c5e-8cc6-de526b708f66";

const context = {
  actorId: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};

const upload = { buffer: Buffer.from("raw"), originalName: "child.jpg" };

const createService = (owner: EntityPhotoOwner | null) => {
  const writes: string[] = [];
  const files: NewPhotoFile[] = [];
  const events: PersistedAuditEvent[] = [];
  const repository: EntityPhotoRepository = {
    findOwner: async () => owner,
    findFile: async () => null,
    replacePhoto: async (_id, file) => void files.push(file),
    removePhoto: async () => undefined,
  };
  const storage: FileStorage = {
    write: async (relativePath) => void writes.push(relativePath),
    remove: async () => undefined,
    open: async () => {
      throw new Error("not used");
    },
  };
  const service = createAdmissionPhotoService({
    repository,
    storage,
    processImage: async () => ({
      content: Buffer.from("webp"),
      mimeType: "image/webp",
      extension: "webp",
      width: 300,
      height: 400,
    }),
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, writes, files, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const openOwner = (overrides: Partial<EntityPhotoOwner> = {}): EntityPhotoOwner => ({
  branchId: mugdaId,
  label: "APP-26-0001",
  photoFileId: null,
  editable: true,
  ...overrides,
});

describe("admission photo service", () => {
  it("stores the photo under the branch's admission folder and audits it", async () => {
    const { service, writes, files, events } = createService(openOwner());
    const result = await service.setPhoto(admissionId, mugdaId, upload, context);

    assert.equal(writes[0], `admissions/${mugdaId}/photos/${result.photoFileId}.webp`);
    assert.equal(files[0]?.relativePath, writes[0]);
    assert.equal(events[0]?.action, "ADMISSION_PHOTO_ADDED");
    assert.equal(events[0]?.module, "admissions");
    assert.equal(
      (events[0]?.afterData as { applicationNo?: string } | undefined)?.applicationNo,
      "APP-26-0001",
    );
  });

  it("refuses changes once the application is closed", async () => {
    const closed = createService(openOwner({ editable: false, photoFileId: "f1" }));
    await assert.rejects(
      () => closed.service.setPhoto(admissionId, mugdaId, upload, context),
      hasCode("ADMISSION_STATUS_INVALID"),
    );
    await assert.rejects(
      () => closed.service.removePhoto(admissionId, mugdaId, context),
      hasCode("ADMISSION_STATUS_INVALID"),
    );
    assert.deepEqual(closed.writes, []);
  });

  it("hides applications from another branch", async () => {
    const { service, writes } = createService(openOwner({ branchId: narayanganjId }));
    await assert.rejects(
      () => service.setPhoto(admissionId, mugdaId, upload, context),
      hasCode("ADMISSION_NOT_FOUND"),
    );
    assert.deepEqual(writes, []);
  });

  it("reports an application without a photo", async () => {
    const { service } = createService(openOwner());
    await assert.rejects(
      () => service.openPhoto(admissionId, mugdaId),
      hasCode("ADMISSION_PHOTO_NOT_FOUND"),
    );
  });
});
