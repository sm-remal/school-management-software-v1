import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import {
  createBranchScopeMiddleware,
  requireBranchAccess,
  requireGlobalBranchScope,
} from "../../middlewares/branch-access";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validate-request";
import {
  activateBranch,
  createBranch,
  deactivateBranch,
  getBranch,
  listBranches,
  updateBranch,
} from "./branch.controller";
import {
  branchParamsSchema,
  createBranchSchema,
  listBranchesSchema,
  updateBranchSchema,
} from "./branch.validation";

const branchRouter = Router();

const readBranchId = (request: Request) => {
  const { branchId } = request.params;
  return typeof branchId === "string" ? branchId : undefined;
};

branchRouter.get(
  "/",
  authenticate,
  authorize("branches.read"),
  createBranchScopeMiddleware("branches.read"),
  validateRequest(listBranchesSchema),
  listBranches,
);
branchRouter.get(
  "/:branchId",
  authenticate,
  authorize("branches.read"),
  requireBranchAccess("branches.read", readBranchId),
  validateRequest(branchParamsSchema),
  getBranch,
);
branchRouter.post(
  "/",
  authenticate,
  authorize("branches.create"),
  requireGlobalBranchScope("branches.create"),
  validateRequest(createBranchSchema),
  createBranch,
);
branchRouter.patch(
  "/:branchId",
  authenticate,
  authorize("branches.update"),
  requireGlobalBranchScope("branches.update"),
  validateRequest(updateBranchSchema),
  updateBranch,
);
branchRouter.post(
  "/:branchId/activate",
  authenticate,
  authorize("branches.update"),
  requireGlobalBranchScope("branches.update"),
  validateRequest(branchParamsSchema),
  activateBranch,
);
branchRouter.post(
  "/:branchId/deactivate",
  authenticate,
  authorize("branches.deactivate"),
  requireGlobalBranchScope("branches.deactivate"),
  validateRequest(branchParamsSchema),
  deactivateBranch,
);

export default branchRouter;
