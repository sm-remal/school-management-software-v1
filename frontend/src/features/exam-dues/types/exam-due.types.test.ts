import { describe, expect, it } from "vitest";
import { meritTable, tabulationTable } from "@/features/results/types/result-report.types";
import { admitCardsHtml, type DuesState, duesLabel, hasDuesMarks, type IssuedCards } from "./exam-due.types";

const clear: DuesState = { due: 0, upToMonth: "2027-06", waiver: null, withheld: false };
const withheld: DuesState = { due: 1500, upToMonth: "2027-06", waiver: null, withheld: true };
const waived: DuesState = {
  due: 200,
  upToMonth: "2027-06",
  waiver: { id: "w1", reason: "Allowed", byName: "Head", at: "2027-06-01T04:00:00.000Z" },
  withheld: false,
};

describe("dues labels", () => {
  it("labels withheld and waived students only", () => {
    expect(duesLabel(clear)).toBe("");
    expect(duesLabel(null)).toBe("");
    expect(duesLabel(withheld)).toBe("Withheld (1,500 taka due)");
    expect(duesLabel(waived)).toBe("Waived");
    expect(hasDuesMarks([{ dues: clear }, {}])).toBe(false);
    expect(hasDuesMarks([{ dues: clear }, { dues: waived }])).toBe(true);
  });

  it("adds a Fees column to result sheets only when someone is marked", () => {
    const row = (studentId: string, dues: DuesState | null) => ({
      studentId,
      name: `Student ${studentId}`,
      studentNumber: `N-${studentId}`,
      rollNumber: studentId,
      sectionId: null,
      section: null,
      subjects: {},
      totalMarks: 500,
      gpa: 5,
      grade: "A+",
      outcome: "PASSED" as const,
      classRank: Number(studentId),
      sectionRank: null,
      dues,
    });
    const tabulation = {
      header: { organizationName: "Org", branchName: "Mugda", branchAddress: null },
      exam: { id: "e1", name: "Final", className: "Class 5", status: "PUBLISHED" as const, publishedAt: null },
      scaleName: null,
      calculated: true,
      grades: [],
      subjects: [],
      sections: [],
      rows: [row("1", clear), row("2", withheld)],
    };
    const sheet = tabulationTable(tabulation, null);
    expect(sheet.columns.at(-1)).toBe("Fees");
    expect(sheet.rows.map((cells) => cells.at(-1))).toEqual([null, "Withheld (1,500 taka due)"]);
    expect(meritTable(tabulation, null).columns.at(-1)).toBe("Fees");
    const none = tabulationTable({ ...tabulation, rows: [row("1", clear)] }, null);
    expect(none.columns).not.toContain("Fees");
  });
});

describe("admit cards", () => {
  it("prints the printed students two to a page with escaped details and the routine", () => {
    const student = (id: string, name: string) => ({
      studentId: id,
      name,
      studentNumber: `N-${id}`,
      rollNumber: id,
      sectionId: "a",
      sectionName: "A",
      hasPhoto: id === "1",
      dues: clear,
      cardNumber: `MUGDA-AC-27-00000${id}`,
    });
    const issued: IssuedCards = {
      header: { organizationName: "Org", branchName: "Mugda", branchCode: "MUGDA", branchAddress: null, branchPhone: "017" },
      exam: {
        id: "e1",
        name: "First semester final",
        status: "SCHEDULED",
        className: "Class 5",
        academicYearName: "2027",
        semesterName: "First semester",
        month: "2027-06",
      },
      routine: [
        { subjectName: "Bangla", subjectCode: "BAN", date: "2027-06-12", startTime: "10:00", endTime: "13:00", room: "101" },
      ],
      students: [],
      counts: { students: 3, clear: 2, waived: 0, withheld: 1, issued: 2 },
      printed: [student("1", "Karim <A>"), student("2", "Rahim")],
      skipped: [],
    };
    const html = admitCardsHtml(issued, "data:image/png;base64,AAA", new Map([["1", "data:image/jpeg;base64,BBB"]]));
    expect(html.match(/<section class="card">/g)).toHaveLength(2);
    expect(html).toContain("Karim &lt;A&gt;");
    expect(html).toContain("MUGDA-AC-27-000001");
    expect(html).toContain("<td>2027-06-12</td><td>Sat</td><td>10:00–13:00</td><td>Bangla (BAN)</td><td>101</td>");
    expect(html).toContain('src="data:image/jpeg;base64,BBB"');
    // Rahim has no photo: an empty photo box.
    expect(html.match(/photo empty/g)).toHaveLength(1);
    expect(html).toContain("<span>Exam controller</span><span>Head of institution</span>");
  });
});
