import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  getBalanceSheet,
  getBankBook,
  getCashBook,
  getIncomeExpenditure,
  getLedgerReport,
  getReceiptsPayments,
  getTrialBalance,
} from "./accounting-report.controller";
import { asOnSchema, bookSchema, ledgerSchema, rangeSchema } from "./accounting-report.validation";

// General accounting, step 9c: reports for one branch. See
// docs/ACCOUNTING.md#reports. Every report needs accounting.read for the
// branch.

const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard: RequestHandler[] = [
  authenticate,
  authorize("accounting.read"),
  requireBranchAccess("accounting.read", branch),
];

const base = "/branches/:branchId";
const router = Router();

router.get(`${base}/ledger`, ...guard, validateRequest(ledgerSchema), getLedgerReport);
router.get(`${base}/cash-book`, ...guard, validateRequest(bookSchema), getCashBook);
router.get(`${base}/bank-book`, ...guard, validateRequest(bookSchema), getBankBook);
router.get(`${base}/trial-balance`, ...guard, validateRequest(asOnSchema), getTrialBalance);
router.get(
  `${base}/income-expenditure`,
  ...guard,
  validateRequest(rangeSchema),
  getIncomeExpenditure,
);
router.get(
  `${base}/receipts-payments`,
  ...guard,
  validateRequest(rangeSchema),
  getReceiptsPayments,
);
router.get(`${base}/balance-sheet`, ...guard, validateRequest(asOnSchema), getBalanceSheet);

export default router;
