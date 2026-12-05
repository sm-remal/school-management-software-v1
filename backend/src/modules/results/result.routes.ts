import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  calculateExamResults,
  getExamResults,
  getExamTabulation,
  publishExamResults,
  unpublishExamResults,
} from "./result.controller";
import { examResultSchema, unpublishSchema } from "./result.validation";

// Single-exam results (Phase 7.6). See docs/RESULTS.md.

type ResultPermission = "results.read" | "results.create" | "results.publish" | "results.revoke";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: ResultPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const exam = "/branches/:branchId/exams/:examId";

router.get(exam, ...guard("results.read"), validateRequest(examResultSchema), getExamResults);
// Tabulation sheet, merit list and summaries (step 6) are built from this.
router.get(
  `${exam}/tabulation`,
  ...guard("results.read"),
  validateRequest(examResultSchema),
  getExamTabulation,
);
router.post(
  `${exam}/calculate`,
  ...guard("results.create"),
  validateRequest(examResultSchema),
  calculateExamResults,
);
router.post(
  `${exam}/publish`,
  ...guard("results.publish"),
  validateRequest(examResultSchema),
  publishExamResults,
);
router.post(
  `${exam}/unpublish`,
  ...guard("results.revoke"),
  validateRequest(unpublishSchema),
  unpublishExamResults,
);

export default router;
