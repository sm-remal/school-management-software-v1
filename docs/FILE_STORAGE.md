# File Storage and Uploads

## Scope

This is the secure file upload foundation required by CONTEXT.md §8, which chose backend-local storage. The first use is **student profile photos**. The same pieces will serve employee and guardian photos, admission documents, ID cards, and class-note attachments.

| Piece | File |
|---|---|
| Storage (paths, atomic write, read, remove) | `backend/src/shared/storage/file-storage.ts` |
| Image validation and re-encoding (Sharp) | `backend/src/shared/storage/image-processing.ts` |
| Multipart upload middleware (Multer) | `backend/src/middlewares/uploader.ts` |
| Upload rate limit | `createUploadRateLimiter` in `backend/src/middlewares/security.ts` |
| Shared photo workflow (any record with one photo) | `backend/src/shared/storage/entity-photo.service.ts` |
| Photo streaming helper | `backend/src/shared/storage/send-photo.ts` |
| Student photo | `backend/src/modules/students/student-photo.service.ts` |
| Applicant photo | `backend/src/modules/admissions/admission-photo.service.ts` |

New dependencies, both listed in CONTEXT.md: `multer` and `sharp`.

## Configuration

| Variable | Meaning |
|---|---|
| `STORAGE_ROOT` | Absolute path of the persistent storage directory, outside `public_html` and the deployment folder. **Required in production.** Defaults to `backend/storage` in development and test (git-ignored). |
| `UPLOAD_IMAGE_MAX_BYTES` | Largest accepted image. Default 2,000,000 (2 MB); allowed range 100 KB–10 MB. |

Layout under `STORAGE_ROOT`:

```
uploads/students/{branchId}/profiles/{fileId}.webp
temp/                    (write-then-rename staging; normally empty)
```

## How an upload is handled

1. **Access first.** Authentication, permission (`students.update`), and branch scope are checked before the upload body is read. The upload rate limit allows at most 30 per window.
2. **Multer** keeps the file in memory with hard limits: one file, the configured size, and a few fields. The declared type and extension must be JPEG, PNG, or WebP. This is only a first filter.
3. **Sharp decodes the image.** Anything that is not really a JPEG, PNG, or WebP is rejected (`422 INVALID_IMAGE`), whatever its name or declared type. This includes renamed scripts, SVG, GIF, and truncated files. `limitInputPixels` guards against decompression bombs.
4. **The image is re-encoded** as a new WebP, at most 600×600, oriented from EXIF. EXIF and GPS metadata and any hidden trailing data are dropped.
5. **Written atomically.** The server builds the path from the branch ID and a random UUID; client names are never used. The file is written to `temp/` and renamed into place. Every path is resolved and checked to stay inside the storage root, which blocks path traversal.
6. **Database transaction.** A `StoredFile` row is created (private, `STUDENT_PHOTO`, with checksum, size, and uploader), the student points at it, and the previous photo row is marked `DELETED`.
7. If the database step fails, the new file is removed. **The old file is deleted only after the database change has committed.**
8. The action is audited: `STUDENT_PHOTO_ADDED`, `STUDENT_PHOTO_REPLACED`, or `STUDENT_PHOTO_REMOVED`.

The client's original file name is kept only as sanitized display metadata.

## Applicant photo (admission applications)

The admission form has an optional **Photo** field, with the same rules as student photos. It is stored under `uploads/admissions/{branchId}/photos/`.

| Application event | What happens to the photo |
|---|---|
| Submitted or approved | Can be added, replaced, or removed |
| **Enrolled** | The **same file** becomes the student's photo. It is not copied: the student points at it, its category becomes `STUDENT_PHOTO`, and the application releases it. |
| **Rejected or cancelled** | The file record is marked `DELETED` and the file is removed from disk. A child who was not admitted keeps no photo. The audit event records `photoDeleted: true`. |
| Enrolled, rejected, or cancelled | Further changes are refused (`409 ADMISSION_STATUS_INVALID`) |

On a new application, the photo is uploaded right after the application is saved, because only then does a record exist to attach it to. If that upload fails, the application stays saved and the page says so; the photo can be added from the application panel. Migration `20261116120000_admission_photo` adds `Admission.photoFileId` and extends the `Admission_branch_refs_check` trigger, so the photo must belong to the same branch.

