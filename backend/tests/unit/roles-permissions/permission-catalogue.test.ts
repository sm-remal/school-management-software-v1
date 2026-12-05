import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  getPermissionDefinition,
  isPermissionCode,
  permissionActions,
  permissionCatalogue,
  permissionModules,
} from "../../../src/modules/roles-permissions/permission-catalogue";

describe("permission catalogue", () => {
  it("contains unique, deterministic module.action codes", () => {
    const codes = permissionCatalogue.map((permission) => permission.code);

    assert.equal(new Set(codes).size, codes.length);

    for (const permission of permissionCatalogue) {
      assert.equal(permission.code, `${permission.module}.${permission.action}`);
      assert.ok(permissionModules.includes(permission.module));
      assert.ok(permissionActions.includes(permission.action));
      assert.ok(permission.description.length > 0);
    }
  });

  it("registers the explicit core access capabilities without role grants", () => {
    assert.ok(isPermissionCode("branches.create"));
    assert.ok(isPermissionCode("branches.deactivate"));
    assert.ok(isPermissionCode("roles-permissions.assign"));
    assert.ok(isPermissionCode("roles-permissions.revoke"));
    assert.ok(isPermissionCode("audit-logs.read"));
    assert.ok(isPermissionCode("dashboard.read"));
  });

  it("registers admission and student capabilities", () => {
    assert.ok(isPermissionCode("admissions.approve"));
    assert.ok(isPermissionCode("students.create"));
    assert.ok(isPermissionCode("students.approve"));
    assert.equal(isPermissionCode("students.delete"), false);
  });

  it("rejects unknown or malformed permission codes", () => {
    assert.equal(isPermissionCode("branches.delete"), false);
    assert.equal(isPermissionCode("system-admin.all"), false);
    assert.equal(isPermissionCode(""), false);
  });

  it("returns the registered definition for a typed permission code", () => {
    const permission = getPermissionDefinition("users.read");

    assert.equal(permission.module, "users");
    assert.equal(permission.action, "read");
  });

  it("exposes immutable catalogue records", () => {
    assert.equal(Object.isFrozen(permissionCatalogue), true);
    assert.equal(Object.isFrozen(permissionCatalogue[0]), true);
  });
});
