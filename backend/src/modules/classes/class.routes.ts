import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { create, list, status, update } from "./class.controller";
import {
  classParamsSchema,
  createClassSchema,
  listClassesSchema,
  updateClassSchema,
} from "./class.validation";
const router = Router();
const branch = (req: Request) =>
  typeof req.params.branchId === "string" ? req.params.branchId : undefined;
router.get(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", branch),
  validateRequest(listClassesSchema),
  list,
);
router.post(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.create"),
  requireBranchAccess("academic-setup.create", branch),
  validateRequest(createClassSchema),
  create,
);
router.patch(
  "/branches/:branchId/:classId",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(updateClassSchema),
  update,
);
router.post(
  "/branches/:branchId/:classId/activate",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(classParamsSchema),
  status("ACTIVE"),
);
router.post(
  "/branches/:branchId/:classId/deactivate",
  authenticate,
  authorize("academic-setup.deactivate"),
  requireBranchAccess("academic-setup.deactivate", branch),
  validateRequest(classParamsSchema),
  status("INACTIVE"),
);
export default router;
