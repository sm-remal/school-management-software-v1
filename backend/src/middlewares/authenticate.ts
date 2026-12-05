import type { RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import config from "../config";
import { prismaSessionRepository } from "../modules/auth/auth.session";
import type { AuthenticatedRequestUser, SessionRepository } from "../modules/auth/auth.interface";
import { logger } from "../shared/logger";
import { AppError } from "../utility/AppError";
import { requestGrants } from "./request-grants";

type AccessTokenClaims = Readonly<{
  sub: string;
  sid: string;
  typ: "access";
}>;

type AuthenticationMiddlewareOptions = Readonly<{
  repository?: SessionRepository;
  now?: () => Date;
  // Only the password-change endpoint sets this: while a password change is
  // required (temporary or reset password), every other API is refused.
  allowPendingPasswordChange?: boolean;
}>;

const authenticationRequiredError = (): AppError =>
  new AppError(401, "Authentication is required", { code: "AUTHENTICATION_REQUIRED" });

const passwordChangeRequiredError = (): AppError =>
  new AppError(403, "Change your password before continuing", {
    code: "PASSWORD_CHANGE_REQUIRED",
  });

const extractBearerToken = (authorizationHeader: string | undefined): string | null => {
  if (!authorizationHeader) {
    return null;
  }

  const [scheme, token, ...rest] = authorizationHeader.trim().split(/\s+/);
  return scheme?.toLowerCase() === "bearer" && token && rest.length === 0 ? token : null;
};

const parseAccessToken = (token: string): AccessTokenClaims | null => {
  try {
    const claims: unknown = jwt.verify(token, config.jwt_access_secret, {
      algorithms: ["HS256"],
    });

    if (
      typeof claims !== "object" ||
      claims === null ||
      !("sub" in claims) ||
      !("sid" in claims) ||
      !("typ" in claims) ||
      typeof claims.sub !== "string" ||
      typeof claims.sid !== "string" ||
      claims.typ !== "access"
    ) {
      return null;
    }

    return { sub: claims.sub, sid: claims.sid, typ: "access" };
  } catch {
    return null;
  }
};

const createAuthenticationMiddleware = (
  options: AuthenticationMiddlewareOptions = {},
): RequestHandler => {
  const repository = options.repository ?? prismaSessionRepository;
  const now = options.now ?? (() => new Date());

  return async (request, response, next) => {
    const token = extractBearerToken(request.get("authorization"));
    const claims = token ? parseAccessToken(token) : null;

    if (!claims) {
      next(authenticationRequiredError());
      return;
    }

    // Start loading the user's grants alongside the session check, so the
    // authorize/branch-access middleware that follows needs no extra round
    // trip. Only for the real database (tests inject a session repository).
    // An unused or failed prefetch is harmless: consumers await it themselves.
    if (!options.repository) {
      requestGrants(response, claims.sub).catch(() => undefined);
    }

    try {
      const sessionUser = await repository.findActiveSession(claims.sid, claims.sub, now());

      if (!sessionUser) {
        logger.warn({ event: "auth.access.denied", reason: "session_inactive" }, "Access denied");
        next(authenticationRequiredError());
        return;
      }

      if (sessionUser.mustChangePassword && !options.allowPendingPasswordChange) {
        next(passwordChangeRequiredError());
        return;
      }

      const authenticatedUser: AuthenticatedRequestUser = {
        id: sessionUser.id,
        name: sessionUser.name,
        sessionId: claims.sid,
        mustChangePassword: sessionUser.mustChangePassword,
      };
      response.locals.authenticatedUser = authenticatedUser;
      next();
    } catch (error) {
      next(error);
    }
  };
};

const authenticate = createAuthenticationMiddleware();
const authenticateAllowingPasswordChange = createAuthenticationMiddleware({
  allowPendingPasswordChange: true,
});

const getAuthenticatedUser = (response: Response): AuthenticatedRequestUser => {
  const user = response.locals.authenticatedUser;

  if (!user) {
    throw authenticationRequiredError();
  }

  return user;
};

export {
  authenticate,
  authenticateAllowingPasswordChange,
  createAuthenticationMiddleware,
  extractBearerToken,
  getAuthenticatedUser,
};
export type { AccessTokenClaims, AuthenticationMiddlewareOptions };
