import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { describe, it } from "vitest";
import type { FileStorage } from "../../../src/shared/storage/file-storage";
import {
  createStudentPhotoService,
  type NewPhotoFile,
  type PhotoOwner,
  type StoredPhoto,
  type StudentPhotoRepository,
} from "../../../src/modules/students/student-photo.service";
import { AppError } from "../../../src/utility/AppError";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const studentId = "6bc29ab7-c0bb-4d6f-9dd7-ef637c819077";
const oldFileId = "2d8e5c73-8c77-4f2b-9f93-ab2f3e4d5c33";

const context = {
  actorId: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};

const upload = { buffer: Buffer.from("raw-upload"), originalName: "face.jpg" };

type Fixture = Readonly<{
  owner?: PhotoOwner | null;
  previous?: StoredPhoto | null;
  failReplace?: boolean;
  invalidImage?: boolean;
}>;

const createService = (fixture: Fixture = {}) => {
  const log: string[] = [];
  const written = new Map<string, Buffer>();
  const replaced: { file: NewPhotoFile; previousFileId: string | null }[] = [];
  const events: PersistedAuditEvent[] = [];
  const owner =
    fixture.owner === undefined
      ? { branchId: mugdaId, studentNumber: "MUGDA-26-0001", photoFileId: oldFileId }
      : fixture.owner;
  const previous =
    fixture.previous === undefined
      ? {
          id: oldFileId,
          relativePath: `students/${mugdaId}/profiles/${oldFileId}.webp`,
          mimeType: "image/webp",
          status: "ACTIVE",
          checksum: "abc",
        }
      : fixture.previous;

  const repository: StudentPhotoRepository = {
    findOwner: async () => owner,
    findFile: async () => previous,
    replacePhoto: async (_id, file, previousFileId) => {
      log.push("db:replace");
      if (fixture.failReplace) throw new Error("database unavailable");
      replaced.push({ file, previousFileId });
    },
    removePhoto: async () => {
      log.push("db:remove");
    },
  };
  const storage: FileStorage = {
    write: async (relativePath, content) => {
      log.push(`write:${relativePath}`);
      written.set(relativePath, content);
    },
    remove: async (relativePath) => {
      log.push(`remove:${relativePath}`);
      written.delete(relativePath);
    },
    open: async () => ({
      stream: Readable.from([Buffer.from("img")]) as never,
      size: 3,
    }),
  };
  const service = createStudentPhotoService({
    repository,
    storage,
    processImage: async () => {
      if (fixture.invalidImage) {
        throw new AppError(422, "bad image", { code: "INVALID_IMAGE" });
      }
      return {
        content: Buffer.from("webp-bytes"),
        mimeType: "image/webp",
        extension: "webp",
        width: 300,
        height: 400,
      };
    },
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, log, written, replaced, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

describe("student photo service", () => {
  it("writes the new file, commits the database, then removes the old file", async () => {
    const { service, log, replaced, events } = createService();
    const result = await service.setPhoto(studentId, mugdaId, upload, context);

    const file = replaced[0]?.file;
    assert.equal(file?.id, result.photoFileId);
    assert.equal(file?.relativePath, `students/${mugdaId}/profiles/${result.photoFileId}.webp`);
    assert.equal(file?.uploadedById, context.actorId);
    assert.equal(file?.checksum.length, 64);
    assert.equal(replaced[0]?.previousFileId, oldFileId);
    assert.deepEqual(
      log.map((entry) => entry.split(":")[0]),
      ["write", "db", "remove"],
    );
    assert.equal(log[2], `remove:students/${mugdaId}/profiles/${oldFileId}.webp`);
    assert.equal(events[0]?.action, "STUDENT_PHOTO_REPLACED");
  });

  it("records a first photo as added", async () => {
    const { service, log, events } = createService({
      owner: { branchId: mugdaId, studentNumber: "MUGDA-26-0001", photoFileId: null },
    });
    await service.setPhoto(studentId, mugdaId, upload, context);
    assert.equal(log.filter((entry) => entry.startsWith("remove")).length, 0);
    assert.equal(events[0]?.action, "STUDENT_PHOTO_ADDED");
  });

  it("removes the new file and keeps the old one when the database fails", async () => {
    const { service, log, written } = createService({ failReplace: true });
    await assert.rejects(() => service.setPhoto(studentId, mugdaId, upload, context));

    assert.equal(written.size, 0);
    assert.equal(
      log.some((entry) => entry.includes(oldFileId) && entry.startsWith("remove")),
      false,
    );
  });

  it("never writes an invalid image", async () => {
    const { service, log } = createService({ invalidImage: true });
    await assert.rejects(
      () => service.setPhoto(studentId, mugdaId, upload, context),
      hasCode("INVALID_IMAGE"),
    );
    assert.deepEqual(log, []);
  });

  it("hides students from another branch before reading the upload", async () => {
    const { service, log } = createService({
      owner: { branchId: narayanganjId, studentNumber: "NAR-26-0001", photoFileId: null },
    });
    await assert.rejects(
      () => service.setPhoto(studentId, mugdaId, upload, context),
      hasCode("STUDENT_NOT_FOUND"),
    );
    await assert.rejects(() => service.openPhoto(studentId, mugdaId), hasCode("STUDENT_NOT_FOUND"));
    assert.deepEqual(log, []);
  });

  it("requires a signed-in uploader", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.setPhoto(studentId, mugdaId, upload, { ...context, actorId: null }),
      hasCode("AUTHENTICATION_REQUIRED"),
    );
  });

  it("removes a photo in the database before deleting the file", async () => {
    const { service, log, events } = createService();
    await service.removePhoto(studentId, mugdaId, context);
    assert.deepEqual(log, ["db:remove", `remove:students/${mugdaId}/profiles/${oldFileId}.webp`]);
    assert.equal(events[0]?.action, "STUDENT_PHOTO_REMOVED");
  });

  it("reports a missing or deleted photo as not found", async () => {
    const noPhoto = createService({
      owner: { branchId: mugdaId, studentNumber: "MUGDA-26-0001", photoFileId: null },
    });
    await assert.rejects(
      () => noPhoto.service.openPhoto(studentId, mugdaId),
      hasCode("STUDENT_PHOTO_NOT_FOUND"),
    );
    await assert.rejects(
      () => noPhoto.service.removePhoto(studentId, mugdaId, context),
      hasCode("STUDENT_PHOTO_NOT_FOUND"),
    );

    const deleted = createService({
      previous: {
        id: oldFileId,
        relativePath: "x.webp",
        mimeType: "image/webp",
        status: "DELETED",
        checksum: null,
      },
    });
    await assert.rejects(
      () => deleted.service.openPhoto(studentId, mugdaId),
      hasCode("STUDENT_PHOTO_NOT_FOUND"),
    );
  });

  it("opens an active photo with its type and checksum", async () => {
    const { service } = createService();
    const file = await service.openPhoto(studentId, mugdaId);
    assert.equal(file.mimeType, "image/webp");
    assert.equal(file.etag, "abc");
    file.stream.destroy();
  });
});
