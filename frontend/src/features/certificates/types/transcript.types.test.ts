import { describe, expect, it } from "vitest";
import { type CertificateSnapshot, certificateHtml } from "./certificate.types";
import { ordinal } from "./transcript.types";

const transcript: CertificateSnapshot = {
  kind: "TRANSCRIPT",
  documentNo: "TRN-2026-0001",
  verificationCode: "ABCD2345",
  issueDate: "2026-12-01",
  organizationName: "School Management System",
  branchName: "Mugda",
  branchAddress: null,
  branchPhone: null,
  studentNumber: "MUGDA-25-0001",
  fullName: "Abdullah <Rahman>",
  fullNameBn: "আব্দুল্লাহ",
  gender: "MALE",
  fatherName: "Abdur Rahman",
  motherName: null,
  dateOfBirth: "2015-03-01",
  academicYearName: "2026",
  className: "Class 4",
  sectionName: "A",
  rollNumber: "7",
  studyFrom: "2025-01-05",
  studyTo: null,
  conduct: "Good",
  purpose: null,
  exam: null,
  transcript: {
    years: [
      {
        academicYearName: "2025",
        className: "Class 3",
        sectionName: "A",
        rollNumber: "4",
        totalMarks: 171.5,
        gpa: 4.75,
        grade: "A",
        outcome: "PASSED",
        classRank: 2,
        classStudents: 45,
        subjects: [
          { name: "English", code: "ENG", isFourth: false, weightedMarks: 91.5, grade: "A+", gradePoint: 5, failed: false },
          { name: "Arabic", code: "ARB", isFourth: true, weightedMarks: 20, grade: "F", gradePoint: 0, failed: true },
        ],
      },
    ],
    bands: [{ grade: "A+", minPercent: 80, maxPercent: 100, gradePoint: 5 }],
  },
};

describe("transcript page", () => {
  it("writes one block per year with merit, the scale and three signatures", () => {
    const html = certificateHtml(transcript, true, "<svg id=\"qr\"></svg>");
    expect(html).toContain("ACADEMIC TRANSCRIPT");
    expect(html).toContain("Duplicate copy");
    expect(html).toContain("Abdullah &lt;Rahman&gt; (আব্দুল্লাহ)");
    expect(html).toContain("Academic year 2025 · Class 3, section A, roll 4");
    expect(html).toContain("<td class=\"num\">91.50</td>");
    expect(html).toContain("Arabic <i>(4th subject)</i>");
    expect(html).toContain('<tr class="failed">');
    expect(html).toContain("GPA <b>4.75</b>");
    expect(html).toContain("Class merit <b>2nd of 45</b>");
    expect(html).toContain("<th>80–100</th>");
    expect(html).toContain("<span>Exam controller</span>");
    expect(html).toContain('<div class="qr"><svg id="qr"></svg>');
    expect(html).toContain("Scan to check this transcript.");
  });

  it("writes ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "103rd",
      "111th",
    ]);
  });
});
