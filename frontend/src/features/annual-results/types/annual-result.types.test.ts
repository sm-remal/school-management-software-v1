import { describe, expect, it } from "vitest";
import { type AnnualSheet, annualTable, headingOf, stateOf, termLabel } from "./annual-result.types";

const sheet: AnnualSheet = {
  header: { organizationName: "Org", branchName: "Mugda", branchAddress: "Dhaka" },
  class: { id: "c9", name: "Class 9" },
  academicYear: { id: "y1", name: "2027" },
  terms: [
    { semesterId: "s1", semesterName: "1st", weight: 25, exam: { id: "e1", name: "F1", status: "PUBLISHED" } },
    { semesterId: "s2", semesterName: "2nd", weight: 25, exam: { id: "e2", name: "F2", status: "PUBLISHED" } },
    { semesterId: "s3", semesterName: "Final", weight: 50, exam: { id: "e3", name: "F3", status: "PUBLISHED" } },
  ],
  problems: [],
  status: "DRAFT",
  upToDate: true,
  calculatedAt: "2027-12-20T10:00:00.000Z",
  publishedAt: null,
  scaleName: "Board",
  subjects: [{ id: "ban", name: "Bangla", code: null }],
  summary: { students: 2, passed: 1, failed: 1, absent: 0, promoted: 2, notPromoted: 0 },
  rows: [
    {
      studentId: "a",
      name: "Karim",
      studentNumber: "N-1",
      rollNumber: "1",
      section: { id: "sA", name: "A" },
      subjects: [
        {
          subjectId: "ban",
          isFourth: false,
          terms: [{ percent: 80, absent: false }, { percent: null, absent: true }, null],
          weightedMarks: 70,
          grade: "A",
          gradePoint: 4,
          failed: false,
        },
      ],
      totalMarks: 70,
      gpa: 4,
      grade: "A",
      outcome: "PASSED",
      classRank: 1,
      sectionRank: 1,
      attendancePercent: 92.5,
      attendanceMarks: 5,
      conduct: ["A", null, "B"],
      promotion: { status: "PROMOTED", decision: null },
    },
    {
      studentId: "b",
      name: "Rahim",
      studentNumber: "N-2",
      rollNumber: "2",
      section: { id: "sB", name: "B" },
      subjects: [],
      totalMarks: 20,
      gpa: 0,
      grade: "F",
      outcome: "FAILED",
      classRank: null,
      sectionRank: null,
      attendancePercent: null,
      attendanceMarks: null,
      conduct: [null, null, null],
      promotion: {
        status: "PROMOTED_ON_APPROVAL",
        decision: { reason: "Was ill", decidedByName: "Head", decidedAt: "2027-12-22T10:00:00.000Z" },
      },
    },
  ],
};

describe("annual result helpers", () => {
  it("labels terms and builds the table for a section", () => {
    expect([termLabel({ percent: 80, absent: false }), termLabel({ percent: null, absent: true }), termLabel(null)]).toEqual([
      "80",
      "Abs",
      "—",
    ]);
    const table = annualTable(sheet, "sA");
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]).toEqual([
      "1",
      "Karim (N-1)",
      "A",
      "70 (A)",
      70,
      "4.00",
      "A",
      "PASSED",
      1,
      "Promoted",
      "92.5% (5/5)",
      "A / — / B",
    ]);
    expect(annualTable(sheet, null).rows[1]?.[8]).toBe("—");
    expect(annualTable(sheet, null).rows[1]?.[9]).toBe("Promoted (approved)");
  });

  it("states the sheet and the heading", () => {
    expect(stateOf(sheet)).toBe("ready");
    expect(stateOf({ ...sheet, upToDate: false })).toBe("stale");
    expect(stateOf({ ...sheet, problems: ["x"] })).toBe("blocked");
    expect(stateOf({ ...sheet, status: "PUBLISHED" })).toBe("published");
    expect(headingOf(sheet, "A")[4]).toMatch(/DRAFT/);
  });
});
