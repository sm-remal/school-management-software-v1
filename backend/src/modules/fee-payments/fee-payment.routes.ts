import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  addBillFine,
  collectPayment,
  getReceipt,
  getStudentDues,
  listPayments,
  refundPayment,
  reversePayment,
  waiveBillFine,
} from "./fee-payment.controller";
import {
  addFineSchema,
  collectSchema,
  duesSchema,
  listSchema,
  receiptSchema,
  refundSchema,
  reverseSchema,
  waiveFineSchema,
} from "./fee-payment.validation";

// Payments, receipts and fines (Phase 8 steps 4–5). See docs/FEES.md. Taking
// money needs fees.create; adding or waiving a fine, and reversing or
// refunding a payment, need fees.approve (the branch admin).

type PaymentPermission = "fees.read" | "fees.create" | "fees.approve";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: PaymentPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const base = "/branches/:branchId";

router.get(
  `${base}/students/:studentId/dues`,
  ...guard("fees.read"),
  validateRequest(duesSchema),
  getStudentDues,
);
router.get(base, ...guard("fees.read"), validateRequest(listSchema), listPayments);
router.post(base, ...guard("fees.create"), validateRequest(collectSchema), collectPayment);
router.post(
  `${base}/bills/:invoiceId/fines`,
  ...guard("fees.approve"),
  validateRequest(addFineSchema),
  addBillFine,
);
router.post(
  `${base}/fines/:fineId/waive`,
  ...guard("fees.approve"),
  validateRequest(waiveFineSchema),
  waiveBillFine,
);
router.post(
  `${base}/:paymentId/reverse`,
  ...guard("fees.approve"),
  validateRequest(reverseSchema),
  reversePayment,
);
router.post(
  `${base}/:paymentId/refund`,
  ...guard("fees.approve"),
  validateRequest(refundSchema),
  refundPayment,
);
router.get(`${base}/:paymentId`, ...guard("fees.read"), validateRequest(receiptSchema), getReceipt);

export default router;
