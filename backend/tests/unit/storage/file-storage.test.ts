import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, it } from "vitest";
import { globalErrorHandler } from "../../../src/middlewares/globalErrorHandler";
import { sanitizeOriginalName, singleImageUpload } from "../../../src/middlewares/uploader";
import { createFileStorage, resolveInside } from "../../../src/shared/storage/file-storage";
import { processProfileImage } from "../../../src/shared/storage/image-processing";

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const png = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#2a6" } })
    .png()
    .toBuffer();

let root = "";

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "mf-storage-"));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("resolveInside", () => {
  it("keeps paths under the base directory", () => {
    const base = path.join(root, "uploads");
    assert.equal(
      resolveInside(base, "students/a/b.webp"),
      path.join(base, "students", "a", "b.webp"),
    );
  });

  it.each(["../secret.txt", "students/../../secret.txt", "/etc/passwd", "a\0b"])(
    "rejects %j",
    (relativePath) => {
      assert.throws(
        () => resolveInside(path.join(root, "uploads"), relativePath),
        hasCode("STORAGE_PATH_INVALID"),
      );
    },
  );
});

describe("file storage", () => {
  it("writes through temp, reads back, and removes", async () => {
    const storage = createFileStorage(root);
    await storage.write("students/b1/profiles/x.webp", Buffer.from("image-bytes"));

    const target = path.join(root, "uploads", "students", "b1", "profiles", "x.webp");
    assert.equal((await readFile(target)).toString(), "image-bytes");
    assert.deepEqual(readdirSync(path.join(root, "temp")), []);

    const opened = await storage.open("students/b1/profiles/x.webp");
    assert.equal(opened.size, 11);
    opened.stream.destroy();

    await storage.remove("students/b1/profiles/x.webp");
    assert.equal(existsSync(target), false);
  });

  it("reports a missing file as not found and ignores removing it", async () => {
    const storage = createFileStorage(root);
    await assert.rejects(() => storage.open("students/none.webp"), hasCode("FILE_NOT_FOUND"));
    await storage.remove("students/none.webp");
  });

  it("refuses to write outside the uploads directory", async () => {
    const storage = createFileStorage(root);
    await assert.rejects(
      () => storage.write("../escape.txt", Buffer.from("x")),
      hasCode("STORAGE_PATH_INVALID"),
    );
    assert.equal(existsSync(path.join(root, "escape.txt")), false);
  });
});

describe("processProfileImage", () => {
  it("re-encodes a large PNG as a resized WebP", async () => {
    const result = await processProfileImage(await png(1200, 800));
    const metadata = await sharp(result.content).metadata();

    assert.equal(result.mimeType, "image/webp");
    assert.equal(metadata.format, "webp");
    assert.equal(result.width, 600);
    assert.equal(result.height, 400);
    assert.equal(metadata.exif, undefined);
  });

  it("does not enlarge a small image", async () => {
    const result = await processProfileImage(await png(120, 80));
    assert.equal(result.width, 120);
  });

  it("drops EXIF data such as GPS location", async () => {
    const withExif = await sharp(await png(50, 50))
      .jpeg()
      .withExif({ IFD0: { Copyright: "secret-location" } })
      .toBuffer();
    assert.notEqual((await sharp(withExif).metadata()).exif, undefined);

    const result = await processProfileImage(withExif);
    assert.equal((await sharp(result.content).metadata()).exif, undefined);
  });

  it.each([
    ["plain text", Buffer.from("not an image at all")],
    ["an SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')],
    ["a truncated PNG", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
  ])("rejects %s", async (_label, input) => {
    await assert.rejects(() => processProfileImage(input), hasCode("INVALID_IMAGE"));
  });

  it("rejects a GIF even though Sharp can read it", async () => {
    const gif = await sharp(await png(10, 10))
      .gif()
      .toBuffer();
    await assert.rejects(() => processProfileImage(gif), hasCode("INVALID_IMAGE"));
  });
});

describe("singleImageUpload", () => {
  const app = express();
  app.put("/upload", singleImageUpload("photo", 50_000), (req, res) => {
    res.json({ size: req.file?.size, name: req.file?.originalname });
  });
  app.use(globalErrorHandler);

  it("accepts one allowed image", async () => {
    const response = await request(app)
      .put("/upload")
      .attach("photo", await png(10, 10), { filename: "face.png", contentType: "image/png" })
      .expect(200);
    assert.equal(response.body.name, "face.png");
  });

  it("rejects a disallowed type or extension", async () => {
    const response = await request(app)
      .put("/upload")
      .attach("photo", Buffer.from("<svg/>"), { filename: "x.svg", contentType: "image/svg+xml" })
      .expect(415);
    assert.equal(response.body.error.code, "UNSUPPORTED_FILE_TYPE");

    const mismatched = await request(app)
      .put("/upload")
      .attach("photo", Buffer.from("x"), { filename: "x.php", contentType: "image/png" })
      .expect(415);
    assert.equal(mismatched.body.error.code, "UNSUPPORTED_FILE_TYPE");
  });

  it("rejects a file over the size limit", async () => {
    const response = await request(app)
      .put("/upload")
      .attach("photo", Buffer.alloc(60_000, 1), { filename: "big.jpg", contentType: "image/jpeg" })
      .expect(413);
    assert.equal(response.body.error.code, "FILE_TOO_LARGE");
  });

  it("requires a file in the expected field", async () => {
    const missing = await request(app).put("/upload").field("note", "x").expect(400);
    assert.equal(missing.body.error.code, "FILE_REQUIRED");

    const wrongField = await request(app)
      .put("/upload")
      .attach("avatar", await png(10, 10), { filename: "a.png", contentType: "image/png" })
      .expect(400);
    assert.equal(wrongField.body.error.code, "UPLOAD_INVALID");
  });
});

describe("sanitizeOriginalName", () => {
  it("removes directories and control characters", () => {
    assert.equal(sanitizeOriginalName("..\\..\\windows\\evil.png"), "evil.png");
    assert.equal(sanitizeOriginalName("../../etc/pass\u0000wd.jpg"), "passwd.jpg");
    assert.equal(sanitizeOriginalName("   "), "upload");
    assert.equal(sanitizeOriginalName(`${"a".repeat(200)}.png`).length, 120);
  });

  it("removes direction overrides that disguise the extension", () => {
    assert.equal(sanitizeOriginalName("photo‮gpj.exe"), "photogpj.exe");
    assert.equal(sanitizeOriginalName("a⁦b⁩‎c.pdf"), "abc.pdf");
  });
});
