# Academic Content (6.7)

6.7 is built in two steps:

1. **Syllabus**: done, described below.
2. **Class notes**: done, described in the Class notes section below. It uses the same permissions, attachment service and screen layout.

## Permissions

| Code | Allows |
| --- | --- |
| `academic-content.read` | View syllabi and class notes (drafts included) and download their files |
| `academic-content.create` | Add a syllabus for a class and subject the user is **assigned to teach** that year; edit, publish, attach files to, or delete **their own** syllabi |
| `academic-content.update` | Add, edit, publish, or delete **any** syllabus in the branch (academic administrators) |

All three are branch-scoped. They were added to the bootstrap roles that hold `employees.read`.

A teacher role needs only `read` and `create`. The teaching assignment comes from Academics → Teacher assignments: the employee's linked user account, the subject, and a section of the class in that academic year. Teachers lose edit rights on their own syllabus if the assignment is removed. An administrator can still edit it.

## Syllabus

- **Scope:** one syllabus belongs to an academic year, a class and a subject. Several syllabi per subject are allowed, for example one per term.
- **Fields:** title, optional description, and optionally one attached file.
- **Draft and published:**
  - New syllabi are drafts unless "Published" is ticked.
  - Today all staff with `read` see both drafts and published syllabi.
  - Only published syllabi will be shown to students and guardians once the portal exists.
- **Checks on create:** the year, class and subject must belong to the branch and be active (`SYLLABUS_REFERENCE_INACTIVE` otherwise). The database trigger `Syllabus_branch_refs_check` also enforces that the class, subject, year and file belong to the same branch.
- **Delete:** deleting a syllabus deletes its file too. The database row goes first, and the file is removed from disk only after that commits.

Migration `20261118170000_syllabus_content` adds `isPublished`, `createdById` and `updatedAt` to `Syllabus`.

## Attachments

Allowed files:

| Type | Accepted when |
| --- | --- |
| PDF | Starts with `%PDF-` |
| Word `.docx`, PowerPoint `.pptx`, Excel `.xlsx` | It is an Office Open XML package containing `[Content_Types].xml` and the matching `word/`, `ppt/` or `xl/` part |
| JPEG, PNG, WebP | It decodes as a real image. It is re-encoded to WebP at most 2400 px, and EXIF/GPS data is removed |

What is refused:

- Office files with macros (`vbaProject.bin`): `DOCUMENT_HAS_MACROS`.
- A file whose content does not match its extension, such as a script renamed to `.pdf`: `422 INVALID_DOCUMENT`.
- Every other type: `.doc`, `.ppt`, `.xls`, `.zip`, `.html`, `.svg`, `.exe` and so on, with `415 UNSUPPORTED_FILE_TYPE`.

How files are handled:

- **Size:** at most `UPLOAD_DOCUMENT_MAX_BYTES`, default 10 MB, configurable from 100 KB to 25 MB (`413 FILE_TOO_LARGE`).
- **Storage:** files are private and live under `STORAGE_ROOT/uploads/academic/{branchId}/syllabi/{fileId}.{ext}`, with `StoredFile.category = "SYLLABUS"`. The same safe order as photos applies: validate → write → database → remove the old file. See [FILE_STORAGE.md](FILE_STORAGE.md).
- **Download:** always an attachment, never shown inline. The file name is sent as `filename*=UTF-8''…`, so Bangla names are kept. Responses also carry `Content-Security-Policy: default-src 'none'; sandbox`. Upload file names are read as UTF-8.

## Class notes

- **Scope:** a note belongs to one **section** and one subject. The class and academic year come from the section; the server sets the class and never accepts it from the request.
- **Fields:**
  - title, plus optional note text (up to 5,000 characters);
  - optional **link**: `http://` or `https://` only, checked by the API and by a database check (`ClassNote_link_url_check`), so `javascript:` or `data:` links cannot be stored. The list opens links in a new tab with `rel="noopener noreferrer"`;
  - optional **available from / until** dates (until must be on or after from, also enforced by `ClassNote_available_range_check`);
  - one optional file, with the same rules as syllabus files, stored under `uploads/academic/{branchId}/class-notes/` with category `CLASS_NOTE`;
  - Draft or Published.
- **Teacher rights are stricter than for syllabi.** The teaching assignment must match the **exact section** and subject. A teacher of Mathematics in 12-A cannot post to 12-B. Managers (`academic-content.update`) can post anywhere.
- **Availability today:** the dates are stored and shown to staff. The future student portal will use them to hide notes outside the window.

Migration `20261118200000_class_notes` adds `isPublished`, `linkUrl`, `updatedAt`, the two checks, and an index on (section, subject). The existing trigger `ClassNote_branch_refs_check` keeps the class, section, subject and file in the same branch.

## API

All endpoints are under `/api/v1/academic-content/branches/:branchId`.

