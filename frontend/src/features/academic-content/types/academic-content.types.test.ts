import { describe, expect, it } from "vitest";
import {
  allowedClasses,
  allowedNoteClasses,
  allowedNoteSubjects,
  allowedSections,
  allowedSubjects,
  type ContentOptions,
  describeAvailability,
  formatSize,
  isWebLink,
} from "./academic-content.types";

const options = (overrides: Partial<ContentOptions> = {}): ContentOptions => ({
  years: [{ id: "y26", name: "2026", isCurrent: true }],
  classes: [
    { id: "c11", name: "Class 11" },
    { id: "c12", name: "Class 12" },
  ],
  subjects: [
    { id: "math", name: "Mathematics", code: "MATH" },
    { id: "eng", name: "English", code: "ENG" },
    { id: "bio", name: "Biology", code: "BIO" },
  ],
  classSubjects: [
    { academicYearId: "y26", classId: "c12", subjectId: "math" },
    { academicYearId: "y26", classId: "c12", subjectId: "eng" },
  ],
  sections: [
    { id: "a12", name: "A", classId: "c12", academicYearId: "y26" },
    { id: "b12", name: "B", classId: "c12", academicYearId: "y26" },
    { id: "a11", name: "A", classId: "c11", academicYearId: "y26" },
  ],
  canManage: false,
  myAssignments: [{ academicYearId: "y26", classId: "c12", subjectId: "math", sectionId: "a12" }],
  ...overrides,
});

describe("syllabus pickers", () => {
  it("limits a teacher to the classes and subjects they teach", () => {
    expect(allowedClasses(options(), "y26").map((item) => item.id)).toEqual(["c12"]);
    expect(allowedSubjects(options(), "y26", "c12").map((item) => item.id)).toEqual(["math"]);
  });

  it("gives managers every class and the class's configured subjects", () => {
    const manager = options({ canManage: true });
    expect(allowedClasses(manager, "y26")).toHaveLength(2);
    expect(allowedSubjects(manager, "y26", "c12").map((item) => item.id)).toEqual(["math", "eng"]);
  });

  it("falls back to all subjects when a class has none configured", () => {
    expect(allowedSubjects(options({ canManage: true }), "y26", "c11")).toHaveLength(3);
  });

  it("formats sizes", () => {
    expect(formatSize(2_500_000)).toBe("2.5 MB");
    expect(formatSize(340_000)).toBe("340 KB");
    expect(formatSize(10)).toBe("1 KB");
  });
});

describe("class note pickers", () => {
  it("limits a teacher to their exact sections and subjects", () => {
    expect(allowedNoteClasses(options(), "y26").map((item) => item.id)).toEqual(["c12"]);
    expect(allowedSections(options(), "y26", "c12").map((item) => item.id)).toEqual(["a12"]);
    expect(allowedNoteSubjects(options(), "y26", "c12", "a12").map((item) => item.id)).toEqual(["math"]);
    expect(allowedNoteSubjects(options(), "y26", "c12", "b12")).toEqual([]);
  });

  it("gives managers every section", () => {
    expect(allowedSections(options({ canManage: true }), "y26", "c12")).toHaveLength(2);
  });

  it("accepts only web links and describes availability", () => {
    expect(isWebLink("https://youtu.be/x")).toBe(true);
    expect(isWebLink("javascript:alert(1)")).toBe(false);
    expect(describeAvailability("2026-11-20", null)).toBe("From 2026-11-20");
    expect(describeAvailability(null, null)).toBe("Always");
  });
});
