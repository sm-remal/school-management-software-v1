import path from "node:path";
import { AppError } from "../../utility/AppError";
import { processProfileImage } from "./image-processing";

// Validates an attachment by its content, never by its name or declared type
// alone (see docs/FILE_STORAGE.md, "Attachments").
//
// - PDF: must start with the "%PDF-" signature.
// - Word / PowerPoint / Excel: must be an Office Open XML package (a ZIP that
//   holds [Content_Types].xml and the matching word/, ppt/ or xl/ part).
//   Macro-enabled packages (vbaProject.bin) are refused.
// - JPEG / PNG / WebP: decoded and re-encoded by Sharp (EXIF/GPS stripped).
// Old binary Office formats (.doc, .ppt, .xls), archives, scripts, HTML and
// SVG are not accepted.

type DocumentKind = "pdf" | "docx" | "pptx" | "xlsx" | "image";

type ValidatedDocument = Readonly<{
  content: Buffer;
  mimeType: string;
  extension: string;
  kind: DocumentKind;
}>;

const officeTypes: Readonly<
  Record<string, { kind: DocumentKind; part: string; mimeType: string }>
> = {
  ".docx": {
    kind: "docx",
    part: "word/",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
  ".pptx": {
    kind: "pptx",
    part: "ppt/",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  },
  ".xlsx": {
    kind: "xlsx",
    part: "xl/",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
};

const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".webp"]);

// Extensions the upload middleware lets through to this check.
const allowedDocumentExtensions: readonly string[] = [
  ".pdf",
  ...Object.keys(officeTypes),
  ...imageExtensions,
];

const unsupported = () =>
  new AppError(
    415,
    "Only PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), or JPEG/PNG/WebP files can be uploaded",
    {
      code: "UNSUPPORTED_FILE_TYPE",
    },
  );

const invalid = (expected: string) =>
  new AppError(422, `The file is not a valid ${expected} file`, { code: "INVALID_DOCUMENT" });

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const PDF_SIGNATURE = Buffer.from("%PDF-", "latin1");

// ZIP local headers keep entry names uncompressed, so a byte search is enough
// to see which parts the package declares.
const hasEntry = (content: Buffer, name: string): boolean =>
  content.includes(Buffer.from(name, "latin1"));

const validateDocument = async (
  content: Buffer,
  originalName: string,
): Promise<ValidatedDocument> => {
  const extension = path.extname(originalName).toLowerCase();

  if (extension === ".pdf") {
    if (!content.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)) throw invalid("PDF");
    return { content, mimeType: "application/pdf", extension: "pdf", kind: "pdf" };
  }

  const office = officeTypes[extension];
  if (office) {
    const label = extension.slice(1).toUpperCase();
    if (
      !content.subarray(0, ZIP_SIGNATURE.length).equals(ZIP_SIGNATURE) ||
      !hasEntry(content, "[Content_Types].xml") ||
      !hasEntry(content, office.part)
    ) {
      throw invalid(label);
    }
    if (hasEntry(content, "vbaProject.bin")) {
      throw new AppError(422, "Files with macros cannot be uploaded", {
        code: "DOCUMENT_HAS_MACROS",
      });
    }
    return { content, mimeType: office.mimeType, extension: extension.slice(1), kind: office.kind };
  }

  if (imageExtensions.has(extension)) {
    // Larger than a profile photo so scanned pages stay readable.
    const image = await processProfileImage(content, 2400);
    return {
      content: image.content,
      mimeType: image.mimeType,
      extension: image.extension,
      kind: "image",
    };
  }

  throw unsupported();
};

export { allowedDocumentExtensions, validateDocument };
export type { DocumentKind, ValidatedDocument };
