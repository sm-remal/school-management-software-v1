import { describe, expect, it } from "vitest";
import { displayDate, queryString, statusText } from "./verification.types";

describe("document check", () => {
  it("builds the lookup query", () => {
    expect(queryString({ code: "APZ2GYAZ" })).toBe("code=APZ2GYAZ");
    expect(queryString({ number: "TC-2026-0001", id: "MUGDA 26/1" })).toBe("number=TC-2026-0001&id=MUGDA+26%2F1");
  });

  it("marks only a valid document as good", () => {
    expect(statusText.VALID.good).toBe(true);
    expect([statusText.CANCELLED, statusText.REPLACED, statusText.EXPIRED].some((entry) => entry.good)).toBe(false);
  });

  it("writes dates in full", () => {
    expect(displayDate("2026-12-31")).toBe("31 December 2026");
  });
});
