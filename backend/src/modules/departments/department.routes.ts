import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { create, list, status, update } from "./department.controller";
import {
  createDepartmentSchema,
  departmentParamsSchema,
  listDepartmentsSchema,
  updateDepartmentSchema,
} from "./department.validation";
const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
router.get(
  "/branches/:branchId",
  authenticate,
  authorize("employees.read"),
  requireBranchAccess("employees.read", branch),
  validateRequest(listDepartmentsSchema),
  list,
);
router.post(
  "/branches/:branchId",
  authenticate,
  authorize("employees.create"),
  requireBranchAccess("employees.create", branch),
  validateRequest(createDepartmentSchema),
  create,
);
router.patch(
  "/branches/:branchId/:departmentId",
  authenticate,
  authorize("employees.update"),
  requireBranchAccess("employees.update", branch),
  validateRequest(updateDepartmentSchema),
  update,
);
router.post(
  "/branches/:branchId/:departmentId/activate",
  authenticate,
  authorize("employees.update"),
  requireBranchAccess("employees.update", branch),
  validateRequest(departmentParamsSchema),
  status("ACTIVE"),
);
router.post(
  "/branches/:branchId/:departmentId/deactivate",
  authenticate,
  authorize("employees.deactivate"),
  requireBranchAccess("employees.deactivate", branch),
  validateRequest(departmentParamsSchema),
  status("INACTIVE"),
);
export default router;
