import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  cancelSalaryAdvance,
  getSalaryAdvance,
  giveSalaryAdvance,
  listSalaryAdvances,
  postponeSalaryAdvance,
  previewSalaryAdvance,
  repaySalaryAdvance,
} from "./salary-advance.controller";
import {
  cancelSchema,
  detailSchema,
  giveSchema,
  listSchema,
  postponeSchema,
  repaySchema,
} from "./salary-advance.validation";

// Payroll, step 3 (Phase 10.3). See docs/PAYROLL.md. Per branch: reading needs
// payroll.read and changing needs payroll.update, both for that branch.

type AdvancePermission = "payroll.read" | "payroll.update";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: AdvancePermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const base = "/branches/:branchId";

router.get(base, ...guard("payroll.read"), validateRequest(listSchema), listSalaryAdvances);
router.post(
  `${base}/preview`,
  ...guard("payroll.read"),
  validateRequest(giveSchema),
  previewSalaryAdvance,
);
router.post(base, ...guard("payroll.update"), validateRequest(giveSchema), giveSalaryAdvance);
router.get(
  `${base}/:advanceId`,
  ...guard("payroll.read"),
  validateRequest(detailSchema),
  getSalaryAdvance,
);
router.post(
  `${base}/:advanceId/postpone`,
  ...guard("payroll.update"),
  validateRequest(postponeSchema),
  postponeSalaryAdvance,
);
router.post(
  `${base}/:advanceId/repay`,
  ...guard("payroll.update"),
  validateRequest(repaySchema),
  repaySalaryAdvance,
);
router.post(
  `${base}/:advanceId/cancel`,
  ...guard("payroll.update"),
  validateRequest(cancelSchema),
  cancelSalaryAdvance,
);

export default router;
