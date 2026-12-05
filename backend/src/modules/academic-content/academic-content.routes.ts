import { type Request, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { createUploadRateLimiter } from "../../middlewares/security";
import { singleDocumentUpload } from "../../middlewares/uploader";
import { validateRequest } from "../../middlewares/validate-request";
import type { PermissionCode } from "../roles-permissions/permission-catalogue";
import {
  createClassNote,
  createSyllabus,
  deleteClassNote,
  deleteSyllabus,
  downloadClassNoteFile,
  downloadSyllabusFile,
  getOptions,
  listClassNotes,
  listSyllabi,
  removeClassNoteFile,
  removeSyllabusFile,
  updateClassNote,
  updateSyllabus,
  uploadClassNoteFile,
  uploadSyllabusFile,
} from "./academic-content.controller";
import {
  createSchema,
  listSchema,
  noteCreateSchema,
  noteListSchema,
  noteSchema,
  noteUpdateSchema,
  optionsSchema,
  syllabusSchema,
  updateSchema,
} from "./academic-content.validation";

const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

const guard = (permission: PermissionCode) =>
  [authenticate, authorize(permission), requireBranchAccess(permission, branch)] as const;

const router = Router();
const uploadRateLimiter = createUploadRateLimiter();

// Years, classes, subjects and the caller's teaching assignments for the forms.
router.get(
  "/branches/:branchId/options",
  ...guard("academic-content.read"),
  validateRequest(optionsSchema),
  getOptions,
);

router.get(
  "/branches/:branchId/syllabi",
  ...guard("academic-content.read"),
  validateRequest(listSchema),
  listSyllabi,
);
// Creating needs academic-content.create; teachers are further limited to
// their assigned class + subject (service). Edits are checked per record.
router.post(
  "/branches/:branchId/syllabi",
  ...guard("academic-content.create"),
  validateRequest(createSchema),
  createSyllabus,
);
router.patch(
  "/branches/:branchId/syllabi/:syllabusId",
  ...guard("academic-content.create"),
  validateRequest(updateSchema),
  updateSyllabus,
);
router.delete(
  "/branches/:branchId/syllabi/:syllabusId",
  ...guard("academic-content.create"),
  validateRequest(syllabusSchema),
  deleteSyllabus,
);

// Attachment: multipart field "file". Access is checked before the upload is read.
router.get(
  "/branches/:branchId/syllabi/:syllabusId/file",
  ...guard("academic-content.read"),
  validateRequest(syllabusSchema),
  downloadSyllabusFile,
);
router.put(
  "/branches/:branchId/syllabi/:syllabusId/file",
  ...guard("academic-content.create"),
  uploadRateLimiter,
  validateRequest(syllabusSchema),
  singleDocumentUpload("file"),
  uploadSyllabusFile,
);
router.delete(
  "/branches/:branchId/syllabi/:syllabusId/file",
  ...guard("academic-content.create"),
  validateRequest(syllabusSchema),
  removeSyllabusFile,
);

// ------------------------------------------------------------- class notes

router.get(
  "/branches/:branchId/class-notes",
  ...guard("academic-content.read"),
  validateRequest(noteListSchema),
  listClassNotes,
);
router.post(
  "/branches/:branchId/class-notes",
  ...guard("academic-content.create"),
  validateRequest(noteCreateSchema),
  createClassNote,
);
router.patch(
  "/branches/:branchId/class-notes/:noteId",
  ...guard("academic-content.create"),
  validateRequest(noteUpdateSchema),
  updateClassNote,
);
router.delete(
  "/branches/:branchId/class-notes/:noteId",
  ...guard("academic-content.create"),
  validateRequest(noteSchema),
  deleteClassNote,
);
router.get(
  "/branches/:branchId/class-notes/:noteId/file",
  ...guard("academic-content.read"),
  validateRequest(noteSchema),
  downloadClassNoteFile,
);
router.put(
  "/branches/:branchId/class-notes/:noteId/file",
  ...guard("academic-content.create"),
  uploadRateLimiter,
  validateRequest(noteSchema),
  singleDocumentUpload("file"),
  uploadClassNoteFile,
);
router.delete(
  "/branches/:branchId/class-notes/:noteId/file",
  ...guard("academic-content.create"),
  validateRequest(noteSchema),
  removeClassNoteFile,
);

export default router;
