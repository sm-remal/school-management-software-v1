import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  approvePromotion,
  calculateAnnualResults,
  getAnnualResults,
  publishAnnualResults,
  unpublishAnnualResults,
  withdrawPromotion,
} from "./annual-result.controller";
import { annualSchema, promotionSchema, unpublishSchema } from "./annual-result.validation";

// Annual results (Phase 7 step 7 part 3). See docs/ANNUAL_RESULTS.md. Uses the
// same permissions as single-exam results. Promotion approval (part 4, see
// docs/PROMOTION.md) needs results.approve, meant for the head of institution.

type ResultPermission =
  | "results.read"
  | "results.create"
  | "results.publish"
  | "results.revoke"
  | "results.approve";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: ResultPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const sheet = "/branches/:branchId/years/:academicYearId/classes/:classId";

router.get(sheet, ...guard("results.read"), validateRequest(annualSchema), getAnnualResults);
router.post(
  `${sheet}/calculate`,
  ...guard("results.create"),
  validateRequest(annualSchema),
  calculateAnnualResults,
);
router.post(
  `${sheet}/publish`,
  ...guard("results.publish"),
  validateRequest(annualSchema),
  publishAnnualResults,
);
router.post(
  `${sheet}/unpublish`,
  ...guard("results.revoke"),
  validateRequest(unpublishSchema),
  unpublishAnnualResults,
);

router.post(
  `${sheet}/students/:studentId/promotion/approve`,
  ...guard("results.approve"),
  validateRequest(promotionSchema),
  approvePromotion,
);
router.post(
  `${sheet}/students/:studentId/promotion/withdraw`,
  ...guard("results.approve"),
  validateRequest(promotionSchema),
  withdrawPromotion,
);

export default router;
