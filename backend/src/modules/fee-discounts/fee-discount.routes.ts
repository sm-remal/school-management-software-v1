import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  approveFeeDiscount,
  cancelFeeDiscount,
  createFeeDiscount,
  endFeeDiscount,
  listFeeDiscounts,
  previewStudentFees,
  rejectFeeDiscount,
  searchDiscountStudents,
} from "./fee-discount.controller";
import {
  approveSchema,
  createSchema,
  endSchema,
  listSchema,
  noteSchema,
  previewSchema,
  studentSearchSchema,
} from "./fee-discount.validation";

// Student fee discounts and scholarships (Phase 8 step 2). See docs/FEES.md.
// Requesting needs fees.create; approving, rejecting and ending need
// fees.approve (the branch admin).

type DiscountPermission = "fees.read" | "fees.create" | "fees.approve";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: DiscountPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const base = "/branches/:branchId";
const one = `${base}/:discountId`;

router.get(base, ...guard("fees.read"), validateRequest(listSchema), listFeeDiscounts);
router.get(
  `${base}/students`,
  ...guard("fees.read"),
  validateRequest(studentSearchSchema),
  searchDiscountStudents,
);
router.get(
  `${base}/students/:studentId/preview`,
  ...guard("fees.read"),
  validateRequest(previewSchema),
  previewStudentFees,
);
router.post(base, ...guard("fees.create"), validateRequest(createSchema), createFeeDiscount);
router.post(
  `${one}/approve`,
  ...guard("fees.approve"),
  validateRequest(approveSchema),
  approveFeeDiscount,
);
router.post(
  `${one}/reject`,
  ...guard("fees.approve"),
  validateRequest(noteSchema),
  rejectFeeDiscount,
);
router.post(
  `${one}/cancel`,
  ...guard("fees.create"),
  validateRequest(noteSchema),
  cancelFeeDiscount,
);
router.post(`${one}/end`, ...guard("fees.approve"), validateRequest(endSchema), endFeeDiscount);

export default router;
