import { describe, expect, it } from "vitest";
import { markSheetCsv, markSheetFileName, markSheetHtml, sheetStats } from "./mark-sheet.print";
import type { MarkSheet } from "./marks.types";

const sheet = (overrides: Partial<MarkSheet> = {}): MarkSheet => ({
  section: { id: "sec", name: "A", classTeacherName: "Rahim" },
  subject: { id: "sub", name: "English <1st>", code: "ENG-101", role: "FOURTH" },
  examDate: "2026-12-10",
  students: 3,
  entered: 3,
  absent: 1,
  status: "DRAFT",
  canEnter: true,
  canLock: false,
  canUnlock: false,
  exam: { id: "x", name: "1st Tutorial", status: "ONGOING", className: "Class 5" },
  cqFullMarks: 70,
  mcqFullMarks: 30,
  fullMarks: 100,
  passMarks: 33,
  closedReason: null,
  enteredByName: "Karim",
  verifiedByName: null,
  lockedAt: null,
  rows: [
    { studentId: "s1", name: "Abdullah", studentNumber: "M-1", rollNumber: "1", cqMarks: 60, mcqMarks: 25.5, totalMarks: 85.5, isAbsent: false, remarks: null, entered: true },
    { studentId: "s2", name: "=SUM(A1)", studentNumber: "M-2", rollNumber: "2", cqMarks: 40, mcqMarks: 20, totalMarks: 60, isAbsent: false, remarks: "Late, then fine", entered: true },
    { studentId: "s3", name: "Bilal", studentNumber: "M-3", rollNumber: "3", cqMarks: null, mcqMarks: null, totalMarks: null, isAbsent: true, remarks: null, entered: true },
  ],
  ...overrides,
});

const header = { organizationName: "School Management System", logo: null };

describe("mark sheet print", () => {
  it("counts students, absences, highest and average of those who sat", () => {
    expect(sheetStats(sheet())).toEqual({ students: 3, entered: 3, absent: 1, highest: 85.5, average: 72.75 });
    expect(sheetStats(sheet({ rows: [] })).average).toBeNull();
  });

  it("prints the marks with a draft warning, absence and signatures", () => {
    const html = markSheetHtml(sheet(), header, "Mugda Campus", "2 Dec 2026");
    expect(html).toContain("DRAFT — marks not final");
    expect(html).toContain("English &lt;1st&gt; (ENG-101), 4th subject");
    expect(html).toContain("CQ 70 + MCQ 30 = 100");
    expect(html).toContain('<td class="c">25.5</td><td class="c b">85.5</td>');
    expect(html).toContain('<td class="c abs" colspan="3">Absent</td>');
    expect(html).toContain("Subject teacher<br>Karim");
    expect(html).toContain("Class teacher<br>Rahim");
    expect(html).toContain("average: <b>72.75</b>");
    const locked = markSheetHtml(
      sheet({ status: "LOCKED", verifiedByName: "Rahim", lockedAt: "2026-12-11T05:00:00.000Z", mcqFullMarks: null }),
      header,
      "Mugda Campus",
      "2 Dec 2026",
    );
    expect(locked).toContain("Locked by Rahim on 2026-12-11");
    expect(locked).not.toContain("MCQ (");
  });

  it("writes a safe CSV and file name", () => {
    const lines = markSheetCsv(sheet()).split("\r\n");
    expect(lines[0]).toBe("﻿Roll,Student ID,Name,CQ (70),MCQ (30),Total (100),Absent,Remarks");
    expect(lines[1]).toBe("1,M-1,Abdullah,60,25.5,85.5,,");
    expect(lines[2]).toBe(`2,M-2,'=SUM(A1),40,20,60,,"Late, then fine"`);
    expect(lines[3]).toBe("3,M-3,Bilal,,,,Yes,");
    expect(markSheetFileName(sheet())).toBe("marks-1st_Tutorial-Class_5-A-ENG-101.csv");
  });
});
