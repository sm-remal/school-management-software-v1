import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  getMarkSheet,
  getMarksOverview,
  lockMarkSheet,
  returnMarkSheet,
  saveMarkSheet,
  submitMarkSheet,
  unlockMarkSheet,
} from "./marks.controller";
import { overviewSchema, reasonSchema, saveSheetSchema, sheetSchema } from "./marks.validation";

// Marks entry (Phase 7.4). See docs/MARKS.md. The routes check the permission;
// the service also checks that the user is the subject teacher (enter, submit)
// or the class teacher (lock, return), unless they hold marks.update.

type MarksPermission = "marks.read" | "marks.create" | "marks.approve" | "marks.revoke";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: MarksPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const sheet = "/branches/:branchId/exams/:examId/sheets/:sectionId/:subjectId";

router.get(
  "/branches/:branchId/exams/:examId/sheets",
  ...guard("marks.read"),
  validateRequest(overviewSchema),
  getMarksOverview,
);
router.get(sheet, ...guard("marks.read"), validateRequest(sheetSchema), getMarkSheet);
router.put(sheet, ...guard("marks.create"), validateRequest(saveSheetSchema), saveMarkSheet);
router.post(
  `${sheet}/submit`,
  ...guard("marks.create"),
  validateRequest(sheetSchema),
  submitMarkSheet,
);
router.post(
  `${sheet}/lock`,
  ...guard("marks.approve"),
  validateRequest(sheetSchema),
  lockMarkSheet,
);
router.post(
  `${sheet}/return`,
  ...guard("marks.approve"),
  validateRequest(reasonSchema),
  returnMarkSheet,
);
router.post(
  `${sheet}/unlock`,
  ...guard("marks.revoke"),
  validateRequest(reasonSchema),
  unlockMarkSheet,
);

export default router;
