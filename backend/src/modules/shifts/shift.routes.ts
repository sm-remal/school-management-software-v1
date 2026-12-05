import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { create, list, status, update } from "./shift.controller";
import {
  createShiftSchema,
  listShiftsSchema,
  shiftParamsSchema,
  updateShiftSchema,
} from "./shift.validation";

const router = Router();
const branch = (request: Request): string | undefined =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

router.get(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", branch),
  validateRequest(listShiftsSchema),
  list,
);
router.post(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.create"),
  requireBranchAccess("academic-setup.create", branch),
  validateRequest(createShiftSchema),
  create,
);
router.patch(
  "/branches/:branchId/:shiftId",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(updateShiftSchema),
  update,
);
router.post(
  "/branches/:branchId/:shiftId/activate",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(shiftParamsSchema),
  status("ACTIVE"),
);
router.post(
  "/branches/:branchId/:shiftId/deactivate",
  authenticate,
  authorize("academic-setup.deactivate"),
  requireBranchAccess("academic-setup.deactivate", branch),
  validateRequest(shiftParamsSchema),
  status("INACTIVE"),
);

export default router;
