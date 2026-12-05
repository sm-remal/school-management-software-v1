import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { createUploadRateLimiter } from "../../middlewares/security";
import { singleImageUpload } from "../../middlewares/uploader";
import type { PermissionCode } from "../roles-permissions/permission-catalogue";
import {
  approve,
  cancel,
  create,
  detail,
  enroll,
  list,
  photo,
  reject,
  removePhoto,
  update,
  uploadPhoto,
} from "./admission.controller";
import {
  admissionParamsSchema,
  createAdmissionSchema,
  enrollSchema,
  listAdmissionsSchema,
  rejectSchema,
  reviewSchema,
  updateAdmissionSchema,
} from "./admission.validation";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

const guard = (permission: PermissionCode) =>
  [authenticate, authorize(permission), requireBranchAccess(permission, branch)] as const;

router.get(
  "/branches/:branchId",
  ...guard("admissions.read"),
  validateRequest(listAdmissionsSchema),
  list,
);
router.get(
  "/branches/:branchId/:admissionId",
  ...guard("admissions.read"),
  validateRequest(admissionParamsSchema),
  detail,
);
router.post(
  "/branches/:branchId",
  ...guard("admissions.create"),
  validateRequest(createAdmissionSchema),
  create,
);
router.patch(
  "/branches/:branchId/:admissionId",
  ...guard("admissions.update"),
  validateRequest(updateAdmissionSchema),
  update,
);
router.post(
  "/branches/:branchId/:admissionId/approve",
  ...guard("admissions.approve"),
  validateRequest(reviewSchema),
  approve,
);
router.post(
  "/branches/:branchId/:admissionId/reject",
  ...guard("admissions.approve"),
  validateRequest(rejectSchema),
  reject,
);
router.post(
  "/branches/:branchId/:admissionId/cancel",
  ...guard("admissions.update"),
  validateRequest(reviewSchema),
  cancel,
);
// Enrolling creates the student record, so it needs the student create permission.
router.post(
  "/branches/:branchId/:admissionId/enroll",
  ...guard("students.create"),
  validateRequest(enrollSchema),
  enroll,
);

// Applicant photo (multipart field "photo"). Attaching it is part of recording
// the application, so upload needs admissions.create; removing it is an edit.
const uploadRateLimiter = createUploadRateLimiter();
router.get(
  "/branches/:branchId/:admissionId/photo",
  ...guard("admissions.read"),
  validateRequest(admissionParamsSchema),
  photo,
);
router.put(
  "/branches/:branchId/:admissionId/photo",
  ...guard("admissions.create"),
  uploadRateLimiter,
  validateRequest(admissionParamsSchema),
  singleImageUpload("photo"),
  uploadPhoto,
);
router.delete(
  "/branches/:branchId/:admissionId/photo",
  ...guard("admissions.update"),
  validateRequest(admissionParamsSchema),
  removePhoto,
);

export default router;
