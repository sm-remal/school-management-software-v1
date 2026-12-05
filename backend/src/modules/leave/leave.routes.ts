import { type Request, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  cancelRequest,
  createRequest,
  createType,
  getBalances,
  listRequests,
  listTypes,
  previewDays,
  reviewRequest,
  updateType,
} from "./leave.controller";
import {
  balancesSchema,
  createRequestSchema,
  createTypeSchema,
  decisionSchema,
  listSchema,
  previewSchema,
  updateTypeSchema,
} from "./leave.validation";

const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

const router = Router();

// Leave types: organization-wide (changes need organization scope; checked in the service).
router.get("/types", authenticate, authorize("leave.read"), listTypes);
router.post(
  "/types",
  authenticate,
  authorize("leave.update"),
  validateRequest(createTypeSchema),
  createType,
);
router.patch(
  "/types/:leaveTypeId",
  authenticate,
  authorize("leave.update"),
  validateRequest(updateTypeSchema),
  updateType,
);

// Applications (branch-scoped).
router.get(
  "/branches/:branchId/requests",
  authenticate,
  authorize("leave.read"),
  requireBranchAccess("leave.read", branch),
  validateRequest(listSchema),
  listRequests,
);
router.get(
  "/branches/:branchId/preview",
  authenticate,
  authorize("leave.read"),
  requireBranchAccess("leave.read", branch),
  validateRequest(previewSchema),
  previewDays,
);
router.get(
  "/branches/:branchId/balances",
  authenticate,
  authorize("leave.read"),
  requireBranchAccess("leave.read", branch),
  validateRequest(balancesSchema),
  getBalances,
);
router.post(
  "/branches/:branchId/requests",
  authenticate,
  authorize("leave.create"),
  requireBranchAccess("leave.create", branch),
  validateRequest(createRequestSchema),
  createRequest,
);
for (const [path, decision] of [
  ["approve", "APPROVED"],
  ["reject", "REJECTED"],
] as const) {
  router.post(
    `/branches/:branchId/requests/:requestId/${path}`,
    authenticate,
    authorize("leave.approve"),
    requireBranchAccess("leave.approve", branch),
    validateRequest(decisionSchema),
    reviewRequest(decision),
  );
}
// Pending: leave.create is enough. Approved: also needs leave.approve (service).
router.post(
  "/branches/:branchId/requests/:requestId/cancel",
  authenticate,
  authorize("leave.create"),
  requireBranchAccess("leave.create", branch),
  validateRequest(decisionSchema),
  cancelRequest,
);

export default router;
