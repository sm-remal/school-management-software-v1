import { describe, expect, it } from "vitest";
import { amountLabel, formProblem, periodLabel, stateLabel } from "./fee-discount.types";

const form = { value: "50", validFrom: "2027-01-01", validTo: "", reason: "Poor family" };

describe("fee discount helpers", () => {
  it("labels the amount, period and state", () => {
    expect(amountLabel({ type: "PERCENTAGE", value: 50 })).toBe("50%");
    expect(amountLabel({ type: "PERCENTAGE", value: 100 })).toBe("100% (free)");
    expect(amountLabel({ type: "FIXED_AMOUNT", value: 1500 })).toBe("1,500 taka a month");
    expect(periodLabel({ validFrom: "2027-01-01", validTo: null })).toBe("from 2027-01-01, no end");
    const plain = { endedAt: null, validTo: null };
    expect(stateLabel({ ...plain, status: "APPROVED", timing: "UPCOMING" })).toBe("Approved, starts later");
    expect(stateLabel({ ...plain, status: "PENDING", timing: null })).toBe("Waiting for approval");
    expect(
      stateLabel({ status: "APPROVED", timing: "CURRENT", endedAt: "2026-11-25T10:00:00.000Z", validTo: "2026-11-25" }),
    ).toBe("Stopped discount (last day 2026-11-25)");
  });

  it("finds the first problem in the form", () => {
    expect(formProblem("PERCENTAGE", null, form)).toBeNull();
    expect(formProblem("PERCENTAGE", null, { ...form, value: "120" })).toMatch(/more than 100/);
    expect(formProblem("FIXED_AMOUNT", null, form)).toMatch(/one fee head/);
    expect(formProblem("PERCENTAGE", "t", { ...form, value: "0" })).toMatch(/above 0/);
    expect(formProblem("PERCENTAGE", "t", { ...form, validTo: "2026-12-31" })).toMatch(/before the start/);
    expect(formProblem("PERCENTAGE", "t", { ...form, reason: "x" })).toMatch(/reason/);
  });
});
