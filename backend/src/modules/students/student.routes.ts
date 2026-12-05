import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import type { PermissionCode } from "../roles-permissions/permission-catalogue";
import { createUploadRateLimiter } from "../../middlewares/security";
import { singleImageUpload } from "../../middlewares/uploader";
import {
  addGuardian,
  detail,
  list,
  photo,
  removePhoto,
  update,
  updateEnrollment,
  updateGuardian,
  uploadPhoto,
} from "./student.controller";
import {
  addGuardianSchema,
  listStudentsSchema,
  studentParamsSchema,
  updateEnrollmentSchema,
  updateGuardianSchema,
  updateStudentSchema,
} from "./student.validation";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

const guard = (permission: PermissionCode) =>
  [authenticate, authorize(permission), requireBranchAccess(permission, branch)] as const;

router.get(
  "/branches/:branchId",
  ...guard("students.read"),
  validateRequest(listStudentsSchema),
  list,
);
router.get(
  "/branches/:branchId/:studentId",
  ...guard("students.read"),
  validateRequest(studentParamsSchema),
  detail,
);
router.patch(
  "/branches/:branchId/:studentId",
  ...guard("students.update"),
  validateRequest(updateStudentSchema),
  update,
);
router.post(
  "/branches/:branchId/:studentId/guardians",
  ...guard("students.update"),
  validateRequest(addGuardianSchema),
  addGuardian,
);
router.patch(
  "/branches/:branchId/:studentId/guardians/:guardianId",
  ...guard("students.update"),
  validateRequest(updateGuardianSchema),
  updateGuardian,
);
router.patch(
  "/branches/:branchId/:studentId/enrollment",
  ...guard("students.update"),
  validateRequest(updateEnrollmentSchema),
  updateEnrollment,
);

// Photo: multipart field "photo". Access is checked before the upload is read.
const uploadRateLimiter = createUploadRateLimiter();
router.get(
  "/branches/:branchId/:studentId/photo",
  ...guard("students.read"),
  validateRequest(studentParamsSchema),
  photo,
);
router.put(
  "/branches/:branchId/:studentId/photo",
  ...guard("students.update"),
  uploadRateLimiter,
  validateRequest(studentParamsSchema),
  singleImageUpload("photo"),
  uploadPhoto,
);
router.delete(
  "/branches/:branchId/:studentId/photo",
  ...guard("students.update"),
  validateRequest(studentParamsSchema),
  removePhoto,
);

export default router;
