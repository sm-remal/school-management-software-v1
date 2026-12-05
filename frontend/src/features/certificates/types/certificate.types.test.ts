import { describe, expect, it } from "vitest";
import { type CertificateSnapshot, certificateHtml, certificateText } from "./certificate.types";

const base: CertificateSnapshot = {
  kind: "STUDENTSHIP",
  documentNo: "STD-2026-0001",
  verificationCode: "ABCD2345",
  issueDate: "2026-12-01",
  organizationName: "School Management System",
  branchName: "Mugda",
  branchAddress: "Dhaka",
  branchPhone: null,
  studentNumber: "MUGDA-25-0001",
  fullName: "Abdullah <Rahman>",
  gender: "MALE",
  fatherName: "Abdur Rahman",
  motherName: "Amina",
  dateOfBirth: "2015-03-01",
  academicYearName: "2026",
  className: "Class 4",
  sectionName: "A",
  rollNumber: "7",
  studyFrom: "2025-01-05",
  studyTo: null,
  conduct: "Good",
  purpose: "a passport",
  exam: null,
};

describe("certificates", () => {
  it("writes a studentship certificate for the current class", () => {
    const [first, second, third] = certificateText(base);
    expect(first).toContain("<b>Abdullah &lt;Rahman&gt;</b>, son of Abdur Rahman and Amina");
    expect(first).toContain("is a regular student of Class 4, section A, roll 7 in the academic year 2026");
    expect(second).toContain("His date of birth");
    expect(second).toContain("are good.");
    expect(third).toBe("This certificate is issued on request for a passport. I wish him every success.");
  });

  it("writes a testimonial for a student who left, with the exam", () => {
    const text = certificateText({
      ...base,
      kind: "TESTIMONIAL",
      gender: "FEMALE",
      studyTo: "2026-06-30",
      purpose: null,
      exam: { name: "Dakhil", board: "Madrasah Board", year: "2026", roll: "12", registrationNo: null, result: "GPA 5.00" },
    }).join(" ");
    expect(text).toContain("daughter of");
    expect(text).toContain("from 5 January 2025 to 30 June 2026");
    expect(text).toContain("She passed the Dakhil examination held in 2026 under the Madrasah Board, roll no. 12, and obtained GPA 5.00.");
    expect(text).toContain("Her conduct and character were good.");
    expect(text).not.toContain("issued on request");
  });

  it("falls back to 'the student' when the gender is not known, and marks duplicates", () => {
    const text = certificateText({ ...base, gender: null, fatherName: null, motherName: null }).join(" ");
    expect(text).toContain("</b>, Student ID");
    expect(text).toContain("The student has been studying here");
    const html = certificateHtml(base, true);
    expect(html).toContain("STUDENTSHIP CERTIFICATE");
    expect(html).toContain("Duplicate copy");
    expect(html).toContain("ABCD2345");
    expect(certificateHtml(base, false)).not.toContain("Duplicate copy");
    expect(certificateHtml(base, false)).not.toContain('class="qr"');
    expect(certificateHtml(base, false, "<svg id=\"qr\"></svg>")).toContain('<div class="qr"><svg id="qr"></svg>');
  });
});
