import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  getCurrentUserAuthorizationContext,
  type CurrentUserAuthorizationContextRepository,
} from "../../../src/modules/auth/auth-context.service";
import { AppError } from "../../../src/utility/AppError";

const context = {
  user: { id: "user-1", name: "Amina", mustChangePassword: false },
  permissionCodes: ["students.view", "users.view"],
  globalPermissionCodes: ["users.view"],
  assignedBranches: [{ id: "branch-1", code: "MUG", name: "Mugda Campus", isDefault: true }],
} as const;

describe("current-user authorization context", () => {
  it("returns backend-derived identity, permissions, and assigned branches", async () => {
    const repository: CurrentUserAuthorizationContextRepository = {
      findByUserId: async (userId) => (userId === context.user.id ? context : null),
    };

    assert.deepEqual(
      await getCurrentUserAuthorizationContext(context.user.id, { repository }),
      context,
    );
  });

  it("rejects a missing or inactive user as an invalid session", async () => {
    const repository: CurrentUserAuthorizationContextRepository = {
      findByUserId: async () => null,
    };

    await assert.rejects(
      getCurrentUserAuthorizationContext("missing-user", { repository }),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 401);
        assert.equal(error.code, "SESSION_INVALID");
        return true;
      },
    );
  });
});
