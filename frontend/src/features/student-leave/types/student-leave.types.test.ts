import { describe, expect, it } from "vitest";
import { describeStudent } from "./student-leave.types";

describe("describeStudent", () => {
  it("shows number, class, section and roll", () => {
    expect(
      describeStudent({
        id: "s",
        studentNumber: "MUGDA-26-0001",
        fullName: "Hossain Ahmed",
        className: "Class 12",
        sectionName: "A",
        rollNumber: "112",
      }),
    ).toBe("MUGDA-26-0001 · Class 12, Section A · Roll 112");
  });

  it("skips missing parts", () => {
    expect(
      describeStudent({
        id: "s",
        studentNumber: "MUGDA-26-0002",
        fullName: "X",
        className: null,
        sectionName: null,
        rollNumber: null,
      }),
    ).toBe("MUGDA-26-0002");
  });
});
