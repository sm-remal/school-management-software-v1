import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { createUploadRateLimiter } from "../../middlewares/security";
import { singleImageUpload } from "../../middlewares/uploader";
import { validateRequest } from "../../middlewares/validate-request";
import {
  create,
  detail,
  list,
  photo,
  removePhoto,
  status,
  update,
  uploadPhoto,
} from "./employee.controller";
import {
  createEmployeeSchema,
  employeeParamsSchema,
  listEmployeesSchema,
  updateEmployeeSchema,
} from "./employee.validation";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

router.get(
  "/branches/:branchId",
  authenticate,
  authorize("employees.read"),
  requireBranchAccess("employees.read", branch),
  validateRequest(listEmployeesSchema),
  list,
);
router.get(
  "/branches/:branchId/:employeeId",
  authenticate,
  authorize("employees.read"),
  requireBranchAccess("employees.read", branch),
  validateRequest(employeeParamsSchema),
  detail,
);
router.post(
  "/branches/:branchId",
  authenticate,
  authorize("employees.create"),
  requireBranchAccess("employees.create", branch),
  validateRequest(createEmployeeSchema),
  create,
);
router.patch(
  "/branches/:branchId/:employeeId",
  authenticate,
  authorize("employees.update"),
  requireBranchAccess("employees.update", branch),
  validateRequest(updateEmployeeSchema),
  update,
);
router.post(
  "/branches/:branchId/:employeeId/activate",
  authenticate,
  authorize("employees.update"),
  requireBranchAccess("employees.update", branch),
  validateRequest(employeeParamsSchema),
  status("ACTIVE"),
);
router.post(
  "/branches/:branchId/:employeeId/deactivate",
  authenticate,
  authorize("employees.deactivate"),
  requireBranchAccess("employees.deactivate", branch),
  validateRequest(employeeParamsSchema),
  status("INACTIVE"),
);

// Photo: multipart field "photo". Access is checked before the upload is read.
const uploadRateLimiter = createUploadRateLimiter();
router.get(
  "/branches/:branchId/:employeeId/photo",
  authenticate,
  authorize("employees.read"),
  requireBranchAccess("employees.read", branch),
  validateRequest(employeeParamsSchema),
  photo,
);
router.put(
  "/branches/:branchId/:employeeId/photo",
  authenticate,
  authorize("employees.update"),
  requireBranchAccess("employees.update", branch),
  uploadRateLimiter,
  validateRequest(employeeParamsSchema),
  singleImageUpload("photo"),
  uploadPhoto,
);
router.delete(
  "/branches/:branchId/:employeeId/photo",
  authenticate,
  authorize("employees.update"),
  requireBranchAccess("employees.update", branch),
  validateRequest(employeeParamsSchema),
  removePhoto,
);

export default router;
