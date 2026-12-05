import { type Request, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { createUploadRateLimiter } from "../../middlewares/security";
import { singleDocumentUpload } from "../../middlewares/uploader";
import { validateRequest } from "../../middlewares/validate-request";
import type { PermissionCode } from "../roles-permissions/permission-catalogue";
import {
  changeStatus,
  create,
  downloadFile,
  list,
  remove,
  removeFile,
  update,
  uploadFile,
} from "./notice.controller";
import {
  createNoticeSchema,
  listNoticesSchema,
  noticeParamsSchema,
  noticeStatusSchema,
  updateNoticeSchema,
} from "./notice.validation";

// Every route sits under /branches/:branchId so branch access is checked by
// middleware first. Organization-wide notices are reached through any branch
// the user can open; the service checks organization-wide rights for them.

const router = Router();
const uploadRateLimiter = createUploadRateLimiter();

const branch = (request: Request): string | undefined =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

const guard = (permission: PermissionCode) =>
  [authenticate, authorize(permission), requireBranchAccess(permission, branch)] as const;

router.get(
  "/branches/:branchId",
  ...guard("notices.read"),
  validateRequest(listNoticesSchema),
  list,
);

router.post(
  "/branches/:branchId",
  ...guard("notices.create"),
  validateRequest(createNoticeSchema),
  create,
);

// notices.create is the minimum; the service lets creators change only their
// own drafts and editors (notices.update) change anything in scope.
router.patch(
  "/branches/:branchId/:noticeId",
  ...guard("notices.create"),
  validateRequest(updateNoticeSchema),
  update,
);

router.post(
  "/branches/:branchId/:noticeId/status",
  ...guard("notices.publish"),
  validateRequest(noticeStatusSchema),
  changeStatus,
);

router.delete(
  "/branches/:branchId/:noticeId",
  ...guard("notices.create"),
  validateRequest(noticeParamsSchema),
  remove,
);

// Attachment: multipart field "file". Access is checked before the upload is read.
router.get(
  "/branches/:branchId/:noticeId/file",
  ...guard("notices.read"),
  validateRequest(noticeParamsSchema),
  downloadFile,
);

router.put(
  "/branches/:branchId/:noticeId/file",
  ...guard("notices.create"),
  uploadRateLimiter,
  validateRequest(noticeParamsSchema),
  singleDocumentUpload("file"),
  uploadFile,
);

router.delete(
  "/branches/:branchId/:noticeId/file",
  ...guard("notices.create"),
  validateRequest(noticeParamsSchema),
  removeFile,
);

export default router;
