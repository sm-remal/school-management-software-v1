import { describe, expect, it } from "vitest";
import { monthLabel, registerHtml } from "./attendance-register.print";
import type { MonthlyReport } from "./attendance-report.types";

const report: MonthlyReport = {
  section: { id: "s", name: "A", className: "Class <12>", academicYear: "2026" },
  month: "2026-12",
  from: "2026-12-01",
  to: "2026-12-03",
  days: [
    { date: "2026-12-01", weekday: 2, isSchoolDay: true, holiday: null },
    { date: "2026-12-02", weekday: 3, isSchoolDay: true, holiday: null },
    { date: "2026-12-03", weekday: 4, isSchoolDay: false, holiday: "Victory day" },
  ],
  schoolDays: 2,
  students: [
    {
      studentId: "st",
      studentNumber: "M-1",
      fullName: "হোসাইন আহমেদ",
      rollNumber: "7",
      marks: ["PRESENT", "ABSENT", "HOLIDAY"],
      schoolDays: 2,
      present: 1,
      late: 0,
      absent: 1,
      leave: 0,
      unmarked: 0,
      percentage: 50,
      longestAbsentStreak: 1,
      currentAbsentStreak: 1,
    },
    {
      studentId: "st2",
      studentNumber: "M-2",
      fullName: "Bilal",
      rollNumber: "8",
      marks: ["NOT_ENROLLED", "UNMARKED", "HOLIDAY"],
      schoolDays: 1,
      present: 0,
      late: 0,
      absent: 0,
      leave: 0,
      unmarked: 1,
      percentage: null,
      longestAbsentStreak: 0,
      currentAbsentStreak: 0,
    },
  ],
  totals: { present: 1, late: 0, absent: 1, leave: 0, unmarked: 1, percentage: 50 },
};

describe("attendance register print", () => {
  it("names the month", () => {
    expect(monthLabel("2026-12")).toBe("December 2026");
  });

  it("prints the grid with day heads, marks, totals, holidays and signatures", () => {
    const html = registerHtml(report, { organizationName: "School Management System", logo: "data:image/png;base64,AA" }, "Mugda Campus", "2 Dec 2026");
    expect(html).toContain("size: A4 landscape");
    expect(html).toContain('<img alt="" src="data:image/png;base64,AA">');
    expect(html).toContain("Class &lt;12&gt;");
    expect(html).toContain("<b>December 2026</b> · 2 school day(s) · 2 student(s)");
    expect(html).toContain('<th class="d">1<br><span>T</span></th>');
    expect(html).toContain('<th class="d h" title="Victory day">3<br><span>T</span></th>');
    expect(html).toContain('<td class="n">হোসাইন আহমেদ</td><td>P</td><td class="a">A</td><td class="h"></td>');
    expect(html).toContain('<td class="ne">—</td><td>·</td>');
    expect(html).toContain('<td class="t">50%</td>');
    expect(html).toContain("<b>1 mark(s) not entered.</b>");
    expect(html).toContain("Holidays: Victory day: 3 Dec");
    expect(html).toContain("<span>Class teacher</span><span>Head of institution</span>");
  });
});
