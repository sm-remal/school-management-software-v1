import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess, requireGlobalBranchScope } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  approvePayrollRun,
  calculatePayrollRun,
  deletePayrollRun,
  getPayrollRun,
  listPayrollRuns,
  listSubmittedPayrollRuns,
  returnPayrollRun,
  revokePayrollRun,
  submitPayrollRun,
  withdrawPayrollRun,
} from "./payroll-run.controller";
import { listSchema, monthSchema, reasonSchema, submitSchema } from "./payroll-run.validation";

// Payroll, steps 4–5 (Phase 10.4–10.5). See docs/PAYROLL.md.
// - Per branch: reading needs payroll.read; calculating, deleting, submitting
//   and withdrawing need payroll.update, both for that branch.
// - Head Office (decision 22): approving, returning and revoking need
//   payroll.approve with access to all branches.

type BranchPermission = "payroll.read" | "payroll.update";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: BranchPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];
const headOffice: RequestHandler[] = [
  authenticate,
  authorize("payroll.approve"),
  requireGlobalBranchScope("payroll.approve"),
];

const base = "/branches/:branchId";
const month = `${base}/months/:month`;

router.get("/submitted", ...headOffice, listSubmittedPayrollRuns);

router.get(base, ...guard("payroll.read"), validateRequest(listSchema), listPayrollRuns);
router.get(month, ...guard("payroll.read"), validateRequest(monthSchema), getPayrollRun);
router.post(
  `${month}/calculate`,
  ...guard("payroll.update"),
  validateRequest(monthSchema),
  calculatePayrollRun,
);
router.delete(month, ...guard("payroll.update"), validateRequest(monthSchema), deletePayrollRun);
router.post(
  `${month}/submit`,
  ...guard("payroll.update"),
  validateRequest(submitSchema),
  submitPayrollRun,
);
router.post(
  `${month}/withdraw`,
  ...guard("payroll.update"),
  validateRequest(reasonSchema),
  withdrawPayrollRun,
);
router.post(`${month}/approve`, ...headOffice, validateRequest(monthSchema), approvePayrollRun);
router.post(`${month}/return`, ...headOffice, validateRequest(reasonSchema), returnPayrollRun);
router.post(`${month}/revoke`, ...headOffice, validateRequest(reasonSchema), revokePayrollRun);

export default router;
