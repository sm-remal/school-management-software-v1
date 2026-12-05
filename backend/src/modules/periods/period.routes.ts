import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { create, list, remove, update } from "./period.controller";
import {
  createPeriodSchema,
  listPeriodsSchema,
  periodParamsSchema,
  updatePeriodSchema,
} from "./period.validation";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

router.get(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", branch),
  validateRequest(listPeriodsSchema),
  list,
);
router.post(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.create"),
  requireBranchAccess("academic-setup.create", branch),
  validateRequest(createPeriodSchema),
  create,
);
router.patch(
  "/branches/:branchId/:periodId",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(updatePeriodSchema),
  update,
);
router.delete(
  "/branches/:branchId/:periodId",
  authenticate,
  authorize("academic-setup.deactivate"),
  requireBranchAccess("academic-setup.deactivate", branch),
  validateRequest(periodParamsSchema),
  remove,
);

export default router;
