import { describe, expect, it } from "vitest";
import {
  canDeleteExam,
  canEditExam,
  dateRangeLabel,
  nextSemesterSequence,
  type Semester,
  statusActions,
} from "./exam.types";

const semester = (sequence: number): Semester => ({
  id: `s${sequence}`,
  branchId: "b",
  academicYearId: "y",
  name: `Semester ${sequence}`,
  sequence,
  startDate: null,
  endDate: null,
  examCount: 0,
});

describe("exam helpers", () => {
  it("offers only the status moves the server allows", () => {
    expect(statusActions("DRAFT").map((action) => action.to)).toEqual(["SCHEDULED", "CANCELLED"]);
    expect(statusActions("SCHEDULED").map((action) => action.to)).toEqual(["DRAFT", "CANCELLED"]);
    expect(statusActions("CANCELLED").map((action) => action.to)).toEqual(["DRAFT"]);
    expect(statusActions("PUBLISHED")).toEqual([]);
  });

  it("allows editing drafts and scheduled exams, and deleting drafts and cancelled exams", () => {
    expect(canEditExam("SCHEDULED")).toBe(true);
    expect(canEditExam("CANCELLED")).toBe(false);
    expect(canDeleteExam("CANCELLED")).toBe(true);
    expect(canDeleteExam("SCHEDULED")).toBe(false);
  });

  it("describes a date range", () => {
    expect(dateRangeLabel(null, null)).toBe("Dates not set");
    expect(dateRangeLabel("2027-02-10", "2027-02-10")).toBe("2027-02-10");
    expect(dateRangeLabel("2027-02-10", "2027-02-15")).toBe("2027-02-10 to 2027-02-15");
    expect(dateRangeLabel("2027-02-10", null)).toBe("From 2027-02-10");
  });

  it("suggests the next semester number", () => {
    expect(nextSemesterSequence([])).toBe(1);
    expect(nextSemesterSequence([semester(1), semester(3)])).toBe(4);
  });
});
