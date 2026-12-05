import type { RequestHandler } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { responseMessages } from "../../utility/responseMessages";
import { sendResponse } from "../../utility/sendResponse";
import { getCurrentUserAuthorizationContext } from "./auth-context.service";
import {
  clearSessionCookies,
  createOpaqueToken,
  createSessionForUser,
  refreshSession,
  restoreSession,
  revokeSession,
  setCsrfCookie,
  setSessionCookies,
  verifyCsrfToken,
} from "./auth.session";
import { authenticateWithPassword } from "./auth.service";
import type { changePasswordSchema, loginSchema } from "./auth.validation";
import { passwordService } from "./password.service";

const setSessionResponseHeaders = (response: Parameters<RequestHandler>[1]): void => {
  response.set("Cache-Control", "no-store");
};

const getSessionResponseData = async (
  userId: string,
  tokens: Readonly<{ accessToken: string; csrfToken: string; expiresAt: Date }>,
) => {
  const context = await getCurrentUserAuthorizationContext(userId);

  return {
    ...context,
    accessToken: tokens.accessToken,
    csrfToken: tokens.csrfToken,
    refreshExpiresAt: tokens.expiresAt.toISOString(),
  };
};

const sessionMetadata = (request: Parameters<RequestHandler>[0]) => ({
  ipAddress: request.ip || null,
  userAgent: request.get("user-agent") ?? null,
});

const login: RequestHandler = async (request, response, next) => {
  try {
    const { body } = getValidatedRequest<typeof loginSchema>(response);
    const user = await authenticateWithPassword(body);
    const tokens = await createSessionForUser(user, sessionMetadata(request));
    setSessionCookies(response, tokens);
    setSessionResponseHeaders(response);

    sendResponse(response, {
      statusCode: 200,
      message: responseMessages.authenticationSucceeded,
      data: await getSessionResponseData(user.id, tokens),
    });
  } catch (error) {
    next(error);
  }
};

const refresh: RequestHandler = async (request, response, next) => {
  try {
    verifyCsrfToken(request.cookies.markajul_csrf, request.get("x-csrf-token"));
    const refreshed = await refreshSession(
      request.cookies.markajul_refresh,
      sessionMetadata(request),
    );
    setSessionCookies(response, refreshed.tokens);
    setSessionResponseHeaders(response);

    sendResponse(response, {
      statusCode: 200,
      message: responseMessages.sessionRefreshed,
      data: await getSessionResponseData(refreshed.user.id, refreshed.tokens),
    });
  } catch (error) {
    next(error);
  }
};

const restore: RequestHandler = async (request, response, next) => {
  try {
    const restored = await restoreSession(request.cookies.markajul_refresh);
    const csrfToken = createOpaqueToken();
    setCsrfCookie(response, csrfToken, restored.expiresAt);
    setSessionResponseHeaders(response);

    sendResponse(response, {
      statusCode: 200,
      message: responseMessages.sessionRestored,
      data: await getSessionResponseData(restored.user.id, {
        accessToken: restored.accessToken,
        csrfToken,
        expiresAt: restored.expiresAt,
      }),
    });
  } catch (error) {
    next(error);
  }
};

const logout: RequestHandler = async (request, response, next) => {
  try {
    verifyCsrfToken(request.cookies.markajul_csrf, request.get("x-csrf-token"));
    await revokeSession(request.cookies.markajul_refresh);
    clearSessionCookies(response);

    sendResponse(response, {
      statusCode: 200,
      message: responseMessages.sessionEnded,
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

// Changes the signed-in user's password. The current session stays valid and
// every other session is signed out.
const changePassword: RequestHandler = async (request, response, next) => {
  try {
    verifyCsrfToken(request.cookies.markajul_csrf, request.get("x-csrf-token"));
    const { body } = getValidatedRequest<typeof changePasswordSchema>(response);
    const user = getAuthenticatedUser(response);
    const result = await passwordService.changePassword(
      {
        userId: user.id,
        sessionId: user.sessionId,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
      },
      createAuditRequestContext(request, response),
    );
    setSessionResponseHeaders(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Password changed successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export { changePassword, login, logout, refresh, restore };
