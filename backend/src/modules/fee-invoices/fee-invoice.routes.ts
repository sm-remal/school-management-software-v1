import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  cancelBill,
  createMonthlyBills,
  createOneTimeBills,
  getBill,
  getBillSetup,
  listBills,
  previewMonthlyBills,
  previewOneTimeBills,
} from "./fee-invoice.controller";
import {
  cancelSchema,
  detailSchema,
  listSchema,
  monthlySchema,
  oneTimeSchema,
  setupSchema,
} from "./fee-invoice.validation";

// Student bills (Phase 8 step 3). See docs/FEES.md. Making bills needs
// fees.create; cancelling one needs fees.approve (the branch admin).

type BillPermission = "fees.read" | "fees.create" | "fees.approve";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: BillPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const base = "/branches/:branchId";

router.get(`${base}/setup`, ...guard("fees.read"), validateRequest(setupSchema), getBillSetup);
router.get(base, ...guard("fees.read"), validateRequest(listSchema), listBills);
router.post(
  `${base}/monthly/preview`,
  ...guard("fees.create"),
  validateRequest(monthlySchema),
  previewMonthlyBills,
);
router.post(
  `${base}/monthly`,
  ...guard("fees.create"),
  validateRequest(monthlySchema),
  createMonthlyBills,
);
router.post(
  `${base}/one-time/preview`,
  ...guard("fees.create"),
  validateRequest(oneTimeSchema),
  previewOneTimeBills,
);
router.post(
  `${base}/one-time`,
  ...guard("fees.create"),
  validateRequest(oneTimeSchema),
  createOneTimeBills,
);
router.get(`${base}/:invoiceId`, ...guard("fees.read"), validateRequest(detailSchema), getBill);
router.post(
  `${base}/:invoiceId/cancel`,
  ...guard("fees.approve"),
  validateRequest(cancelSchema),
  cancelBill,
);

export default router;
