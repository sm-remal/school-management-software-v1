import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess, requireGlobalBranchScope } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  getAging,
  getAllCollection,
  getAllMonthly,
  getCollection,
  getDues,
  getLedger,
  getMonthly,
} from "./fee-report.controller";
import {
  agingSchema,
  allCollectionSchema,
  allMonthlySchema,
  collectionSchema,
  duesSchema,
  ledgerSchema,
  monthlySchema,
} from "./fee-report.validation";

// Fee reports (Phase 8 step 6). See docs/FEES.md. Every report needs
// fees.read. A branch report needs access to that branch; the all-branch
// collection report and monthly summary need access to all branches.

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const branchGuard: RequestHandler[] = [
  authenticate,
  authorize("fees.read"),
  requireBranchAccess("fees.read", branch),
];
const allGuard: RequestHandler[] = [
  authenticate,
  authorize("fees.read"),
  requireGlobalBranchScope("fees.read"),
];

const base = "/branches/:branchId";

router.get(`${base}/dues`, ...branchGuard, validateRequest(duesSchema), getDues);
router.get(`${base}/dues-aging`, ...branchGuard, validateRequest(agingSchema), getAging);
router.get(`${base}/collection`, ...branchGuard, validateRequest(collectionSchema), getCollection);
router.get(
  `${base}/students/:studentId/ledger`,
  ...branchGuard,
  validateRequest(ledgerSchema),
  getLedger,
);
router.get(`${base}/monthly`, ...branchGuard, validateRequest(monthlySchema), getMonthly);
router.get("/all/collection", ...allGuard, validateRequest(allCollectionSchema), getAllCollection);
router.get("/all/monthly", ...allGuard, validateRequest(allMonthlySchema), getAllMonthly);

export default router;
