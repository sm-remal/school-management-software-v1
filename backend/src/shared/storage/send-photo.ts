import type { NextFunction, Request, Response } from "express";
import type { OpenedPhoto } from "./entity-photo.service";

// Streams an authorized photo. Callers have already checked authentication,
// permission, and branch scope; the storage path is never sent to the client.
const sendPhoto = (
  request: Request,
  response: Response,
  next: NextFunction,
  file: OpenedPhoto,
  downloadName: string,
): void => {
  if (file.etag && request.headers["if-none-match"] === `"${file.etag}"`) {
    file.stream.destroy();
    response.status(304).end();
    return;
  }
  response.setHeader("Content-Type", file.mimeType);
  response.setHeader("Content-Length", String(file.size));
  response.setHeader("Cache-Control", "private, max-age=300");
  response.setHeader("Content-Disposition", `inline; filename="${downloadName}"`);
  if (file.etag) {
    response.setHeader("ETag", `"${file.etag}"`);
  }
  file.stream.on("error", (error) => {
    if (!response.headersSent) {
      next(error);
    } else {
      response.destroy(error);
    }
  });
  file.stream.pipe(response);
};

export { sendPhoto };
