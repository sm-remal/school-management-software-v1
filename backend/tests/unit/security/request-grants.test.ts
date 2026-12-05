import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { grantsFrom } from "../../../src/middlewares/request-grants";

const mugda = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const uttara = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const mirpur = "5b7c3f6e-0d0e-4a51-9a0a-3a3c2a1b0c9d";

// Same rules as prismaPermissionRepository + prismaBranchAccessRepository.
describe("request grants (performance review 13.5)", () => {
  it("collects known permission codes from every role", () => {
    const grants = grantsFrom(
      [
        { branchId: mugda, codes: ["exams.read", "not.a.permission"] },
        { branchId: null, codes: ["notices.read"] },
      ],
      new Set([mugda]),
    );
    assert.deepEqual([...grants.codes].sort(), ["exams.read", "notices.read"]);
  });

  it("gives all branches for an organization-wide grant", () => {
    const grants = grantsFrom([{ branchId: null, codes: ["exams.read"] }], new Set());
    assert.deepEqual(grants.scopeFor("exams.read"), { kind: "all", branchIds: [] });
  });

  it("limits branch grants to assigned, active branches holding that permission", () => {
    const grants = grantsFrom(
      [
        { branchId: mugda, codes: ["exams.read"] },
        { branchId: uttara, codes: ["exams.read"] }, // not assigned / inactive
        { branchId: mirpur, codes: ["marks.read"] }, // other permission
      ],
      new Set([mugda, mirpur]),
    );
    assert.deepEqual(grants.scopeFor("exams.read"), { kind: "assigned", branchIds: [mugda] });
    assert.deepEqual(grants.scopeFor("marks.read"), { kind: "assigned", branchIds: [mirpur] });
    assert.deepEqual(grants.scopeFor("results.read"), { kind: "assigned", branchIds: [] });
  });
});
