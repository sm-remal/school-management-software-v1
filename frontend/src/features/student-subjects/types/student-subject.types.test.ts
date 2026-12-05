import { describe, expect, it } from "vitest";
import { type ChoiceStudent, changedStudents, choicesOf, gridFrom, rowProblem } from "./student-subject.types";

const student = (id: string, choices: ChoiceStudent["choices"]): ChoiceStudent => ({
  enrollmentId: id,
  studentId: `s-${id}`,
  name: id,
  studentNumber: id,
  rollNumber: null,
  choices,
  markedClassSubjectIds: [],
});

describe("subject choice grid", () => {
  it("turns saved choices into a grid and back", () => {
    const grid = gridFrom([student("e1", [{ classSubjectId: "hm", role: "FOURTH" }])]);
    expect(grid).toEqual({ e1: { hm: "FOURTH" } });
    expect(choicesOf({ hm: "FOURTH", bio: "", agri: "OPTIONAL" })).toEqual([
      { classSubjectId: "agri", role: "OPTIONAL" },
      { classSubjectId: "hm", role: "FOURTH" },
    ]);
  });

  it("sends only the students that changed", () => {
    const students = [
      student("e1", [{ classSubjectId: "hm", role: "FOURTH" }]),
      student("e2", []),
    ];
    const grid = { e1: { hm: "FOURTH" as const }, e2: { bio: "OPTIONAL" as const } };
    expect(changedStudents(students, grid)).toEqual([
      { enrollmentId: "e2", choices: [{ classSubjectId: "bio", role: "OPTIONAL" }] },
    ]);
    expect(changedStudents(students, gridFrom(students))).toEqual([]);
  });

  it("flags two 4th subjects", () => {
    expect(rowProblem({ hm: "FOURTH", agri: "FOURTH" })).toBe("Only one 4th subject");
    expect(rowProblem({ hm: "FOURTH", bio: "OPTIONAL" })).toBeNull();
    expect(rowProblem(undefined)).toBeNull();
  });
});
