import { describe, expect, it } from "vitest";
import { toggleModule } from "./permission-matrix";

const group = {
  module: "admissions",
  permissions: [
    { code: "admissions.read", action: "read", description: "" },
    { code: "admissions.create", action: "create", description: "" },
    { code: "admissions.approve", action: "approve", description: "" },
  ],
};

describe("toggleModule", () => {
  it("turns on only the permissions the editor may grant", () => {
    const grantable = new Set(["admissions.read", "admissions.create"]);
    expect(toggleModule(["students.read"], group, grantable, true).sort()).toEqual([
      "admissions.create",
      "admissions.read",
      "students.read",
    ]);
  });

  it("turns a row off without touching permissions the editor cannot change", () => {
    const grantable = new Set(["admissions.read"]);
    expect(toggleModule(["admissions.read", "admissions.approve"], group, grantable, false)).toEqual([
      "admissions.approve",
    ]);
  });
});
