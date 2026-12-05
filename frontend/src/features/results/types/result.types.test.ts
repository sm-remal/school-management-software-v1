import { describe, expect, it } from "vitest";
import { cellLabel, gpaLabel, type ResultSheet, stateOf } from "./result.types";

const sheet = (overrides: Partial<ResultSheet> = {}): ResultSheet => ({
  exam: { id: "x", name: "Half-yearly", className: "Class 9", status: "SCHEDULED", publishedAt: null },
  scaleName: "Board",
  calculated: false,
  problems: [],
  subjects: [],
  rows: [],
  summary: { students: 0, passed: 0, failed: 0, absent: 0 },
  ...overrides,
});

describe("result helpers", () => {
  it("labels subject cells and GPAs", () => {
    const cell = { totalMarks: 75, grade: "A", gradePoint: 4, isAbsent: false, isFourth: false };
    expect(cellLabel(cell)).toBe("75 (A)");
    expect(cellLabel({ ...cell, isAbsent: true, totalMarks: null, grade: "F" })).toBe("Abs (F)");
    expect(cellLabel({ ...cell, grade: null })).toBe("75");
    expect(cellLabel(undefined)).toBe("—");
    expect(gpaLabel(4.5)).toBe("4.50");
    expect(gpaLabel(null)).toBe("—");
  });

  it("works out the state of the results", () => {
    expect(stateOf(sheet({ problems: ["Section A — Bangla: 2 not locked"] }))).toBe("blocked");
    expect(stateOf(sheet())).toBe("stale");
    expect(stateOf(sheet({ calculated: true }))).toBe("ready");
    expect(stateOf(sheet({ exam: { ...sheet().exam, status: "PUBLISHED" } }))).toBe("published");
  });
});