## Attachments (syllabus, class notes)

Documents use the same storage and the same safe order. They have their own content check:

| Piece | File |
|---|---|
| Content validation (PDF, .docx, .pptx, .xlsx, images) | `backend/src/shared/storage/document-validation.ts` |
| Multipart upload (`singleDocumentUpload`, UTF-8 file names) | `backend/src/middlewares/uploader.ts` |
| Shared attachment workflow | `backend/src/shared/storage/entity-attachment.service.ts` |
| Download helper (`attachment`, RFC 5987 name, sandbox CSP) | `backend/src/shared/storage/send-attachment.ts` |

- The size limit is `UPLOAD_DOCUMENT_MAX_BYTES` (default 10 MB, range 100 KB–25 MB).
- Files are stored under `uploads/academic/{branchId}/syllabi/`, `uploads/academic/{branchId}/class-notes/`, and `uploads/notices/{branchId}/`.
- A notice for all branches has no branch. Its file goes under `uploads/notices/organization/`, and its `StoredFile.branchId` is null.

See [ACADEMIC_CONTENT.md](ACADEMIC_CONTENT.md) and [NOTICE_BOARD.md](NOTICE_BOARD.md) for the accepted types and the rules.

## Reading a photo

`GET /api/v1/students/branches/:branchId/:studentId/photo` (`students.read`) streams the file after the same branch check as the profile.
- Response headers: `Content-Type: image/webp`, `Cache-Control: private, max-age=300`, `ETag` (the checksum), and `X-Content-Type-Options: nosniff` (from Helmet).
- Responds `304` when the ETag matches.

The uploads directory is **never** served by `express.static`, and no filesystem path is sent to the client.

The frontend cannot put the bearer token on `<img src>`, so it fetches the image as a Blob (`apiClient.getBlob`) and shows an object URL. The query key includes `photoFileId`, so a new photo is fetched instead of a cached one.

## API

| Endpoint | Permission | Notes |
|---|---|---|
| `GET …/students/branches/:branchId/:studentId/photo` | `students.read` | Streams the photo; `404 STUDENT_PHOTO_NOT_FOUND` if none |
| `PUT …/students/branches/:branchId/:studentId/photo` | `students.update` | `multipart/form-data`, field `photo`. Returns `{ photoFileId }` |
| `DELETE …/students/branches/:branchId/:studentId/photo` | `students.update` | Removes the photo |

Student list and profile responses include `photoFileId` (or `null`).

| Error | Meaning |
|---|---|
| `400 FILE_REQUIRED` / `UPLOAD_INVALID` | No file, wrong field name, or too many parts |
| `413 FILE_TOO_LARGE` | Over `UPLOAD_IMAGE_MAX_BYTES` |
| `415 UNSUPPORTED_FILE_TYPE` | Declared type or extension not JPEG, PNG, or WebP |
| `422 INVALID_IMAGE` | Content is not a valid JPEG, PNG, or WebP image |
| `429 UPLOAD_RATE_LIMITED` | Too many uploads |

## Operations

- **Backups:** back up the database **and** `STORAGE_ROOT/uploads` together, so a database snapshot matches its files.
- **Orphans:** if deleting an old file fails (for example a locked file), the failure is logged as `Stored file could not be removed` and the request still succeeds. Rows with status `DELETED` mark files that are safe to remove. A scheduled cleanup job is not built yet.
- **Windows development:** Sharp's file cache is disabled (`sharp.cache({ files: 0 })`) so libvips never holds a stored file open, which would block deleting it on Windows.

## Not yet covered

- Guardian photos: reuse `createEntityPhotoService` with their own repository. Employee photos were added on 2026-12-01 for ID cards (`employee-photo.service.ts`, folder `employees/<branchId>/profiles/`, see [ID_CARDS.md](ID_CARDS.md#staff-photos)).
- Admission document scans and PDFs: documents need a separate type allowlist and no image re-encoding.
- Public website media (needs a separate public-media policy).
- Orphan cleanup job and storage usage reporting.
- Virus scanning or a quarantine step (`FileStatus.QUARANTINED` exists for this).
