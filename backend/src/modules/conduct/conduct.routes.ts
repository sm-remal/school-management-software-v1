import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { getConductOverview, getConductSheet, saveConductSheet } from "./conduct.controller";
import { overviewSchema, saveSheetSchema, sheetSchema } from "./conduct.validation";

// Conduct grades (Phase 7 step 7 part 2). See docs/CONDUCT.md. Saving needs
// marks.approve here; the service also checks that the user is the section's
// class teacher, unless they hold marks.update.

type ConductPermission = "marks.read" | "marks.approve";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: ConductPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const semester = "/branches/:branchId/semesters/:semesterId/sections";

router.get(semester, ...guard("marks.read"), validateRequest(overviewSchema), getConductOverview);
router.get(
  `${semester}/:sectionId`,
  ...guard("marks.read"),
  validateRequest(sheetSchema),
  getConductSheet,
);
router.put(
  `${semester}/:sectionId`,
  ...guard("marks.approve"),
  validateRequest(saveSheetSchema),
  saveConductSheet,
);

export default router;