| Method and path | Permission |
| --- | --- |
| `GET /options` | `read` |
| `GET /syllabi?academicYearId=&classId=&subjectId=` | `read` |
| `POST /syllabi` | `create` (teachers: assigned class + subject only) |
| `PATCH /syllabi/:syllabusId` | `create` (own syllabus) or `update` |
| `DELETE /syllabi/:syllabusId` | `create` (own syllabus) or `update` |
| `GET /syllabi/:syllabusId/file` | `read` |
| `PUT /syllabi/:syllabusId/file` | `create` (own syllabus) or `update` |
| `DELETE /syllabi/:syllabusId/file` | `create` (own syllabus) or `update` |
| `GET /class-notes?academicYearId=&classId=&sectionId=&subjectId=` | `read` |
| `POST /class-notes` | `create` (teachers: assigned section + subject only) |
| `PATCH`, `DELETE /class-notes/:noteId` | `create` (own note) or `update` |
| `GET`, `PUT`, `DELETE /class-notes/:noteId/file` | download: `read`; change: `create` (own) or `update` |

Endpoint notes:

- **`GET /options`:** returns the active years, classes, sections and subjects, the configured class subjects, `canManage`, and the caller's teaching assignments. The forms use it, so no `academic-setup.read` is needed.
- **`GET /syllabi`:** each row includes `canEdit` for the caller and file metadata (name, type, size). Storage paths are never returned.
- **`PATCH /syllabi/:syllabusId`:** the body is `{ title?, description?, isPublished? }`. The year, class and subject cannot be changed; create a new syllabus instead.
- **`GET /syllabi/:syllabusId/file`:** downloads the file.
- **`POST /class-notes`:** the body is `{ sectionId, subjectId, title, content?, linkUrl?, availableFrom?, availableTo?, isPublished }`. `PATCH` takes the same fields except section and subject.
- **`PUT /syllabi/:syllabusId/file`:** `multipart/form-data` with the field `file`. It replaces any existing file and is rate-limited like photo uploads.

## Error codes

| Code | HTTP | When |
| --- | --- | --- |
| `SYLLABUS_NOT_FOUND` | 404 | Unknown, or belongs to another branch |
| `ACADEMIC_YEAR_NOT_FOUND`, `CLASS_NOT_FOUND`, `SUBJECT_NOT_FOUND` | 404 | The reference is not in this branch |
| `SYLLABUS_REFERENCE_INACTIVE` | 422 | The year, class or subject is inactive |
| `SYLLABUS_NOT_ASSIGNED` | 403 | A teacher tried to add a syllabus for a class or subject they do not teach |
| `SYLLABUS_EDIT_FORBIDDEN` | 403 | Not the author with a current assignment, and not an administrator |
| `CLASS_NOTE_NOT_FOUND`, `SECTION_NOT_FOUND` | 404 | Unknown, or in another branch |
| `CLASS_NOTE_REFERENCE_INACTIVE` | 422 | The section, its class or year, or the subject is inactive |
| `CLASS_NOTE_NOT_ASSIGNED` | 403 | A teacher tried to post to a section or subject they do not teach |
| `CLASS_NOTE_EDIT_FORBIDDEN` | 403 | Not the author with a current assignment, and not an administrator |
| `CLASS_NOTE_DATE_RANGE_INVALID` | 400 | "Until" is before "from" (also checked against stored dates on edit) |
| `ATTACHMENT_NOT_FOUND` | 404 | No file attached |
| `INVALID_DOCUMENT`, `DOCUMENT_HAS_MACROS` | 422 | Content check failed |
| `UNSUPPORTED_FILE_TYPE` | 415 | Extension not allowed |
| `FILE_TOO_LARGE` | 413 | Over the size limit |

## Audit

The audit actions are `SYLLABUS_CREATED`, `SYLLABUS_UPDATED`, `SYLLABUS_PUBLISHED`, `SYLLABUS_UNPUBLISHED`, `SYLLABUS_DELETED`, `SYLLABUS_FILE_ADDED`, `SYLLABUS_FILE_REPLACED`, and `SYLLABUS_FILE_REMOVED`, all in module `academic-content`. Class notes use the same set with the `CLASS_NOTE_` prefix (`CLASS_NOTE_CREATED`, `CLASS_NOTE_PUBLISHED`, `CLASS_NOTE_FILE_ADDED`, …).

## Frontend

**Class notes** is the page `/class-notes` (Academics → Class notes).

- **Filters:** branch, year, class, section and subject.
- **The form:** Year → Class → Section → Subject. Teachers only see their own sections and the subjects they teach there. Then the title, note, link, availability dates, file and Published.
- **The list:** shows "Open link ↗", a file download, and the availability window. Rows the user can edit have Edit, Publish, Attach/Replace/Remove file and Delete.

**Syllabus** is the page `/syllabus` (Academics → Syllabus).

- **Filters:** branch, academic year (current first), class, and subject.
- **New syllabus:**
  - Teachers only see the classes and subjects they teach. Administrators see every class and that class's configured subjects, or all subjects if none are configured.
  - The form has a title, a description, an optional file (uploaded right after saving), and a Published checkbox.
- **Rows the user can edit:** Edit, Publish/Unpublish, Attach/Replace file, Remove file, and Delete (with confirmation).
- **Download:** the file is fetched with the session token and saved under its original name.

## Deferred

- Student-specific notes (the schema has `ClassNote.rollNumber`; not used yet).
- Showing published syllabi and class notes, inside their availability window, in the student and guardian portal (depends on the portal decision).
- Virus scanning of uploads. Content checks are in place; an antivirus scan needs a server-side scanner, which has to be confirmed on cPanel.
