import assert from "node:assert/strict";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, it } from "vitest";
import config from "../../../src/config";
import {
  createAuthenticationMiddleware,
  extractBearerToken,
  getAuthenticatedUser,
} from "../../../src/middlewares/authenticate";
import { createAccessToken } from "../../../src/modules/auth/auth.session";
import type { SessionRepository, SessionUser } from "../../../src/modules/auth/auth.interface";
import { globalErrorHandler } from "../../../src/middlewares/globalErrorHandler";
import { sendResponse } from "../../../src/utility/sendResponse";

const authenticatedSessionUser: SessionUser = {
  id: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  name: "Initial Admin",
  status: "ACTIVE",
  mustChangePassword: false,
};
const sessionId = "6898c83a-cd67-4a93-a223-4881a0272e44";

const createRepository = (user: SessionUser | null): SessionRepository => ({
  createSession: async () => ({ id: sessionId }),
  findByTokenHash: async () => null,
  findActiveSession: async () => user,
  rotateSession: async () => null,
  revokeSession: async () => undefined,
  revokeFamily: async () => 0,
});

const createTestApp = (repository: SessionRepository) => {
  const app = express();
  app.get(
    "/protected",
    createAuthenticationMiddleware({ repository, now: () => new Date("2026-11-09T10:00:00.000Z") }),
    (_request, response) => {
      sendResponse(response, {
        statusCode: 200,
        message: "Authenticated",
        data: getAuthenticatedUser(response),
      });
    },
  );
  app.use(globalErrorHandler);
  return app;
};

describe("authentication middleware", () => {
  it("accepts a valid bearer token with an active matching session", async () => {
    const token = createAccessToken(authenticatedSessionUser, sessionId);
    const response = await request(createTestApp(createRepository(authenticatedSessionUser)))
      .get("/protected")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    assert.deepEqual(response.body.data, {
      id: authenticatedSessionUser.id,
      name: authenticatedSessionUser.name,
      sessionId,
      mustChangePassword: false,
    });
  });

  it("denies missing, malformed, expired, or wrong-type bearer tokens", async () => {
    const app = createTestApp(createRepository(authenticatedSessionUser));
    const expiredToken = jwt.sign(
      { sub: authenticatedSessionUser.id, sid: sessionId, typ: "access" },
      config.jwt_access_secret,
      { expiresIn: -1 },
    );
    const wrongTypeToken = jwt.sign(
      { sub: authenticatedSessionUser.id, sid: sessionId, typ: "refresh" },
      config.jwt_access_secret,
      { expiresIn: "15m" },
    );

    for (const authorization of [
      undefined,
      "Basic abc",
      "Bearer",
      `Bearer ${expiredToken}`,
      `Bearer ${wrongTypeToken}`,
    ]) {
      const requestBuilder = request(app).get("/protected");
      if (authorization) {
        requestBuilder.set("Authorization", authorization);
      }
      const response = await requestBuilder.expect(401);
      assert.equal(response.body.error.code, "AUTHENTICATION_REQUIRED");
    }
  });

  it("denies a valid token when its session is revoked, expired, or user unavailable", async () => {
    const token = createAccessToken(authenticatedSessionUser, sessionId);
    const response = await request(createTestApp(createRepository(null)))
      .get("/protected")
      .set("Authorization", `Bearer ${token}`)
      .expect(401);

    assert.equal(response.body.error.code, "AUTHENTICATION_REQUIRED");
  });

  it("parses only a single bearer credential", () => {
    assert.equal(extractBearerToken("Bearer token-value"), "token-value");
    assert.equal(extractBearerToken("bearer token-value"), "token-value");
    assert.equal(extractBearerToken("Bearer token-value extra"), null);
    assert.equal(extractBearerToken("Basic token-value"), null);
  });
});

describe("password change requirement", () => {
  const pendingUser: SessionUser = { ...authenticatedSessionUser, mustChangePassword: true };

  const appWith = (allowPendingPasswordChange: boolean) => {
    const app = express();
    app.get(
      "/protected",
      createAuthenticationMiddleware({
        repository: createRepository(pendingUser),
        now: () => new Date("2026-11-09T10:00:00.000Z"),
        allowPendingPasswordChange,
      }),
      (_request, response) => {
        sendResponse(response, {
          statusCode: 200,
          message: "ok",
          data: getAuthenticatedUser(response),
        });
      },
    );
    app.use(globalErrorHandler);
    return app;
  };

  it("refuses ordinary APIs until the password is changed", async () => {
    const token = createAccessToken(pendingUser, sessionId);
    const response = await request(appWith(false))
      .get("/protected")
      .set("Authorization", `Bearer ${token}`)
      .expect(403);
    assert.equal(response.body.error.code, "PASSWORD_CHANGE_REQUIRED");
  });

  it("lets the password-change endpoint through", async () => {
    const token = createAccessToken(pendingUser, sessionId);
    const response = await request(appWith(true))
      .get("/protected")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    assert.equal(response.body.data.mustChangePassword, true);
  });
});
