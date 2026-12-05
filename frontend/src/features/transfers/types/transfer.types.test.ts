import { describe, expect, it } from "vitest";
import { longDate, type TcSnapshot, tcHtml } from "./transfer.types";

const tc: TcSnapshot = {
  kind: "TRANSFER",
  documentNo: "TC-2027-0001",
  issueDate: "2027-04-20",
  organizationName: "School Management System",
  branchName: "Mugda",
  branchAddress: "Dhaka",
  branchPhone: null,
  studentNumber: "MUGDA-27-0007",
  admissionNo: "MUGDA-25-0003",
  admissionDate: "2025-01-05",
  fullName: "Abdullah <Rahman>",
  fullNameBn: null,
  fatherName: "Abdur Rahman",
  motherName: null,
  dateOfBirth: "2015-03-01",
  academicYearName: "2027",
  className: "Class 5",
  sectionName: "A",
  rollNumber: "7",
  leavingDate: "2027-05-01",
  reason: "Family moved",
  conduct: "Good",
  toBranchName: "Banasree",
};

describe("transfer certificate", () => {
  it("writes dates in full", () => {
    expect(longDate("2027-03-05")).toBe("5 March 2027");
    expect(longDate(null)).toBe("—");
  });

  it("prints the particulars, escapes text, and marks a duplicate", () => {
    const html = tcHtml(tc, false);
    expect(html).toContain("TRANSFER CERTIFICATE");
    expect(html).toContain("TC-2027-0001");
    expect(html).toContain("Abdullah &lt;Rahman&gt;");
    expect(html).toContain("Class 5, section A, roll 7");
    expect(html).toContain("Banasree branch of School Management System");
    expect(html).not.toContain("Duplicate copy");
    expect(tcHtml(tc, true)).toContain("Duplicate copy");
    expect(tcHtml({ ...tc, kind: "LEAVING", toBranchName: null }, false)).not.toContain("Transferred to");
  });
});
