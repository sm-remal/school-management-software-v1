import { describe, expect, it } from "vitest";
import { ordinal, positionText, promotionText, type ReportCards, reportCardHtml } from "./report-card.types";

const data: ReportCards = {
  header: {
    organizationName: "Org <School>",
    branchName: "Mugda",
    branchAddress: "Dhaka",
    phone: "01700000000",
    email: null,
  },
  class: { id: "c9", name: "Class 9" },
  academicYear: { id: "y1", name: "2027" },
  terms: [
    { semesterName: "1st", weight: 25, examName: "F1" },
    { semesterName: "2nd", weight: 25, examName: "F2" },
    { semesterName: "Final", weight: 50, examName: "F3" },
  ],
  publishedAt: "2027-12-21T10:00:00.000Z",
  scaleName: "Board",
  bands: [
    { grade: "A+", minPercent: 80, maxPercent: 100, gradePoint: 5 },
    { grade: "F", minPercent: 0, maxPercent: 32.99, gradePoint: 0 },
  ],
  subjects: [{ id: "ban", name: "Bangla", code: "101" }],
  withheld: [],
  cards: [
    {
      studentId: "a",
      name: "Karim",
      studentNumber: "N-1",
      rollNumber: "1",
      section: { id: "sA", name: "A", classTeacherName: "Teacher A" },
      fatherName: "Father",
      motherName: null,
      dateOfBirth: "2012-05-01",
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
      outcome: "FAILED",
      classRank: null,
      sectionRank: null,
      classStudents: 45,
      sectionStudents: 20,
      attendancePercent: 92.5,
      attendanceMarks: 5,
      conduct: [{ grade: "A", remarks: "Polite" }, { grade: null, remarks: null }, { grade: "B", remarks: null }],
      promotion: {
        status: "PROMOTED_ON_APPROVAL",
        decision: { reason: "Was ill", decidedByName: "Head", decidedAt: "2027-12-22T10:00:00.000Z" },
      },
    },
  ],
};

describe("report card helpers", () => {
  it("writes merit positions", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "101st",
      "111th",
    ]);
    expect(positionText(3, 45)).toBe("3rd of 45");
    expect(positionText(null, 45)).toBe("—");
  });

  it("explains an approved promotion", () => {
    expect(promotionText(data.cards[0] as ReportCards["cards"][number])).toBe(
      "Promoted (approved) — allowed by the head of institution: Was ill",
    );
  });

  it("prints one escaped A4 card per student with the logo and three signatures", () => {
    const html = reportCardHtml(data, "data:image/png;base64,AAAA");
    expect(html).toContain("size: A4 portrait");
    expect(html.match(/<section class="card">/g)).toHaveLength(1);
    expect(html).toContain("Org &lt;School&gt;");
    expect(html).toContain('src="data:image/png;base64,AAAA"');
    expect(html).toContain("Phone: 01700000000");
    expect(html).toContain("Annual Report Card — 2027");
    expect(html).toContain('<td class="num">80</td>');
    expect(html).toContain('<td class="num">Abs</td>');
    expect(html).toContain("<strong>Failed</strong>");
    expect(html).toContain("A — Excellent");
    expect(html).toContain("Polite");
    expect(html).toContain("92.5% (5 out of 5)");
    expect(html).toContain("Class teacher<br><small>Teacher A</small>");
    expect(html).toContain("Exam controller");
    expect(html).toContain("Head of institution");
    expect(reportCardHtml(data, null)).not.toContain("<img");
  });
});
