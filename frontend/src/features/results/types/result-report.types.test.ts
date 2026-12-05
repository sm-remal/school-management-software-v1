import { describe, expect, it } from "vitest";
import {
  csvCell,
  headingLines,
  meritTable,
  reportCsv,
  reportFileName,
  reportHtml,
  summaryTables,
  type Tabulation,
  type TabulationRow,
  tabulationTable,
} from "./result-report.types";

const cell = (total: number | null, grade: string | null, gradePoint: number | null, extra = {}) => ({
  cqMarks: total,
  mcqMarks: null,
  totalMarks: total,
  grade,
  gradePoint,
  isAbsent: false,
  isFourth: false,
  ...extra,
});

const row = (id: string, overrides: Partial<TabulationRow>): TabulationRow => ({
  studentId: id,
  name: id,
  studentNumber: `S-${id}`,
  rollNumber: id,
  sectionId: "A",
  section: "A",
  subjects: {},
  totalMarks: null,
  gpa: null,
  grade: null,
  outcome: null,
  classRank: null,
  sectionRank: null,
  ...overrides,
});

const tabulation: Tabulation = {
  header: { organizationName: "School Management System", branchName: "Mugda Campus", branchAddress: "Dhaka" },
  exam: { id: "x", name: "Half-yearly", className: "Class 9", status: "PUBLISHED", publishedAt: "2027-06-10T10:00:00.000Z" },
  scaleName: "Board",
  calculated: true,
  grades: ["A+", "A", "F"],
  subjects: [
    { id: "ban", name: "Bangla", code: "BAN", cqFullMarks: 70, mcqFullMarks: 30, fullMarks: 100, passMarks: 33 },
    { id: "hm", name: "Higher Math", code: null, cqFullMarks: 100, mcqFullMarks: null, fullMarks: 100, passMarks: 33 },
  ],
  sections: [
    { id: "A", name: "A" },
    { id: "B", name: "B" },
  ],
  rows: [
    row("1", {
      subjects: { ban: { ...cell(85, "A+", 5), cqMarks: 60, mcqMarks: 25 }, hm: cell(90, "A+", 5, { isFourth: true }) },
      totalMarks: 175,
      gpa: 5,
      grade: "A+",
      outcome: "PASSED",
      classRank: 2,
      sectionRank: 1,
    }),
    row("2", {
      sectionId: "B",
      section: "B",
      subjects: { ban: { ...cell(null, "F", 0), isAbsent: true, cqMarks: null } },
      totalMarks: 0,
      gpa: 0,
      grade: "F",
      outcome: "FAILED",
    }),
    row("3", {
      sectionId: "B",
      section: "B",
      subjects: { ban: { ...cell(95, "A+", 5), cqMarks: 66, mcqMarks: 29 } },
      totalMarks: 95,
      gpa: 5,
      grade: "A+",
      outcome: "PASSED",
      classRank: 1,
      sectionRank: 1,
    }),
  ],
};

describe("tabulation sheet", () => {
  it("has CQ, MCQ, total, grade and GP per subject", () => {
    const table = tabulationTable(tabulation, null);
    expect(table.columns.slice(4, 12)).toEqual([
      "BAN CQ",
      "BAN MCQ",
      "BAN Total",
      "BAN Grade",
      "BAN GP",
      "Higher Math CQ",
      "Higher Math Total",
      "Higher Math Grade",
    ]);
    expect(table.rows[0]).toEqual([
      "1", "1", "S-1", "A", 60, 25, 85, "A+", "5.00", 90, 90, "A+*", "5.00", 175, "5.00", "A+", "Passed", 2, 1,
    ]);
    expect(table.rows[1]?.slice(4, 9)).toEqual(["Abs", "Abs", "Abs", "F", "0.00"]);
    expect(table.rows[1]?.slice(9, 13)).toEqual([null, null, null, null]);
    expect(table.note).toMatch(/4th subject/);
    expect(tabulationTable(tabulation, "B").rows).toHaveLength(2);
  });
});

describe("merit list", () => {
  it("lists passed students by class merit, or by section merit for one section", () => {
    expect(meritTable(tabulation, null).rows.map((entry) => [entry[0], entry[2]])).toEqual([
      [1, "3"],
      [2, "1"],
    ]);
    expect(meritTable(tabulation, "A").rows.map((entry) => [entry[0], entry[2]])).toEqual([[1, "1"]]);
    expect(meritTable(tabulation, "A").title).toMatch(/section merit/);
  });
});

describe("summary", () => {
  it("counts pass and fail per section, grades and subjects", () => {
    const [overview, grades, subjects] = summaryTables(tabulation, null);
    expect(overview?.rows).toEqual([
      ["A", 1, 1, 0, 0, "100.0%"],
      ["B", 2, 1, 1, 0, "50.0%"],
      ["Whole class", 3, 2, 1, 0, "66.7%"],
    ]);
    expect(grades?.rows).toEqual([
      ["A+", 2, "66.7%"],
      ["A", 0, "0.0%"],
      ["F", 1, "33.3%"],
    ]);
    expect(subjects?.rows[0]).toEqual(["Bangla", 100, 33, 2, 1, 2, 1, 2, 95, "90.00"]);
    expect(subjects?.rows[1]).toEqual(["Higher Math", 100, 33, 1, 0, 1, 0, 1, 90, "90.00"]);
    expect(summaryTables(tabulation, "A")[0]?.rows).toEqual([["A", 1, 1, 0, 0, "100.0%"]]);
  });
});

describe("export", () => {
  it("writes heading lines, a safe CSV and printable HTML", () => {
    const heading = headingLines("merit", tabulation, "A");
    expect(heading).toEqual([
      "School Management System",
      "Mugda Campus, Dhaka",
      "Merit list — Half-yearly",
      "Class: Class 9 · Section: A · Grading: Board",
      "Published on 2027-06-10",
    ]);
    expect(headingLines("merit", { ...tabulation, exam: { ...tabulation.exam, status: "SCHEDULED" } }, null)[4]).toMatch(
      /DRAFT/,
    );
    expect(csvCell("=SUM(A1)")).toBe(`"'=SUM(A1)"`);
    expect(csvCell('say "hi"')).toBe(`"say ""hi"""`);
    expect(csvCell(" =HYPERLINK(1)")).toBe(`"' =HYPERLINK(1)"`);
    expect(csvCell("＝1+1")).toBe(`"'＝1+1"`);
    expect(csvCell("-")).toBe(`"'-"`);
    expect(csvCell("Rahim Uddin")).toBe(`"Rahim Uddin"`);
    expect(csvCell(-5)).toBe(`"'-5"`);
    const csv = reportCsv(heading, [meritTable(tabulation, "A")]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain(`"1","1","1","S-1","A","175","5.00","A+"`);
    const html = reportHtml(heading, [{ title: "T", columns: ["<b>"], rows: [["a & b"]] }]);
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain("a &amp; b");
    expect(html).toContain("Head of institution");
    expect(reportFileName("tabulation", tabulation, null)).toBe("tabulation-Class_9-all-Half-yearly.csv");
  });
});
