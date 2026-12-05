import { type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireGlobalBranchScope } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  createFeeHead,
  deleteFeeHead,
  deleteFeeRate,
  getFeeList,
  getFeeRateHistory,
  listFeeHeads,
  setFeeRates,
  updateFeeHead,
} from "./fee.controller";
import {
  createHeadSchema,
  feeListSchema,
  headParamsSchema,
  rateHistorySchema,
  rateParamsSchema,
  setRatesSchema,
  updateHeadSchema,
} from "./fee.validation";

// Student fees, step 1 (Phase 8.1). See docs/FEES.md. Fee heads and the fee
// list are organization-wide: anyone with fees.read can read them, and
// changing them needs organization-wide branch access.

type FeePermission = "fees.read" | "fees.create" | "fees.update" | "fees.deactivate";

const router = Router();
const read: RequestHandler[] = [authenticate, authorize("fees.read")];
const globalGuard = (permission: FeePermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireGlobalBranchScope(permission),
];

router.get("/heads", ...read, listFeeHeads);
router.post(
  "/heads",
  ...globalGuard("fees.create"),
  validateRequest(createHeadSchema),
  createFeeHead,
);
router.patch(
  "/heads/:headId",
  ...globalGuard("fees.update"),
  validateRequest(updateHeadSchema),
  updateFeeHead,
);
router.delete(
  "/heads/:headId",
  ...globalGuard("fees.deactivate"),
  validateRequest(headParamsSchema),
  deleteFeeHead,
);

router.get("/list", ...read, validateRequest(feeListSchema), getFeeList);
router.get("/rates", ...read, validateRequest(rateHistorySchema), getFeeRateHistory);
router.put("/rates", ...globalGuard("fees.update"), validateRequest(setRatesSchema), setFeeRates);
router.delete(
  "/rates/:rateId",
  ...globalGuard("fees.deactivate"),
  validateRequest(rateParamsSchema),
  deleteFeeRate,
);

export default router;
