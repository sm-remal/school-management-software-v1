import { describe, expect, it } from "vitest";
import { scalePeriodLabel } from "../types/exam.types";
import { parseRows, rowsFrom } from "./grading-scale-panel";

const row = (grade: string, minPercent: string, gradePoint: string) => ({ grade, minPercent, gradePoint });

describe("grading scale form", () => {
  it("turns bands into editable rows", () => {
    expect(rowsFrom([{ grade: "A-", minPercent: 60, maxPercent: 69.99, gradePoint: 3.5 }])).toEqual([
      row("A-", "60", "3.50"),
    ]);
  });

  it("parses valid rows", () => {
    expect(parseRows([row(" A+ ", "80", "5"), row("F", "0", "0.00")])).toEqual({
      bands: [
        { grade: "A+", minPercent: 80, gradePoint: 5 },
        { grade: "F", minPercent: 0, gradePoint: 0 },
      ],
      problem: null,
    });
  });

  it("reports typing mistakes", () => {
    expect(parseRows([row("A", "80", "5")]).problem).toMatch(/two grades/);
    expect(parseRows([row("", "80", "5"), row("F", "0", "0")]).problem).toMatch(/Row 1: the grade/);
    expect(parseRows([row("A", "80.555", "5"), row("F", "0", "0")]).problem).toMatch(/Row 1: the start/);
    expect(parseRows([row("A", "101", "5"), row("F", "0", "0")]).problem).toMatch(/0 to 100/);
    expect(parseRows([row("A", "80", "x"), row("F", "0", "0")]).problem).toMatch(/Row 1: the grade point/);
    expect(parseRows([row("A", "80", "5"), row("a", "0", "0")]).problem).toMatch(/only once/);
    expect(parseRows([row("A", "80", "5"), row("F", "10", "0")]).problem).toMatch(/0%/);
  });

  it("labels the period a version is in effect", () => {
    expect(scalePeriodLabel({ effectiveFrom: null, effectiveTo: null })).toBe("Always");
    expect(scalePeriodLabel({ effectiveFrom: null, effectiveTo: "2026-12-31" })).toBe("Until 2026-12-31");
    expect(scalePeriodLabel({ effectiveFrom: "2027-01-01", effectiveTo: null })).toBe("From 2027-01-01");
    expect(scalePeriodLabel({ effectiveFrom: "2027-01-01", effectiveTo: "2027-12-31" })).toBe(
      "2027-01-01 to 2027-12-31",
    );
  });
});
