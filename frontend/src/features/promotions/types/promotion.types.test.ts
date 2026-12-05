import { describe, expect, it } from "vitest";
import { type ClassPlan, defaultYears, type PlanRow, readyToRun, toText } from "./promotion.types";

const year = (id: string, startDate: string, endDate: string, isCurrent = false, status = "ACTIVE") => ({
  id,
  startDate,
  endDate,
  isCurrent,
  status,
});

const plan = (overrides: Partial<ClassPlan["counts"]>, annual: ClassPlan["annual"] = "PUBLISHED"): ClassPlan => ({
  class: { id: "5", name: "Class 5" },
  target: { id: "6", name: "Class 6" },
  targetSource: "DISPLAY_ORDER",
  annual,
  counts: { students: 3, promote: 2, repeat: 1, graduate: 0, skip: 0, undecided: 0, done: 0, ...overrides },
  rows: [],
});

describe("promotion helpers", () => {
  it("defaults to the current year and the first active year after it", () => {
    expect(
      defaultYears([
        year("y28", "2028-01-01", "2028-12-31"),
        year("y26", "2026-01-01", "2026-12-31", true),
        year("y27x", "2027-01-01", "2027-12-31", false, "INACTIVE"),
        year("y27", "2027-01-01", "2027-12-31"),
      ]),
    ).toEqual({ fromYearId: "y26", toYearId: "y27" });
    expect(defaultYears([year("y26", "2026-01-01", "2026-12-31", true)])).toEqual({ fromYearId: "y26", toYearId: null });
    expect(defaultYears([])).toEqual({ fromYearId: null, toYearId: null });
  });

  it("is ready only with a usable result, no open decision and someone to move", () => {
    expect(readyToRun(plan({}))).toBe(true);
    expect(readyToRun(plan({}, "DRAFT"))).toBe(false);
    expect(readyToRun(plan({ undecided: 1 }))).toBe(false);
    expect(readyToRun(plan({ promote: 0, repeat: 0, done: 3 }))).toBe(false);
  });

  it("describes where a student goes", () => {
    const row = (overrides: Partial<PlanRow>): PlanRow => ({
      studentId: "s",
      name: "S",
      studentNumber: "N",
      from: { sectionName: "A", rollNumber: "1" },
      result: null,
      promotion: null,
      action: "PROMOTE",
      note: null,
      to: { classId: "6", className: "Class 6", sectionName: "A", rollNumber: "3" },
      done: false,
      ...overrides,
    });
    expect(toText(row({}))).toBe("Class 6, section A, roll 3");
    expect(toText(row({ action: "GRADUATE", to: null }))).toBe("Graduates");
    expect(toText(row({ action: "SKIP", to: null }))).toBe("—");
  });
});
