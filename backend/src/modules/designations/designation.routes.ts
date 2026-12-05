import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { create, list, status, update } from "./designation.controller";
import {
  createDesignationSchema,
  designationParamsSchema,
  listDesignationsSchema,
  updateDesignationSchema,
} from "./designation.validation";
const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
router.get(
  "/branches/:branchId",
  authenticate,
  authorize("employees.read"),
  requireBranchAccess("employees.read", branch),
  validateRequest(listDesignationsSchema),
  list,
);
router.post(
  "/branches/:branchId",
  authenticate,
  authorize("employees.create"),
  requireBranchAccess("employees.create", branch),
  validateRequest(createDesignationSchema),
  create,
);
router.patch(
  "/branches/:branchId/:designationId",
  authenticate,
  authorize("employees.update"),
  requireBranchAccess("employees.update", branch),
  validateRequest(updateDesignationSchema),
  update,
);
router.post(
  "/branches/:branchId/:designationId/activate",
  authenticate,
  authorize("employees.update"),
  requireBranchAccess("employees.update", branch),
  validateRequest(designationParamsSchema),
  status("ACTIVE"),
);
router.post(
  "/branches/:branchId/:designationId/deactivate",
  authenticate,
  authorize("employees.deactivate"),
  requireBranchAccess("employees.deactivate", branch),
  validateRequest(designationParamsSchema),
  status("INACTIVE"),
);
export default router;
