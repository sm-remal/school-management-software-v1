import { describe, expect, it } from "vitest";
import { entryFrom, rowFormFrom, sameEntry, type SheetStudent, totalOf } from "./marks.types";

const split = { cqFullMarks: 70, mcqFullMarks: 30 };
const form = (cq: string, mcq: string, isAbsent = false, remarks = "") => ({ cq, mcq, isAbsent, remarks });

const row: SheetStudent = {
  studentId: "s1",
  name: "Rafi",
  studentNumber: "S-1",
  rollNumber: "1",
  cqMarks: 50,
  mcqMarks: 20.5,
  totalMarks: 70.5,
  isAbsent: false,
  remarks: null,
  entered: true,
};

describe("marks form", () => {
  it("fills a row from saved marks", () => {
    expect(rowFormFrom(row)).toEqual(form("50", "20.5"));
  });

  it("builds entries and totals", () => {
    const entry = entryFrom("s1", form("50", "20.5"), split);
    expect(entry).toEqual({ studentId: "s1", cqMarks: 50, mcqMarks: 20.5, isAbsent: false, remarks: null });
    expect(totalOf(entry)).toBe(70.5);
    expect(sameEntry(row, entry as never)).toBe(true);
    expect(entryFrom("s1", form("", ""), split)).toEqual({
      studentId: "s1",
      cqMarks: null,
      mcqMarks: null,
      isAbsent: false,
      remarks: null,
    });
    expect(entryFrom("s1", form("9", "9", true, " ill "), split)).toEqual({
      studentId: "s1",
      cqMarks: null,
      mcqMarks: null,
      isAbsent: true,
      remarks: "ill",
    });
    expect(entryFrom("s1", form("80", ""), { cqFullMarks: 100, mcqFullMarks: null })).toMatchObject({ cqMarks: 80 });
  });

  it("reports typing mistakes", () => {
    expect(entryFrom("s1", form("71", "1"), split)).toBe("CQ: at most 70");
    expect(entryFrom("s1", form("50", "31"), split)).toBe("MCQ: at most 30");
    expect(entryFrom("s1", form("5x", "1"), split)).toMatch(/CQ: use a number/);
    expect(entryFrom("s1", form("50", ""), split)).toBe("Enter the MCQ marks too");
    expect(entryFrom("s1", form("", "10"), split)).toBe("Enter the CQ marks too");
    expect(entryFrom("s1", form("50", "5"), { cqFullMarks: 100, mcqFullMarks: null })).toBe(
      "This subject has no MCQ part",
    );
    expect(totalOf("bad")).toBeNull();
  });
});
