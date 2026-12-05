import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { classTeacher, create, list, status, update } from "./section.controller";
import {
  createSectionSchema,
  listSectionsSchema,
  sectionParamsSchema,
  setClassTeacherSchema,
  updateSectionSchema,
} from "./section.validation";

const router = Router();

const branch = (request: Request): string | undefined =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

router.get(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", branch),
  validateRequest(listSectionsSchema),
  list,
);

router.post(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.create"),
  requireBranchAccess("academic-setup.create", branch),
  validateRequest(createSectionSchema),
  create,
);

router.patch(
  "/branches/:branchId/:sectionId",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(updateSectionSchema),
  update,
);

router.post(
  "/branches/:branchId/:sectionId/activate",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(sectionParamsSchema),
  status("ACTIVE"),
);

router.post(
  "/branches/:branchId/:sectionId/deactivate",
  authenticate,
  authorize("academic-setup.deactivate"),
  requireBranchAccess("academic-setup.deactivate", branch),
  validateRequest(sectionParamsSchema),
  status("INACTIVE"),
);

router.put(
  "/branches/:branchId/:sectionId/class-teacher",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(setClassTeacherSchema),
  classTeacher,
);

export default router;
