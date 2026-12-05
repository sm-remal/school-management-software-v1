import { type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess, requireGlobalBranchScope } from "../../middlewares/branch-access";
import { getValidatedRequest, validateRequest } from "../../middlewares/validate-request";
import { summary } from "./dashboard.controller";
import { summarySchema } from "./dashboard.validation";

// One branch needs dashboard access to that branch; no branch means the
// organization-wide view, which needs organization-wide dashboard access.
const branchAccess = requireBranchAccess("dashboard.read", (request) =>
  typeof request.query.branchId === "string" ? request.query.branchId : undefined,
);
const globalAccess = requireGlobalBranchScope("dashboard.read");
const dashboardScope: RequestHandler = (request, response, next) => {
  const { query } = getValidatedRequest<typeof summarySchema>(response);
  return query.branchId
    ? branchAccess(request, response, next)
    : globalAccess(request, response, next);
};

const router = Router();

router.get(
  "/summary",
  authenticate,
  authorize("dashboard.read"),
  validateRequest(summarySchema),
  dashboardScope,
  summary,
);

export default router;
