import { type Request, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { getMonthly, getSheet, saveSheet } from "./staff-attendance.controller";
import {
  monthlyQuerySchema,
  saveSheetSchema,
  sheetQuerySchema,
} from "./staff-attendance.validation";

const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

const router = Router();
router.get(
  "/branches/:branchId/sheet",
  authenticate,
  authorize("staff-attendance.read"),
  requireBranchAccess("staff-attendance.read", branch),
  validateRequest(sheetQuerySchema),
  getSheet,
);
router.get(
  "/branches/:branchId/monthly",
  authenticate,
  authorize("staff-attendance.read"),
  requireBranchAccess("staff-attendance.read", branch),
  validateRequest(monthlyQuerySchema),
  getMonthly,
);
// Recording needs staff-attendance.create; corrections of saved records also
// need staff-attendance.update (checked in the service).
router.put(
  "/branches/:branchId/sheet",
  authenticate,
  authorize("staff-attendance.create"),
  requireBranchAccess("staff-attendance.create", branch),
  validateRequest(saveSheetSchema),
  saveSheet,
);

export default router;
