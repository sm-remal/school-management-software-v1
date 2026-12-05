import { type Request, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { getReportCards } from "./report-card.controller";
import { reportCardSchema } from "./report-card.validation";

// Report cards (Phase 7 step 7 part 5). See docs/REPORT_CARDS.md. They read a
// published annual result, so results.read is enough.

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

router.get(
  "/branches/:branchId/years/:academicYearId/classes/:classId",
  authenticate,
  authorize("results.read"),
  requireBranchAccess("results.read", branch),
  validateRequest(reportCardSchema),
  getReportCards,
);

export default router;
