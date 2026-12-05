import { type Request, type RequestHandler, Router } from "express";
import { authenticate, getAuthenticatedUser } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { requestGrants } from "../../middlewares/request-grants";
import { validateRequest } from "../../middlewares/validate-request";
import { getRequestLogger } from "../../shared/logger";
import { AppError } from "../../utility/AppError";
import { responseMessages } from "../../utility/responseMessages";
import type { PermissionCode } from "../roles-permissions/permission-catalogue";
import { getAdmitCards, issueAdmitCards, waiveDues, withdrawWaiver } from "./exam-due.controller";
import {
  admitCardsSchema,
  issueAdmitCardsSchema,
  waiveSchema,
  withdrawSchema,
} from "./exam-due.validation";

// Fees and exams (Phase 8 step 7). See docs/FEES.md. Seeing admit cards needs
// exams.read; printing them (which numbers the cards) needs exams.update.
// Waiving dues, or withdrawing a waiver, needs results.approve (the head of
// institution) or fees.approve (the branch admin), for that branch (user
// decision 2026-11-29).

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: PermissionCode): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const WAIVER_PERMISSIONS: readonly PermissionCode[] = ["results.approve", "fees.approve"];

// Passes when the user holds one of the waiver permissions for the branch.
// It reads the request's grants once (request-grants.ts), so a branch admin is
// not logged as denied just because they lack results.approve.
const waiverAccess: RequestHandler = async (request, response, next) => {
  try {
    const user = getAuthenticatedUser(response);
    const grants = await requestGrants(response, user.id);
    const branchId = branch(request);
    const held = WAIVER_PERMISSIONS.filter((permission) => grants.codes.has(permission));
    const allowed = held.find((permission) => {
      const scope = grants.scopeFor(permission);
      return branchId !== undefined && (scope.kind === "all" || scope.branchIds.includes(branchId));
    });
    if (allowed) {
      response.locals.branchScope = grants.scopeFor(allowed);
      next();
      return;
    }
    getRequestLogger(response).warn(
      {
        event: held.length > 0 ? "authorization.branch.denied" : "authorization.permission.denied",
        actorId: user.id,
        requiredPermissions: WAIVER_PERMISSIONS,
        targetBranchId: branchId,
      },
      "Waiver access denied",
    );
    next(
      held.length > 0
        ? new AppError(403, "You do not have access to the requested branch", {
            code: "BRANCH_ACCESS_DENIED",
          })
        : new AppError(403, responseMessages.permissionDenied, { code: "PERMISSION_DENIED" }),
    );
  } catch (error) {
    next(error);
  }
};

const waiverGuard: RequestHandler[] = [authenticate, waiverAccess];

const exam = "/branches/:branchId/exams/:examId";

router.get(
  `${exam}/admit-cards`,
  ...guard("exams.read"),
  validateRequest(admitCardsSchema),
  getAdmitCards,
);
router.post(
  `${exam}/admit-cards`,
  ...guard("exams.update"),
  validateRequest(issueAdmitCardsSchema),
  issueAdmitCards,
);
router.post("/branches/:branchId/waivers", ...waiverGuard, validateRequest(waiveSchema), waiveDues);
router.post(
  "/branches/:branchId/waivers/:waiverId/withdraw",
  ...waiverGuard,
  validateRequest(withdrawSchema),
  withdrawWaiver,
);

export { waiverAccess };
export default router;
