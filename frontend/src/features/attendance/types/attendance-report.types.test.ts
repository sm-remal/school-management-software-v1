import { describe, expect, it } from "vitest";
import { csvCell, formatPercentage, type MonthlyReport, monthlyReportCsv } from "./attendance-report.types";

const report: MonthlyReport = {
  section: { id: "s", name: "A", className: "Class 12", academicYear: "2026" },
  month: "2026-11",
  from: "2026-11-01",
  to: "2026-11-02",
  days: [
    { date: "2026-11-01", weekday: 0, isSchoolDay: true, holiday: null },
    { date: "2026-11-02", weekday: 1, isSchoolDay: false, holiday: "Exam break" },
  ],
  schoolDays: 1,
  students: [
    {
      studentId: "st",
      studentNumber: "MUGDA-26-0001",
      fullName: "হোসাইন আহমেদ",
      rollNumber: "1",
      marks: ["ABSENT", "HOLIDAY"],
      schoolDays: 1,
      present: 0,
      late: 0,
      absent: 1,
      leave: 0,
      unmarked: 0,
      percentage: 0,
      longestAbsentStreak: 1,
      currentAbsentStreak: 1,
    },
  ],
  totals: { present: 0, late: 0, absent: 1, leave: 0, unmarked: 0, percentage: 0 },
};

describe("attendance report CSV", () => {
  it("starts with a BOM, keeps Bangla names, and writes day codes", () => {
    const csv = monthlyReportCsv(report);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"হোসাইন আহমেদ"');
    const studentRow = csv.split("\r\n")[2];
    expect(studentRow).toBe('"1","MUGDA-26-0001","হোসাইন আহমেদ","A","H","1","0","0","1","0","0","0"');
  });

  it("quotes cells and defuses formula-like values", () => {
    expect(csvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell(null)).toBe('""');
  });

  it("formats percentages", () => {
    expect(formatPercentage(92.5)).toBe("92.5%");
    expect(formatPercentage(null)).toBe("—");
  });
});
