import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  cancelVoucher,
  createVoucher,
  getVoucher,
  listVouchers,
  postVoucher,
  reverseVoucher,
  updateVoucher,
} from "./voucher.controller";
import {
  createVoucherSchema,
  listVouchersSchema,
  reasonSchema,
  reverseSchema,
  updateVoucherSchema,
  voucherParamsSchema,
} from "./voucher.validation";

// General accounting, step 9b: vouchers. See docs/ACCOUNTING.md#vouchers.
// - accounting.read: list and view vouchers.
// - accounting.create: save, change and cancel drafts.
// - accounting.approve: post and reverse. A user may post their own draft.

type VoucherPermission = "accounting.read" | "accounting.create" | "accounting.approve";

const readBranchId = (request: Request) => {
  const { branchId } = request.params;
  return typeof branchId === "string" ? branchId : undefined;
};

const guard = (permission: VoucherPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, readBranchId),
];

const router = Router();

router.get(
  "/branches/:branchId",
  ...guard("accounting.read"),
  validateRequest(listVouchersSchema),
  listVouchers,
);
router.post(
  "/branches/:branchId",
  ...guard("accounting.create"),
  validateRequest(createVoucherSchema),
  createVoucher,
);
router.get(
  "/branches/:branchId/:voucherId",
  ...guard("accounting.read"),
  validateRequest(voucherParamsSchema),
  getVoucher,
);
router.patch(
  "/branches/:branchId/:voucherId",
  ...guard("accounting.create"),
  validateRequest(updateVoucherSchema),
  updateVoucher,
);
router.post(
  "/branches/:branchId/:voucherId/cancel",
  ...guard("accounting.create"),
  validateRequest(reasonSchema),
  cancelVoucher,
);
router.post(
  "/branches/:branchId/:voucherId/post",
  ...guard("accounting.approve"),
  validateRequest(voucherParamsSchema),
  postVoucher,
);
router.post(
  "/branches/:branchId/:voucherId/reverse",
  ...guard("accounting.approve"),
  validateRequest(reverseSchema),
  reverseVoucher,
);

export default router;
