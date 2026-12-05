import { describe, expect, it } from "vitest";
import type { AttendanceSheet } from "../types/attendance.types";
import { countDraft, initialDraft } from "./attendance-sheet";

const sheet = (records: (string | null)[]): AttendanceSheet => ({
  date: "2026-11-16",
  section: { id: "s1", name: "A", className: "Two", academicYear: "2026" },
  holiday: { isHoliday: false, reasons: [] },
  isFuture: false,
  students: records.map((status, index) => ({
    studentId: `st-${index}`,
    enrollmentId: `e-${index}`,
    studentNumber: `MUGDA-26-000${index}`,
    fullName: `Student ${index}`,
    rollNumber: String(index + 1),
    approvedLeave: null,
    record: status
      ? { status, remarks: status === "ABSENT" ? "Fever" : null, holidayOverride: false, recordedByName: null, recordedAt: "2026-11-16T08:00:00Z" }
      : null,
  })),
  summary: { present: 0, absent: 0, late: 0, leave: 0, unmarked: 0, total: records.length },
});

describe("attendance draft", () => {
  it("starts new students as present and keeps saved records", () => {
    const draft = initialDraft(sheet([null, "ABSENT", "LATE"]));
    expect(draft["st-0"]).toEqual({ status: "PRESENT", remarks: "" });
    expect(draft["st-1"]).toEqual({ status: "ABSENT", remarks: "Fever" });
    expect(countDraft(draft)).toEqual({ PRESENT: 1, ABSENT: 1, LATE: 1, LEAVE: 0 });
  });

  it("starts a student on approved leave as Leave unless a record exists", () => {
    const base = sheet([null, "PRESENT"]);
    const onLeave = {
      ...base,
      students: base.students.map((student) => ({ ...student, approvedLeave: { requestId: "r", reason: "Fever" } })),
    };
    const draft = initialDraft(onLeave);
    expect(draft["st-0"]?.status).toBe("LEAVE");
    expect(draft["st-1"]?.status).toBe("PRESENT");
  });

  it("treats an unknown saved status (half day) as present in the editor", () => {
    expect(initialDraft(sheet(["HALF_DAY"]))["st-0"]?.status).toBe("PRESENT");
  });
});
