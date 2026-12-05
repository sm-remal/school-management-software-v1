import assert from "node:assert/strict";
import sharp from "sharp";
import { describe, it } from "vitest";
import { validateDocument } from "../../../src/shared/storage/document-validation";
import { contentDisposition } from "../../../src/shared/storage/send-attachment";

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

// A minimal byte stream that looks like an Office Open XML package to the
// signature check (local file headers keep entry names in plain text).
const officePackage = (part: string, extra = "") =>
  Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from(`....[Content_Types].xml....${part}document.xml....${extra}`, "latin1"),
  ]);

describe("document validation", () => {
  it("accepts a PDF by its signature", async () => {
    const result = await validateDocument(Buffer.from("%PDF-1.7\n...", "latin1"), "syllabus.pdf");
    assert.equal(result.mimeType, "application/pdf");
    assert.equal(result.kind, "pdf");
  });

  it("rejects a file renamed to .pdf", async () => {
    await assert.rejects(
      () => validateDocument(Buffer.from("<script>alert(1)</script>"), "fake.pdf"),
      hasCode("INVALID_DOCUMENT"),
    );
  });

  it("accepts Word, PowerPoint and Excel packages with the matching part", async () => {
    assert.equal((await validateDocument(officePackage("word/"), "notes.docx")).kind, "docx");
    assert.equal((await validateDocument(officePackage("ppt/"), "slides.pptx")).kind, "pptx");
    assert.equal((await validateDocument(officePackage("xl/"), "marks.xlsx")).kind, "xlsx");
  });

  it("rejects a package whose parts do not match the extension, and plain ZIPs", async () => {
    await assert.rejects(
      () => validateDocument(officePackage("ppt/"), "notes.docx"),
      hasCode("INVALID_DOCUMENT"),
    );
    await assert.rejects(
      () =>
        validateDocument(
          Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("a.txt")]),
          "x.docx",
        ),
      hasCode("INVALID_DOCUMENT"),
    );
  });

  it("refuses macro-enabled packages", async () => {
    await assert.rejects(
      () => validateDocument(officePackage("word/", "word/vbaProject.bin"), "macro.docx"),
      hasCode("DOCUMENT_HAS_MACROS"),
    );
  });

  it("re-encodes images to WebP", async () => {
    const png = await sharp({
      create: { width: 40, height: 30, channels: 3, background: "#ffffff" },
    })
      .png()
      .toBuffer();
    const result = await validateDocument(png, "page.png");
    assert.equal(result.mimeType, "image/webp");
    assert.equal(result.extension, "webp");
  });

  it("refuses other types (old Office, archives, HTML, SVG)", async () => {
    for (const name of ["old.doc", "pack.zip", "page.html", "logo.svg", "run.exe"]) {
      await assert.rejects(
        () => validateDocument(Buffer.from("x"), name),
        hasCode("UNSUPPORTED_FILE_TYPE"),
      );
    }
  });
});

describe("attachment download header", () => {
  it("sends an ASCII fallback and the UTF-8 name", () => {
    const header = contentDisposition("সিলেবাস ২০২৬.pdf");
    assert.match(header, /^attachment; filename="[^"]+\.pdf"; filename\*=UTF-8''/);
    assert.ok(header.includes(encodeURIComponent("সিলেবাস ২০২৬.pdf")));
    assert.ok(!contentDisposition('a"b.pdf').includes('a"b'));
  });
});
