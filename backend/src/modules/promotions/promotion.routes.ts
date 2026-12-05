import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  getPromotionPlan,
  previewPromotion,
  runPromotion,
  undoPromotion,
} from "./promotion.controller";
import { planSchema, previewSchema, runSchema, undoSchema } from "./promotion.validation";

// Year-end promotion. See docs/PROMOTION.md. Everything needs students.update
// for the branch (the permission enrollment changes use).

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard: RequestHandler[] = [
  authenticate,
  authorize("students.update"),
  requireBranchAccess("students.update", branch),
];

const base = "/branches/:branchId";

router.get(`${base}/plan`, ...guard, validateRequest(planSchema), getPromotionPlan);
router.post(`${base}/preview`, ...guard, validateRequest(previewSchema), previewPromotion);
router.post(`${base}/run`, ...guard, validateRequest(runSchema), runPromotion);
router.post(`${base}/undo`, ...guard, validateRequest(undoSchema), undoPromotion);

export default router;
