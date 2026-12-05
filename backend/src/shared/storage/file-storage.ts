import { randomUUID } from "node:crypto";
import { createReadStream, type ReadStream } from "node:fs";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import config from "../../config";
import { AppError } from "../../utility/AppError";
import { logger } from "../logger";

// Backend-local persistent storage (CONTEXT.md §8). Files live under
// STORAGE_ROOT/uploads; writes go through STORAGE_ROOT/temp and are renamed
// into place so a reader never sees a half-written file. Only relative paths
// are stored in the database and none are ever sent to the client.

type FileStorage = Readonly<{
  write(relativePath: string, content: Buffer): Promise<void>;
  remove(relativePath: string): Promise<void>;
  open(relativePath: string): Promise<Readonly<{ stream: ReadStream; size: number }>>;
}>;

const pathOutsideStorage = () =>
  new AppError(500, "The file path is not valid", { code: "STORAGE_PATH_INVALID" });

const fileMissing = () =>
  new AppError(404, "The requested file is not available", { code: "FILE_NOT_FOUND" });

// Resolves a stored relative path and refuses anything that escapes the base
// directory (for example "../../etc/passwd" or an absolute path).
const resolveInside = (baseDirectory: string, relativePath: string): string => {
  if (path.isAbsolute(relativePath) || relativePath.includes("\0")) {
    throw pathOutsideStorage();
  }
  const base = path.resolve(baseDirectory);
  const resolved = path.resolve(base, relativePath);
  if (resolved !== base && !resolved.startsWith(`${base}${path.sep}`)) {
    throw pathOutsideStorage();
  }
  return resolved;
};

const createFileStorage = (storageRoot: string = config.storage_root): FileStorage => {
  const uploadsRoot = path.join(storageRoot, "uploads");
  const tempRoot = path.join(storageRoot, "temp");

  return {
    async write(relativePath, content) {
      const target = resolveInside(uploadsRoot, relativePath);
      await mkdir(path.dirname(target), { recursive: true });
      await mkdir(tempRoot, { recursive: true });
      const temporary = path.join(tempRoot, `${randomUUID()}.tmp`);
      try {
        // "wx" refuses to overwrite: stored names are random and never reused.
        await writeFile(temporary, content, { flag: "wx" });
        await rename(temporary, target);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
    },
    async remove(relativePath) {
      try {
        await rm(resolveInside(uploadsRoot, relativePath), { force: true });
      } catch (error) {
        // A leftover file is an orphan, not a user-facing failure; log it for cleanup.
        logger.warn({ err: error, relativePath }, "Stored file could not be removed");
      }
    },
    async open(relativePath) {
      const target = resolveInside(uploadsRoot, relativePath);
      try {
        const details = await stat(target);
        if (!details.isFile()) {
          throw fileMissing();
        }
        return { stream: createReadStream(target), size: details.size };
      } catch (error) {
        if (error instanceof AppError) throw error;
        logger.error({ err: error, relativePath }, "Stored file is missing on disk");
        throw fileMissing();
      }
    },
  };
};

let defaultStorage: FileStorage | null = null;
const getFileStorage = (): FileStorage => {
  defaultStorage ??= createFileStorage();
  return defaultStorage;
};

export { createFileStorage, getFileStorage, resolveInside };
export type { FileStorage };
