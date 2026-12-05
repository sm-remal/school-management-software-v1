import { type Request, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { alerts, getSheet, monthlyReport, saveSheet, studentReport } from "./attendance.controller";
import {
  alertsSchema,
  monthlyReportSchema,
  saveSheetSchema,
  sheetQuerySchema,
  studentReportSchema,
} from "./attendance.validation";

const router = Router();

const branch = (request: Request): string | undefined =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

router.get(
  "/branches/:branchId/sheet",
  authenticate,
  authorize("attendance.read"),
  requireBranchAccess("attendance.read", branch),
  validateRequest(sheetQuerySchema),
  getSheet,
);

// Recording needs attendance.create; corrections of saved records also need
// attendance.update (checked in the service).
router.put(
  "/branches/:branchId/sheet",
  authenticate,
  authorize("attendance.create"),
  requireBranchAccess("attendance.create", branch),
  validateRequest(saveSheetSchema),
  saveSheet,
);

// Reports (read-only); see docs/ATTENDANCE.md, "Reports".
router.get(
  "/branches/:branchId/reports/monthly",
  authenticate,
  authorize("attendance.read"),
  requireBranchAccess("attendance.read", branch),
  validateRequest(monthlyReportSchema),
  monthlyReport,
);

router.get(
  "/branches/:branchId/reports/alerts",
  authenticate,
  authorize("attendance.read"),
  requireBranchAccess("attendance.read", branch),
  validateRequest(alertsSchema),
  alerts,
);

router.get(
  "/branches/:branchId/reports/students/:studentId",
  authenticate,
  authorize("attendance.read"),
  requireBranchAccess("attendance.read", branch),
  validateRequest(studentReportSchema),
  studentReport,
);

export default router;
