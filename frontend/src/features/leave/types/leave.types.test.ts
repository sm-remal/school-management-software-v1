import { describe, expect, it } from "vitest";
import { describeBalance } from "./leave.types";

describe("describeBalance", () => {
  it("shows remaining days against a quota, with pending days", () => {
    expect(describeBalance({ leaveTypeId: "t", quota: 10, approved: 4, pending: 2, remaining: 6 })).toBe(
      "6 of 10 left (+2 pending)",
    );
  });

  it("shows used days when there is no quota", () => {
    expect(describeBalance({ leaveTypeId: "t", quota: null, approved: 3, pending: 0, remaining: null })).toBe("3 used");
    expect(describeBalance(undefined)).toBe("—");
  });
});
