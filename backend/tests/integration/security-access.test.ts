import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { describe, it } from "vitest";
import { createAuthenticationMiddleware } from "../../src/middlewares/authenticate";
import { createAuthorizationMiddleware } from "../../src/middlewares/authorize";
import {
  createBranchScopeMiddleware,
  getAuthorizedBranchScope,
  requireBranchAccess,
} from "../../src/middlewares/branch-access";
import { globalErrorHandler } from "../../src/middlewares/globalErrorHandler";
import { createAccessToken } from "../../src/modules/auth/auth.session";
import type { SessionRepository, SessionUser } from "../../src/modules/auth/auth.interface";
import type { PermissionRepository } from "../../src/modules/roles-permissions/authorization.repository";
import type {
  BranchAccessRepository,
  BranchScope,
} from "../../src/modules/roles-permissions/branch-access.repository";
import type { PermissionCode } from "../../src/modules/roles-permissions/permission-catalogue";
import { sendResponse } from "../../src/utility/sendResponse";

const mugdaBranchId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjBranchId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const sessionId = "6898c83a-cd67-4a93-a223-4881a0272e44";

const users = {
  mugdaAdmin: {
    id: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
    name: "Mugda Admin",
    status: "ACTIVE",
    mustChangePassword: false,
  },
  noAssignmentAdmin: {
    id: "ee8865f6-f7d9-43f1-9de5-484ae7668a13",
    name: "Unassigned Admin",
    status: "ACTIVE",
    mustChangePassword: false,
  },
  systemAdmin: {
    id: "bbb43063-338a-4a70-9d66-0f344d7d8d3d",
    name: "System Admin",
    status: "ACTIVE",
    mustChangePassword: false,
  },
  noPermissionAdmin: {
    id: "e34e7c70-ce0f-4894-bf12-96b7d696b556",
    name: "No Permission Admin",
    status: "ACTIVE",
    mustChangePassword: false,
  },
} as const satisfies Record<string, SessionUser>;

type UserKey = keyof typeof users;

const createSessionRepository = (): SessionRepository => ({
  createSession: async () => ({ id: sessionId }),
  findByTokenHash: async () => null,
  findActiveSession: async (_sessionId, userId) =>
    Object.values(users).find((user) => user.id === userId) ?? null,
  rotateSession: async () => null,
  revokeSession: async () => undefined,
  revokeFamily: async () => 0,
});

const permissionRepository: PermissionRepository = {
  findGrantedPermissionCodes: async (userId) =>
    userId === users.noPermissionAdmin.id ? [] : ["branches.read"],
};

const scopesByUserId: Readonly<Record<string, BranchScope>> = {
  [users.mugdaAdmin.id]: { kind: "assigned", branchIds: [mugdaBranchId] },
  [users.noAssignmentAdmin.id]: { kind: "assigned", branchIds: [] },
  [users.systemAdmin.id]: { kind: "all", branchIds: [] },
  [users.noPermissionAdmin.id]: { kind: "assigned", branchIds: [mugdaBranchId] },
};

const createBranchRepository = (): {
  repository: BranchAccessRepository;
  calls: Array<{ userId: string; permission: PermissionCode }>;
} => {
  const calls: Array<{ userId: string; permission: PermissionCode }> = [];

  return {
    repository: {
      findBranchScope: async (userId, permission) => {
        calls.push({ userId, permission });
        return scopesByUserId[userId] ?? { kind: "assigned", branchIds: [] };
      },
    },
    calls,
  };
};

const createSecurityTestApp = () => {
  const branchRepository = createBranchRepository();
  const app = express();
  const authenticate = createAuthenticationMiddleware({ repository: createSessionRepository() });
  const authorize = createAuthorizationMiddleware(["branches.read"], {
    repository: permissionRepository,
  });
  const accessBranch = requireBranchAccess(
    "branches.read",
    (request) => {
      const { branchId } = request.params;
      return typeof branchId === "string" ? branchId : undefined;
    },
    { repository: branchRepository.repository },
  );
  const resolveScope = createBranchScopeMiddleware("branches.read", {
    repository: branchRepository.repository,
  });

  app.get(
    "/branches/:branchId/records",
    authenticate,
    authorize,
    accessBranch,
    (request, response) => {
      sendResponse(response, {
        statusCode: 200,
        message: "Branch records are available",
        data: { branchId: request.params.branchId },
      });
    },
  );
  app.get("/records/consolidated", authenticate, authorize, resolveScope, (_request, response) => {
    sendResponse(response, {
      statusCode: 200,
      message: "Authorized record scope is available",
      data: getAuthorizedBranchScope(response),
    });
  });
  app.use(globalErrorHandler);

  return { app, branchRepository };
};

const accessTokenFor = (userKey: UserKey): string => createAccessToken(users[userKey], sessionId);

describe("security access integration", () => {
  it("allows a Branch Admin to read a record in their assigned branch", async () => {
    const { app } = createSecurityTestApp();
    const response = await request(app)
      .get(`/branches/${mugdaBranchId}/records`)
      .set("Authorization", `Bearer ${accessTokenFor("mugdaAdmin")}`)
      .expect(200);

    assert.equal(response.body.data.branchId, mugdaBranchId);
  });

  it("denies cross-branch URL/ID tampering without exposing the target resource", async () => {
    const { app } = createSecurityTestApp();
    const response = await request(app)
      .get(`/branches/${narayanganjBranchId}/records`)
      .set("Authorization", `Bearer ${accessTokenFor("mugdaAdmin")}`)
      .expect(403);

    assert.equal(response.body.error.code, "BRANCH_ACCESS_DENIED");
    assert.equal(response.body.data, undefined);
    assert.equal(response.body.error.details, undefined);
  });

  it("denies a user without a matching UserBranch assignment", async () => {
    const { app } = createSecurityTestApp();
    const response = await request(app)
      .get(`/branches/${mugdaBranchId}/records`)
      .set("Authorization", `Bearer ${accessTokenFor("noAssignmentAdmin")}`)
      .expect(403);

    assert.equal(response.body.error.code, "BRANCH_ACCESS_DENIED");
  });

  it("allows an authorized global grant to resolve an all-branch consolidated scope", async () => {
    const { app } = createSecurityTestApp();
    const response = await request(app)
      .get("/records/consolidated")
      .set("Authorization", `Bearer ${accessTokenFor("systemAdmin")}`)
      .expect(200);

    assert.deepEqual(response.body.data, { kind: "all", branchIds: [] });
  });

  it("stops before branch resolution when the required permission is missing", async () => {
    const { app, branchRepository } = createSecurityTestApp();
    const response = await request(app)
      .get(`/branches/${mugdaBranchId}/records`)
      .set("Authorization", `Bearer ${accessTokenFor("noPermissionAdmin")}`)
      .expect(403);

    assert.equal(response.body.error.code, "PERMISSION_DENIED");
    assert.deepEqual(branchRepository.calls, []);
  });

  it("denies an invalid or inactive session before permission and branch checks", async () => {
    const { app, branchRepository } = createSecurityTestApp();
    const response = await request(app)
      .get(`/branches/${mugdaBranchId}/records`)
      .set("Authorization", "Bearer not-a-valid-token")
      .expect(401);

    assert.equal(response.body.error.code, "AUTHENTICATION_REQUIRED");
    assert.deepEqual(branchRepository.calls, []);
  });
});
