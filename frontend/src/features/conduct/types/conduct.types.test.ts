import { describe, expect, it } from "vitest";
import { type ConductSheetRow, entryFrom, formFrom, sameEntry } from "./conduct.types";

const row: ConductSheetRow = {
  studentId: "s1",
  name: "Karim",
  studentNumber: "N-1",
  rollNumber: "1",
  grade: "B",
  remarks: null,
  enteredByName: null,
  updatedAt: null,
};

describe("conduct form", () => {
  it("fills the form and builds entries", () => {
    const form = formFrom(row);
    expect(form).toEqual({ grade: "B", remarks: "" });
    const same = entryFrom("s1", form);
    expect(typeof same !== "string" && sameEntry(row, same)).toBe(true);
    expect(entryFrom("s1", { grade: "A", remarks: " Polite " })).toEqual({
      studentId: "s1",
      grade: "A",
      remarks: "Polite",
    });
    expect(entryFrom("s1", { grade: "", remarks: "" })).toEqual({ studentId: "s1", grade: null, remarks: null });
  });

  it("refuses a remark without a grade", () => {
    expect(entryFrom("s1", { grade: "", remarks: "Late often" })).toMatch(/grade/);
  });
});
