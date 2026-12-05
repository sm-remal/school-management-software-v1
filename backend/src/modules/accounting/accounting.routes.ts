import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  carryForward,
  createAccount,
  createFiscalYear,
  deleteAccount,
  deleteFiscalYear,
  getOpeningBalances,
  listAccounts,
  listFiscalYears,
  loadStandardChart,
  previewCarryForward,
  saveOpeningBalances,
  setAccountStatus,
  updateAccount,
  updateFiscalYear,
} from "./accounting.controller";
import {
  accountParamsSchema,
  accountStatusSchema,
  branchSchema,
  carryForwardRunSchema,
  carryForwardSchema,
  createAccountSchema,
  createFiscalYearSchema,
  fiscalYearParamsSchema,
  saveOpeningsSchema,
  updateAccountSchema,
  updateFiscalYearSchema,
} from "./accounting.validation";

// General accounting, step 9a (Phase 9.1–9.2). See docs/ACCOUNTING.md. Every
// branch keeps its own books, so every route names a branch.
// - accounting.read: the chart, fiscal years and opening balances.
// - accounting.create: add accounts and fiscal years, load the standard chart.
// - accounting.update: change accounts and fiscal years (close, reopen),
//   save opening balances, and carry a closed year's balances forward
//   (accounting.read previews it).
// - accounting.deactivate: make accounts inactive or active again, and delete
//   unused accounts and fiscal years.

type AccountingPermission =
  | "accounting.read"
  | "accounting.create"
  | "accounting.update"
  | "accounting.deactivate";

const readBranchId = (request: Request) => {
  const { branchId } = request.params;
  return typeof branchId === "string" ? branchId : undefined;
};

const guard = (permission: AccountingPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, readBranchId),
];

const router = Router();

router.get(
  "/branches/:branchId/accounts",
  ...guard("accounting.read"),
  validateRequest(branchSchema),
  listAccounts,
);
router.post(
  "/branches/:branchId/accounts",
  ...guard("accounting.create"),
  validateRequest(createAccountSchema),
  createAccount,
);
router.post(
  "/branches/:branchId/accounts/standard",
  ...guard("accounting.create"),
  validateRequest(branchSchema),
  loadStandardChart,
);
router.patch(
  "/branches/:branchId/accounts/:accountId",
  ...guard("accounting.update"),
  validateRequest(updateAccountSchema),
  updateAccount,
);
router.post(
  "/branches/:branchId/accounts/:accountId/status",
  ...guard("accounting.deactivate"),
  validateRequest(accountStatusSchema),
  setAccountStatus,
);
router.delete(
  "/branches/:branchId/accounts/:accountId",
  ...guard("accounting.deactivate"),
  validateRequest(accountParamsSchema),
  deleteAccount,
);

router.get(
  "/branches/:branchId/fiscal-years",
  ...guard("accounting.read"),
  validateRequest(branchSchema),
  listFiscalYears,
);
router.post(
  "/branches/:branchId/fiscal-years",
  ...guard("accounting.create"),
  validateRequest(createFiscalYearSchema),
  createFiscalYear,
);
router.patch(
  "/branches/:branchId/fiscal-years/:fiscalYearId",
  ...guard("accounting.update"),
  validateRequest(updateFiscalYearSchema),
  updateFiscalYear,
);
router.delete(
  "/branches/:branchId/fiscal-years/:fiscalYearId",
  ...guard("accounting.deactivate"),
  validateRequest(fiscalYearParamsSchema),
  deleteFiscalYear,
);
router.get(
  "/branches/:branchId/fiscal-years/:fiscalYearId/opening-balances",
  ...guard("accounting.read"),
  validateRequest(fiscalYearParamsSchema),
  getOpeningBalances,
);
router.put(
  "/branches/:branchId/fiscal-years/:fiscalYearId/opening-balances",
  ...guard("accounting.update"),
  validateRequest(saveOpeningsSchema),
  saveOpeningBalances,
);
router.get(
  "/branches/:branchId/fiscal-years/:fiscalYearId/carry-forward",
  ...guard("accounting.read"),
  validateRequest(carryForwardSchema),
  previewCarryForward,
);
router.post(
  "/branches/:branchId/fiscal-years/:fiscalYearId/carry-forward",
  ...guard("accounting.update"),
  validateRequest(carryForwardRunSchema),
  carryForward,
);

export default router;
