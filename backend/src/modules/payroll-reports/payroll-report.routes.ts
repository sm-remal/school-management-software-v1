import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess, requireGlobalBranchScope } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  getAdvancePayrollReport,
  getAllBranchesPayrollReport,
  getComponentPayrollReport,
  getEmployeePayrollReport,
  getMonthlyPayrollReport,
  getPaymentPayrollReport,
  getYearlyPayrollReport,
} from "./payroll-report.controller";
import {
  advancesSchema,
  allSchema,
  componentSchema,
  employeeSchema,
  monthlySchema,
  paymentsSchema,
  yearlySchema,
} from "./payroll-report.validation";

// Payroll, step 7 (Phase 10.7). See docs/PAYROLL.md. Every report needs
// payroll.read: for the branch, or with access to all branches for the
// all-branch summary.

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const branchGuard: RequestHandler[] = [
  authenticate,
  authorize("payroll.read"),
  requireBranchAccess("payroll.read", branch),
];
const allGuard: RequestHandler[] = [
  authenticate,
  authorize("payroll.read"),
  requireGlobalBranchScope("payroll.read"),
];

const base = "/branches/:branchId";

router.get(
  `${base}/monthly`,
  ...branchGuard,
  validateRequest(monthlySchema),
  getMonthlyPayrollReport,
);
router.get(`${base}/yearly`, ...branchGuard, validateRequest(yearlySchema), getYearlyPayrollReport);
router.get(
  `${base}/component`,
  ...branchGuard,
  validateRequest(componentSchema),
  getComponentPayrollReport,
);
router.get(
  `${base}/employees/:employeeId`,
  ...branchGuard,
  validateRequest(employeeSchema),
  getEmployeePayrollReport,
);
router.get(
  `${base}/payments`,
  ...branchGuard,
  validateRequest(paymentsSchema),
  getPaymentPayrollReport,
);
router.get(
  `${base}/advances`,
  ...branchGuard,
  validateRequest(advancesSchema),
  getAdvancePayrollReport,
);
router.get("/all/monthly", ...allGuard, validateRequest(allSchema), getAllBranchesPayrollReport);

export default router;
