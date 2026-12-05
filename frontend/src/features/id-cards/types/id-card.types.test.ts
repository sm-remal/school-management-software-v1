import { describe, expect, it } from "vitest";
import { backOrder, idCardsHtml, longDate, type PrintedCard } from "./id-card.types";

const common = {
  isDuplicate: false,
  organizationName: "School Management System",
  branchName: "Mugda",
  branchAddress: "Mugda, Dhaka",
  branchPhone: "0123",
};

const student = (index: number): PrintedCard => ({
  id: `c${index}`,
  holderId: `s${index}`,
  hasPhoto: index === 1,
  printCount: 1,
  snapshot: {
    ...common,
    holderType: "STUDENT",
    cardNo: `IDC-2026-000${index}`,
    studentNumber: `MUGDA-26-000${index}`,
    fullName: `Student <${index}>`,
    fullNameBn: index === 1 ? "আব্দুল্লাহ" : null,
    bloodGroup: "B+",
    academicYearName: "2026",
    className: "Class 4",
    sectionName: "A",
    rollNumber: String(index),
    fatherName: "Karim",
    guardianPhone: "01700000000",
    address: "Mugda",
    validUntil: "2026-12-31",
  },
});

describe("ID card sheets", () => {
  it("reverses each row on the back page and pads short rows", () => {
    expect(backOrder([1, 2, 3, 4])).toEqual([3, 2, 1, null, null, 4]);
  });

  it("writes fronts and backs with escaped text, photo and duplicate mark", () => {
    const cards = [student(1), student(2)];
    const staff: PrintedCard = {
      id: "c9",
      holderId: "e1",
      hasPhoto: false,
      printCount: 1,
      snapshot: {
        ...common,
        isDuplicate: true,
        holderType: "EMPLOYEE",
        cardNo: "IDC-2026-0009",
        employeeNo: "T-1001",
        fullName: "Abdul Hai",
        designationName: "Assistant Teacher",
        departmentName: null,
        phone: null,
        joiningDate: "2020-01-05",
        bloodGroup: "O+",
      },
    };
    const html = idCardsHtml([...cards, staff], "data:image/png;base64,AAA", new Map([["s1", "data:image/webp;base64,BBB"]]));
    expect(html.match(/<section class="sheet">/g)).toHaveLength(2);
    expect(html).toContain("Student &lt;1&gt;");
    expect(html).toContain("আব্দুল্লাহ");
    expect(html).toContain('src="data:image/webp;base64,BBB"');
    expect(html.match(/class="photo empty"/g)).toHaveLength(2);
    expect(html).toContain("Valid until</th><td>31 Dec 2026");
    expect(html).toContain("Staff ID card");
    expect(html).toContain("IDC-2026-0009 · DUPLICATE");
    expect(html).toContain("Joined</th><td>5 Jan 2020");
    expect(html).not.toContain('class="qr"');
    const withQr = idCardsHtml(cards, null, new Map(), new Map([["c2", "<svg id=\"qr-c2\"></svg>"]]));
    expect(withQr.match(/class="qr"/g)).toHaveLength(1);
    expect(withQr).toContain('<svg id="qr-c2">');
  });

  it("formats dates", () => {
    expect(longDate("2026-12-31")).toBe("31 Dec 2026");
    expect(longDate(null)).toBe("");
  });
});
