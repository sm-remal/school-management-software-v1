import { describe, expect, it } from "vitest";
import { changePasswordFormSchema } from "./change-password-form";

const valid = {
  currentPassword: "Old-pass-2026!",
  newPassword: "green mango river 7",
  confirmPassword: "green mango river 7",
};

describe("changePasswordFormSchema", () => {
  it("accepts a long new password that is confirmed", () => {
    expect(changePasswordFormSchema.safeParse(valid).success).toBe(true);
  });

  it("requires at least 10 characters", () => {
    const result = changePasswordFormSchema.safeParse({
      ...valid,
      newPassword: "short",
      confirmPassword: "short",
    });
    expect(result.success).toBe(false);
  });

  it("requires the confirmation to match", () => {
    const result = changePasswordFormSchema.safeParse({ ...valid, confirmPassword: "green mango river 8" });
    expect(result.error?.issues[0]?.path).toEqual(["confirmPassword"]);
  });

  it("rejects reusing the current password", () => {
    const result = changePasswordFormSchema.safeParse({
      ...valid,
      newPassword: valid.currentPassword,
      confirmPassword: valid.currentPassword,
    });
    expect(result.error?.issues[0]?.path).toEqual(["newPassword"]);
  });

  it("rejects a password over 72 bytes", () => {
    const long = "ব".repeat(25);
    expect(
      changePasswordFormSchema.safeParse({ ...valid, newPassword: long, confirmPassword: long }).success,
    ).toBe(false);
  });
});
