import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { describe, it } from "vitest";
import { createAuthorizationMiddleware } from "../../../src/middlewares/authorize";
import { globalErrorHandler } from "../../../src/middlewares/globalErrorHandler";
import type { PermissionRepository } from "../../../src/modules/roles-permissions/authorization.repository";
import type { PermissionCode } from "../../../src/modules/roles-permissions/permission-catalogue";
import { sendResponse } from "../../../src/utility/sendResponse";

const authenticatedUser = {
  id: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  name: "Initial Admin",
  sessionId: "6898c83a-cd67-4a93-a223-4881a0272e44",
  mustChangePassword: false,
};

const createRepository = (grantedPermissions: readonly PermissionCode[]): PermissionRepository => ({
  findGrantedPermissionCodes: async () => grantedPermissions,
});

const createTestApp = (
  requiredPermissions: PermissionCode[],
  repository: PermissionRepository,
  withAuthenticatedUser = true,
) => {
  const app = express();

  if (withAuthenticatedUser) {
    app.use((_request, response, next) => {
      response.locals.authenticatedUser = authenticatedUser;
      next();
    });
  }

  app.get(
    "/protected",
    createAuthorizationMiddleware(requiredPermissions, { repository }),
    (_request, response) => {
      sendResponse(response, { statusCode: 200, message: "Authorized", data: null });
    },
  );
  app.use(globalErrorHandler);
  return app;
};

describe("permission middleware", () => {
  it("permits an authenticated user with every required permission", async () => {
    await request(
      createTestApp(
        ["users.read", "branches.read"],
        createRepository(["users.read", "branches.read"]),
      ),
    )
      .get("/protected")
      .expect(200);
  });

  it("denies authenticated users with a missing required permission", async () => {
    const response = await request(
      createTestApp(["users.read", "branches.read"], createRepository(["users.read"])),
    )
      .get("/protected")
      .expect(403);

    assert.equal(response.body.error.code, "PERMISSION_DENIED");
    assert.equal(response.body.error.details, undefined);
  });

  it("requires authentication to run before permission checks", async () => {
    const response = await request(
      createTestApp(["users.read"], createRepository(["users.read"]), false),
    )
      .get("/protected")
      .expect(401);

    assert.equal(response.body.error.code, "AUTHENTICATION_REQUIRED");
  });

  it("rejects empty or unregistered route permission declarations", () => {
    assert.throws(() => createAuthorizationMiddleware([], { repository: createRepository([]) }));
    assert.throws(() =>
      createAuthorizationMiddleware(["users.delete" as PermissionCode], {
        repository: createRepository([]),
      }),
    );
  });
});
