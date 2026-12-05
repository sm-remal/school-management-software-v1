import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { create, list, status, update } from "./subject.controller";
import {
  createSubjectSchema,
  listSubjectsSchema,
  subjectParamsSchema,
  updateSubjectSchema,
} from "./subject.validation";

const router = Router();

const branch = (request: Request): string | undefined =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

router.get(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", branch),
  validateRequest(listSubjectsSchema),
  list,
);

router.post(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.create"),
  requireBranchAccess("academic-setup.create", branch),
  validateRequest(createSubjectSchema),
  create,
);

router.patch(
  "/branches/:branchId/:subjectId",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(updateSubjectSchema),
  update,
);

router.post(
  "/branches/:branchId/:subjectId/activate",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(subjectParamsSchema),
  status("ACTIVE"),
);

router.post(
  "/branches/:branchId/:subjectId/deactivate",
  authenticate,
  authorize("academic-setup.deactivate"),
  requireBranchAccess("academic-setup.deactivate", branch),
  validateRequest(subjectParamsSchema),
  status("INACTIVE"),
);

export default router;
