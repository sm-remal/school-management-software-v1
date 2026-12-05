import { describe, expect, it } from "vitest";
import { describeDates, statusActionsFor } from "./notice.types";

describe("statusActionsFor", () => {
  it("offers nothing without publish rights", () => {
    expect(statusActionsFor({ status: "DRAFT", canPublish: false })).toEqual([]);
  });

  it("offers publish for drafts and archived notices, and unpublish/archive for published ones", () => {
    expect(statusActionsFor({ status: "DRAFT", canPublish: true })).toEqual(["publish"]);
    expect(statusActionsFor({ status: "ARCHIVED", canPublish: true })).toEqual(["publish"]);
    expect(statusActionsFor({ status: "PUBLISHED", canPublish: true })).toEqual(["unpublish", "archive"]);
  });
});

describe("describeDates", () => {
  it("describes scheduled, published and open-ended notices", () => {
    expect(describeDates({ state: "SCHEDULED", publishOn: "2026-12-01", expiresOn: "2026-12-05" })).toBe(
      "Goes live 2026-12-01 · shown until 2026-12-05",
    );
    expect(describeDates({ state: "LIVE", publishOn: "2026-11-21", expiresOn: null })).toBe("Published 2026-11-21");
    expect(describeDates({ state: "DRAFT", publishOn: null, expiresOn: null })).toBe("");
  });
});
