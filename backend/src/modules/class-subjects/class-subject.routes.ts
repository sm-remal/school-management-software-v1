import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { create, list, update } from "./class-subject.controller";
import {
  createClassSubjectSchema,
  listClassSubjectsSchema,
  updateClassSubjectSchema,
} from "./class-subject.validation";

const router = Router();

const branch = (request: Request): string | undefined =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

router.get(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", branch),
  validateRequest(listClassSubjectsSchema),
  list,
);

router.post(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.create"),
  requireBranchAccess("academic-setup.create", branch),
  validateRequest(createClassSubjectSchema),
  create,
);

router.patch(
  "/branches/:branchId/:classSubjectId",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(updateClassSubjectSchema),
  update,
);

export default router;
