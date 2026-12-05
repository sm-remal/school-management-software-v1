import type { Request, RequestHandler, Response } from "express";
import type {
  BranchAccessRepository,
  BranchScope,
} from "../modules/roles-permissions/branch-access.repository";
import {
  isPermissionCode,
  type PermissionCode,
} from "../modules/roles-permissions/permission-catalogue";
import { getRequestLogger } from "../shared/logger";
import { AppError } from "../utility/AppError";
import { getAuthenticatedUser } from "./authenticate";
import { requestGrants } from "./request-grants";

type BranchScopeMiddlewareOptions = Readonly<{
  repository?: BranchAccessRepository;
}>;

type BranchIdResolver = (request: Request) => string | undefined;

const branchAccessDeniedError = (): AppError =>
  new AppError(403, "You do not have access to the requested branch", {
    code: "BRANCH_ACCESS_DENIED",
  });

const branchScopeRequiredError = (): AppError =>
  new AppError(400, "A target branch is required", {
    code: "BRANCH_SCOPE_REQUIRED",
  });

const globalBranchScopeRequiredError = (): AppError =>
  new AppError(403, "This action requires organization-wide branch access", {
    code: "GLOBAL_BRANCH_SCOPE_REQUIRED",
  });

const validatePermission = (permission: PermissionCode): void => {
  if (!isPermissionCode(permission)) {
    throw new TypeError(`Permission is not registered: ${permission}`);
  }
};

const hasBranchAccess = (scope: BranchScope, branchId: string): boolean =>
  scope.kind === "all" || scope.branchIds.includes(branchId);

const createBranchScopeMiddleware = (
  permission: PermissionCode,
  options: BranchScopeMiddlewareOptions = {},
): RequestHandler => {
  validatePermission(permission);
  // Without an injected repository, the request's grants (loaded once per
  // request, see request-grants.ts) give the scope without another query.
  const scopeOf = async (response: Response, userId: string): Promise<BranchScope> =>
    options.repository
      ? options.repository.findBranchScope(userId, permission)
      : (await requestGrants(response, userId)).scopeFor(permission);

  return async (_request, response, next) => {
    try {
      const authenticatedUser = getAuthenticatedUser(response);
      const branchScope = await scopeOf(response, authenticatedUser.id);

      response.locals.branchScope = branchScope;
      next();
    } catch (error) {
      next(error);
    }
  };
};

const requireBranchAccess = (
  permission: PermissionCode,
  resolveBranchId: BranchIdResolver,
  options: BranchScopeMiddlewareOptions = {},
): RequestHandler => {
  const resolveScope = createBranchScopeMiddleware(permission, options);

  return (request, response, next) => {
    resolveScope(request, response, (error?: unknown) => {
      if (error) {
        next(error);
        return;
      }

      const branchId = resolveBranchId(request)?.trim();
      const branchScope = response.locals.branchScope;

      if (!branchId || !branchScope) {
        next(branchScopeRequiredError());
        return;
      }

      if (!hasBranchAccess(branchScope, branchId)) {
        const authenticatedUser = getAuthenticatedUser(response);
        getRequestLogger(response).warn(
          {
            event: "authorization.branch.denied",
            actorId: authenticatedUser.id,
            permission,
            targetBranchId: branchId,
            scopeKind: branchScope.kind,
          },
          "Branch access denied",
        );
        next(branchAccessDeniedError());
        return;
      }

      next();
    });
  };
};

const requireGlobalBranchScope = (
  permission: PermissionCode,
  options: BranchScopeMiddlewareOptions = {},
): RequestHandler => {
  const resolveScope = createBranchScopeMiddleware(permission, options);

  return (request, response, next) => {
    resolveScope(request, response, (error?: unknown) => {
      if (error) {
        next(error);
        return;
      }

      if (response.locals.branchScope?.kind !== "all") {
        const authenticatedUser = getAuthenticatedUser(response);
        getRequestLogger(response).warn(
          {
            event: "authorization.branch.global_scope_denied",
            actorId: authenticatedUser.id,
            permission,
          },
          "Organization-wide branch access denied",
        );
        next(globalBranchScopeRequiredError());
        return;
      }

      next();
    });
  };
};

const getAuthorizedBranchScope = (response: { locals: Express.Locals }): BranchScope => {
  const branchScope = response.locals.branchScope;

  if (!branchScope) {
    throw branchScopeRequiredError();
  }

  return branchScope;
};

export {
  createBranchScopeMiddleware,
  getAuthorizedBranchScope,
  hasBranchAccess,
  requireBranchAccess,
  requireGlobalBranchScope,
};
export type { BranchIdResolver, BranchScopeMiddlewareOptions };
