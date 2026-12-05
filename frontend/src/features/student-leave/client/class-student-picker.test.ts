import { describe, expect, it } from "vitest";
import type { PickerSection } from "../types/student-leave.types";
import { classesOf, sectionsOf, studentLabel, yearsOf } from "./class-student-picker";

const section = (overrides: Partial<PickerSection>): PickerSection => ({
  id: "s",
  name: "A",
  classId: "c1",
  className: "Class 1",
  academicYearId: "y26",
  academicYearName: "2026",
  isCurrentYear: true,
  ...overrides,
});

const sections: PickerSection[] = [
  section({ id: "old-a", academicYearId: "y25", academicYearName: "2025", isCurrentYear: false }),
  section({ id: "c1-a" }),
  section({ id: "c1-b", name: "B" }),
  section({ id: "c2-a", classId: "c2", className: "Class 2" }),
];

describe("class student picker helpers", () => {
  it("puts the current year first", () => {
    expect(yearsOf(sections)).toEqual([
      { id: "y26", label: "2026 (Current)" },
      { id: "y25", label: "2025" },
    ]);
  });

  it("lists distinct classes of the year in server order", () => {
    expect(classesOf(sections, "y26")).toEqual([
      { id: "c1", label: "Class 1" },
      { id: "c2", label: "Class 2" },
    ]);
  });

  it("lists the sections of a class in the year", () => {
    expect(sectionsOf(sections, "y26", "c1").map((option) => option.id)).toEqual(["c1-a", "c1-b"]);
    expect(sectionsOf(sections, "y25", "c1").map((option) => option.id)).toEqual(["old-a"]);
  });

  it("labels students with roll first", () => {
    const base = { id: "x", fullName: "Hossain Ahmed", studentNumber: "MUGDA-26-0001", className: null, sectionName: null };
    expect(studentLabel({ ...base, rollNumber: "112" })).toBe("Roll 112 — Hossain Ahmed (MUGDA-26-0001)");
    expect(studentLabel({ ...base, rollNumber: null })).toBe("Hossain Ahmed (MUGDA-26-0001)");
  });
});
