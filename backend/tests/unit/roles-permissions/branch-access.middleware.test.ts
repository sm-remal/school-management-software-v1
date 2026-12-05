import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { describe, it } from "vitest";
import {
  createBranchScopeMiddleware,
  getAuthorizedBranchScope,
  requireBranchAccess,
  requireGlobalBranchScope,
} from "../../../src/middlewares/branch-access";
import { globalErrorHandler } from "../../../src/middlewares/globalErrorHandler";
import type {
  BranchAccessRepository,
  BranchScope,
} from "../../../src/modules/roles-permissions/branch-access.repository";
import type { PermissionCode } from "../../../src/modules/roles-permissions/permission-catalogue";
import { sendResponse } from "../../../src/utility/sendResponse";

const mugdaBranchId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjBranchId = "33776e6d-4d5d-4347-a94e-7f261b451ece";

const authenticatedUser = {
  id: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  name: "Initial Admin",
  sessionId: "6898c83a-cd67-4a93-a223-4881a0272e44",
  mustChangePassword: false,
};

const createRepository = (scope: BranchScope): BranchAccessRepository => ({
  findBranchScope: async () => scope,
});

const createTestApp = (
  permission: PermissionCode,
  repository: BranchAccessRepository,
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
    "/scope",
    createBranchScopeMiddleware(permission, { repository }),
    (_request, response) => {
      sendResponse(response, {
        statusCode: 200,
        message: "Branch scope resolved",
        data: getAuthorizedBranchScope(response),
      });
    },
  );
  app.post(
    "/branches",
    requireGlobalBranchScope(permission, { repository }),
    (_request, response) => {
      sendResponse(response, { statusCode: 201, message: "Branch creation granted", data: null });
    },
  );
  app.get(
    "/branches/:branchId",
    requireBranchAccess(
      permission,
      (request) => {
        const { branchId } = request.params;
        return typeof branchId === "string" ? branchId : undefined;
      },
      { repository },
    ),
    (_request, response) => {
      sendResponse(response, { statusCode: 200, message: "Branch access granted", data: null });
    },
  );
  app.use(globalErrorHandler);
  return app;
};

describe("branch access middleware", () => {
  it("resolves only the assigned branches for a branch-scoped permission grant", async () => {
    const app = createTestApp(
      "branches.read",
      createRepository({ kind: "assigned", branchIds: [mugdaBranchId] }),
    );

    const scopeResponse = await request(app).get("/scope").expect(200);
    assert.deepEqual(scopeResponse.body.data, { kind: "assigned", branchIds: [mugdaBranchId] });

    await request(app).get(`/branches/${mugdaBranchId}`).expect(200);
    const deniedResponse = await request(app).get(`/branches/${narayanganjBranchId}`).expect(403);
    assert.equal(deniedResponse.body.error.code, "BRANCH_ACCESS_DENIED");
  });

  it("permits every branch for a global grant of the required permission", async () => {
    const app = createTestApp("branches.read", createRepository({ kind: "all", branchIds: [] }));

    await request(app).get(`/branches/${mugdaBranchId}`).expect(200);
    await request(app).get(`/branches/${narayanganjBranchId}`).expect(200);
  });

  it("denies users whose role grant has no matching UserBranch assignment", async () => {
    const response = await request(
      createTestApp("branches.read", createRepository({ kind: "assigned", branchIds: [] })),
    )
      .get(`/branches/${mugdaBranchId}`)
      .expect(403);

    assert.equal(response.body.error.code, "BRANCH_ACCESS_DENIED");
  });

  it("requires a global role grant for organization-wide branch administration", async () => {
    await request(
      createTestApp(
        "branches.create",
        createRepository({ kind: "assigned", branchIds: [mugdaBranchId] }),
      ),
    )
      .post("/branches")
      .expect(403)
      .expect((response) => {
        assert.equal(response.body.error.code, "GLOBAL_BRANCH_SCOPE_REQUIRED");
      });

    await request(
      createTestApp("branches.create", createRepository({ kind: "all", branchIds: [] })),
    )
      .post("/branches")
      .expect(201);
  });

  it("requires authentication and validates branch scope declarations", async () => {
    const missingIdentity = await request(
      createTestApp(
        "branches.read",
        createRepository({ kind: "assigned", branchIds: [mugdaBranchId] }),
        false,
      ),
    )
      .get("/scope")
      .expect(401);

    assert.equal(missingIdentity.body.error.code, "AUTHENTICATION_REQUIRED");
    assert.throws(() =>
      createBranchScopeMiddleware("branches.delete" as PermissionCode, {
        repository: createRepository({ kind: "assigned", branchIds: [] }),
      }),
    );
  });
});
