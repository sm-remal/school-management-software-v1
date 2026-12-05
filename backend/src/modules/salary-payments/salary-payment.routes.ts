import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  listEmployeePayslips,
  listPayableRuns,
  paySalaries,
  reverseSalaryPayment,
} from "./salary-payment.controller";
import {
  branchSchema,
  payslipsSchema,
  paySchema,
  reverseSchema,
} from "./salary-payment.validation";

// Payroll, step 6 (Phase 10.6). See docs/PAYROLL.md. Per branch: payslips need
// payroll.read, and recording or reversing payments needs payroll.update.

type PaymentPermission = "payroll.read" | "payroll.update";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: PaymentPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const base = "/branches/:branchId";

router.get(base, ...guard("payroll.read"), validateRequest(branchSchema), listPayableRuns);

router.post(
  `${base}/months/:month/pay`,
  ...guard("payroll.update"),
  validateRequest(paySchema),
  paySalaries,
);
router.post(
  `${base}/payments/:paymentId/reverse`,
  ...guard("payroll.update"),
  validateRequest(reverseSchema),
  reverseSalaryPayment,
);
router.get(
  `${base}/employees/:employeeId/payslips`,
  ...guard("payroll.read"),
  validateRequest(payslipsSchema),
  listEmployeePayslips,
);

export default router;
