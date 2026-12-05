import { describe, expect, it } from "vitest";
import { reportCsv } from "@/features/results/types/result-report.types";
import { type AgingReport, agingReport } from "./fee-report.types";

const amounts = (notDue: number, days1to30: number, days31to60: number, days61to90: number, over90: number) => ({
  notDue,
  days1to30,
  days31to60,
  days61to90,
  over90,
});

const report: AgingReport = {
  branch: { id: "b1", name: "Mugda Campus", code: "MUGDA", organizationName: "School Management System" },
  today: "2026-12-02",
  sort: "oldest",
  rows: [
    {
      studentId: "s2",
      name: "Bilal",
      studentNumber: "M-2",
      className: "Class 5",
      sectionName: "A",
      rollNumber: "1",
      guardianName: "Karim",
      guardianPhone: "01700000000",
      amounts: amounts(0, 0, 0, 300, 200.5),
      total: 500.5,
      oldestDays: 175,
    },
    {
      studentId: "s1",
      name: "Abdullah",
      studentNumber: "M-1",
      className: null,
      sectionName: null,
      rollNumber: null,
      guardianName: null,
      guardianPhone: null,
      amounts: amounts(500, 0, 0, 0, 0),
      total: 500,
      oldestDays: null,
    },
  ],
  byClass: [
    { className: "Class 5", students: 1, amounts: amounts(0, 0, 0, 300, 200.5), total: 500.5 },
    { className: "No class", students: 1, amounts: amounts(500, 0, 0, 0, 0), total: 500 },
  ],
  totals: { students: 2, amounts: amounts(500, 0, 0, 300, 200.5), total: 1000.5 },
};

describe("dues by age report", () => {
  it("builds the class and student tables with the five age bands", () => {
    const printable = agingReport(report);
    expect(printable.heading).toEqual([
      "School Management System",
      "Mugda Campus",
      "Fee dues by age",
      "As on 2026-12-02 · oldest dues first",
    ]);
    const [byClass, students] = printable.tables;
    expect(byClass?.columns).toEqual([
      "Class",
      "Students",
      "Not due yet",
      "1–30 days",
      "31–60 days",
      "61–90 days",
      "Over 90 days",
      "Total",
    ]);
    expect(byClass?.rows.at(-1)).toEqual(["Total", 2, "500", "0", "0", "300", "200.5", "1,000.5"]);
    expect(students?.rows[0]).toEqual(["Class 5", "A", "1", "Bilal", "M-2", "01700000000", "", "", "", "300", "200.5", "500.5", 175]);
    expect(students?.rows[1]?.slice(0, 1)).toEqual(["No class"]);
    expect(students?.rows[1]?.at(-1)).toBe("—");
    expect(printable.fileName).toBe("dues-by-age-MUGDA-2026-12-02.csv");
    expect(reportCsv(printable.heading, printable.tables)).toContain("Over 90 days");
  });
});
