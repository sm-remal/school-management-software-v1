import { describe, expect, it } from "vitest";
import { absenceLabel, dhakaToday, teacherOptionLabel } from "./class-routine.types";

const teacher = { id: "t1", employeeNo: "T-1", fullName: "Abdul Karim" };

describe("substitute helpers", () => {
  it("uses the Dhaka date, which is ahead of UTC", () => {
    // 20:00 UTC on 22 Nov is 02:00 on 23 Nov in Dhaka.
    expect(dhakaToday(new Date("2026-11-22T20:00:00.000Z"))).toBe("2026-11-23");
  });

  it("describes why a teacher is away", () => {
    expect(absenceLabel({ reason: "ABSENT", leaveType: null })).toBe("Absent");
    expect(absenceLabel({ reason: "ON_LEAVE", leaveType: "Casual leave" })).toBe("On leave (Casual leave)");
    expect(absenceLabel({ reason: "ON_LEAVE", leaveType: null })).toBe("On leave");
  });

  it("shows the day's load for free teachers and the reason for busy ones", () => {
    expect(teacherOptionLabel({ teacher, available: true, reason: null, classesThatDay: 1 })).toBe(
      "Abdul Karim (T-1) — 1 class that day",
    );
    expect(teacherOptionLabel({ teacher, available: false, reason: "Two (B)", classesThatDay: 3 })).toBe(
      "Abdul Karim (T-1) — Two (B)",
    );
  });
});
