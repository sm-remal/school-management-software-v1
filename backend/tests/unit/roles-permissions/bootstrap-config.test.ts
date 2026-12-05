import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  BootstrapManifestError,
  parseBootstrapManifest,
} from "../../../src/modules/roles-permissions/bootstrap-config";

const validManifest = {
  organization: {
    name: "School Management System",
    code: "MARKAJUL_FURKAN",
  },
  branches: [
    { code: "HEAD_OFFICE", name: "Head Office", isHeadOffice: true },
    { code: "MUGDA", name: "Mugda Campus", isHeadOffice: false },
  ],
  roles: [
    {
      code: "SYSTEM_ADMIN",
      name: "System Admin",
      isSystem: true,
      permissionCodes: ["users.read", "branches.create"],
    },
  ],
  initialAdmin: {
    name: "Initial Admin",
    email: "admin@example.test",
    roleCode: "SYSTEM_ADMIN",
    roleScope: "global",
    branchCodes: ["HEAD_OFFICE", "MUGDA"],
    defaultBranchCode: "HEAD_OFFICE",
  },
};

describe("bootstrap manifest", () => {
  it("accepts an explicit organization, branch, role, and initial-admin plan", () => {
    const manifest = parseBootstrapManifest(validManifest);

    assert.equal(manifest.organization.timezone, "Asia/Dhaka");
    assert.equal(manifest.organization.currency, "BDT");
    assert.equal(manifest.branches.length, 2);
    assert.equal(manifest.roles[0]?.permissionCodes[0], "users.read");
  });

  it("rejects unknown catalogue permissions", () => {
    const invalid = structuredClone(validManifest);
    const firstRole = invalid.roles[0];
    assert.ok(firstRole);
    firstRole.permissionCodes = ["users.delete"];

    assert.throws(() => parseBootstrapManifest(invalid), BootstrapManifestError);
  });

  it("requires exactly one Head Office and a valid admin branch assignment", () => {
    const invalid = structuredClone(validManifest);
    const firstBranch = invalid.branches[0];
    assert.ok(firstBranch);
    firstBranch.isHeadOffice = false;
    invalid.initialAdmin.defaultBranchCode = "NARAYANGANJ";

    assert.throws(() => parseBootstrapManifest(invalid), BootstrapManifestError);
  });

  it("does not permit a global initial-admin grant through a non-system role", () => {
    const invalid = structuredClone(validManifest);
    const firstRole = invalid.roles[0];
    assert.ok(firstRole);
    firstRole.isSystem = false;

    assert.throws(() => parseBootstrapManifest(invalid), BootstrapManifestError);
  });
});
