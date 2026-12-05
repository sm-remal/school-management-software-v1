import type { RequestHandler, Response } from "express";
import type { PermissionRepository } from "../modules/roles-permissions/authorization.repository";
import {
  isPermissionCode,
  type PermissionCode,
} from "../modules/roles-permissions/permission-catalogue";
import { getRequestLogger } from "../shared/logger";
import { AppError } from "../utility/AppError";
import { responseMessages } from "../utility/responseMessages";
import { getAuthenticatedUser } from "./authenticate";
import { requestGrants } from "./request-grants";

type AuthorizationMiddlewareOptions = Readonly<{
  repository?: PermissionRepository;
}>;

const permissionDeniedError = (): AppError =>
  new AppError(403, responseMessages.permissionDenied, {
    code: "PERMISSION_DENIED",
  });

const createAuthorizationMiddleware = (
  requiredPermissions: readonly PermissionCode[],
  options: AuthorizationMiddlewareOptions = {},
): RequestHandler => {
  if (requiredPermissions.length === 0) {
    throw new TypeError("At least one permission is required for authorization");
  }

  for (const permission of requiredPermissions) {
    if (!isPermissionCode(permission)) {
      throw new TypeError(`Permission is not registered: ${permission}`);
    }
  }

  const uniqueRequiredPermissions = [...new Set(requiredPermissions)];
  // Without an injected repository, the request's grants (loaded once per
  // request, see request-grants.ts) are used instead of a separate query.
  const grantedFor = async (response: Response, userId: string): Promise<ReadonlySet<string>> =>
    options.repository
      ? new Set(await options.repository.findGrantedPermissionCodes(userId))
      : (await requestGrants(response, userId)).codes;

  return async (_request, response, next) => {
    try {
      const authenticatedUser = getAuthenticatedUser(response);
      const grantedPermissionSet = await grantedFor(response, authenticatedUser.id);
      const isAuthorized = uniqueRequiredPermissions.every((permission) =>
        grantedPermissionSet.has(permission),
      );

      if (!isAuthorized) {
        getRequestLogger(response).warn(
          {
            event: "authorization.permission.denied",
            actorId: authenticatedUser.id,
            requiredPermissions: uniqueRequiredPermissions,
          },
          "Permission denied",
        );
        next(permissionDeniedError());
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

const authorize = (...requiredPermissions: PermissionCode[]): RequestHandler =>
  createAuthorizationMiddleware(requiredPermissions);

export { authorize, createAuthorizationMiddleware };
export type { AuthorizationMiddlewareOptions };
