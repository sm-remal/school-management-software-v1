import type { RequestHandler } from "express";
import multer, { MulterError } from "multer";
import path from "node:path";
import config from "../config";
import { allowedDocumentExtensions } from "../shared/storage/document-validation";
import { AppError } from "../utility/AppError";

// Multipart upload for a single image. The file is kept in memory (bounded by
// UPLOAD_IMAGE_MAX_BYTES) and only reaches disk after Sharp has decoded and
// re-encoded it, so an unvalidated upload is never written to storage.
// The declared type and extension are a first filter only; the real check is
// the image decode in image-processing.ts.

const allowedImageTypes = new Map([
  ["image/jpeg", [".jpg", ".jpeg"]],
  ["image/png", [".png"]],
  ["image/webp", [".webp"]],
]);

const unsupportedType = () =>
  new AppError(415, "Only JPEG, PNG, or WebP images can be uploaded", {
    code: "UNSUPPORTED_FILE_TYPE",
  });

const toAppError = (error: unknown, maxBytes: number, noun = "image"): unknown => {
  if (error instanceof MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      const limit =
        maxBytes >= 1_000_000
          ? `${Math.round((maxBytes / 1_000_000) * 10) / 10} MB`
          : `${Math.round(maxBytes / 1_000)} KB`;
      return new AppError(413, `The ${noun} must be ${limit} or smaller`, {
        code: "FILE_TOO_LARGE",
        details: { maxBytes },
      });
    }
    return new AppError(400, "The upload could not be read; send one image in the expected field", {
      code: "UPLOAD_INVALID",
      details: { reason: error.code },
    });
  }
  return error;
};

const singleImageUpload = (
  fieldName: string,
  maxBytes: number = config.upload_image_max_bytes,
): RequestHandler => {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 5, parts: 6 },
    fileFilter: (_request, file, callback) => {
      const extensions = allowedImageTypes.get(file.mimetype);
      const extension = path.extname(file.originalname).toLowerCase();
      if (!extensions?.includes(extension)) {
        callback(unsupportedType());
        return;
      }
      callback(null, true);
    },
  }).single(fieldName);

  return (request, response, next) => {
    upload(request, response, (error: unknown) => {
      if (error) {
        next(toAppError(error, maxBytes));
        return;
      }
      if (!request.file) {
        next(
          new AppError(400, "Choose an image to upload", {
            code: "FILE_REQUIRED",
            details: { field: fieldName },
          }),
        );
        return;
      }
      next();
    });
  };
};

// Multipart upload for one attachment (PDF, .docx, .pptx, .xlsx, JPEG/PNG/WebP).
// Kept in memory (bounded by UPLOAD_DOCUMENT_MAX_BYTES); the extension is a
// first filter only. The content check is validateDocument() in
// shared/storage/document-validation.ts, which runs before anything is written.
const singleDocumentUpload = (
  fieldName: string,
  maxBytes: number = config.upload_document_max_bytes,
): RequestHandler => {
  const upload = multer({
    storage: multer.memoryStorage(),
    // Browsers send UTF-8 file names (e.g. Bangla); busboy defaults to latin1.
    defParamCharset: "utf8",
    limits: { fileSize: maxBytes, files: 1, fields: 5, parts: 6 },
    fileFilter: (_request, file, callback) => {
      const extension = path.extname(file.originalname).toLowerCase();
      if (!allowedDocumentExtensions.includes(extension)) {
        callback(
          new AppError(
            415,
            "Only PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), or JPEG/PNG/WebP files can be uploaded",
            { code: "UNSUPPORTED_FILE_TYPE" },
          ),
        );
        return;
      }
      callback(null, true);
    },
  }).single(fieldName);

  return (request, response, next) => {
    upload(request, response, (error: unknown) => {
      if (error) {
        next(toAppError(error, maxBytes, "file"));
        return;
      }
      if (!request.file) {
        next(
          new AppError(400, "Choose a file to upload", {
            code: "FILE_REQUIRED",
            details: { field: fieldName },
          }),
        );
        return;
      }
      next();
    });
  };
};

// Removes path parts and control characters from a client file name, which is
// kept only as display metadata and never used to build a storage path.
const sanitizeOriginalName = (name: string): string => {
  const base = path.basename(name.replace(/\\/g, "/"));
  const cleaned = Array.from(base)
    .filter((character) => {
      const code = character.charCodeAt(0);
      // Also drop direction marks/overrides (e.g. U+202E), which can make
      // "photo‮gpj.exe" display as "photoexe.jpg".
      const bidi =
        (code >= 0x202a && code <= 0x202e) ||
        (code >= 0x2066 && code <= 0x2069) ||
        code === 0x200e ||
        code === 0x200f;
      return code >= 32 && code !== 127 && !bidi;
    })
    .join("")
    .trim();
  return (cleaned || "upload").slice(0, 120);
};

export { allowedImageTypes, sanitizeOriginalName, singleDocumentUpload, singleImageUpload };
