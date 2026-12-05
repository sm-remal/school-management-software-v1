import type { NextFunction, Request, Response } from "express";
import type { OpenedAttachment } from "./entity-attachment.service";

// Streams an authorized attachment as a download. Callers have already checked
// authentication, permission, and branch scope; the storage path is never sent.
// The file name is sent both as an ASCII fallback and RFC 5987 UTF-8, so
// Bangla names survive.
const contentDisposition = (fileName: string): string => {
  const fallback = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
};

const sendAttachment = (
  request: Request,
  response: Response,
  next: NextFunction,
  file: OpenedAttachment,
): void => {
  if (file.etag && request.headers["if-none-match"] === `"${file.etag}"`) {
    file.stream.destroy();
    response.status(304).end();
    return;
  }
  response.setHeader("Content-Type", file.mimeType);
  response.setHeader("Content-Length", String(file.size));
  response.setHeader("Cache-Control", "private, max-age=300");
  response.setHeader("Content-Disposition", contentDisposition(file.fileName));
  // Never render an uploaded file as a page in this origin.
  response.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  if (file.etag) response.setHeader("ETag", `"${file.etag}"`);
  file.stream.on("error", (error) => {
    if (!response.headersSent) next(error);
    else response.destroy(error);
  });
  file.stream.pipe(response);
};

export { contentDisposition, sendAttachment };
