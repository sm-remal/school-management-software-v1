import { describe, expect, it } from "vitest";
import type { StaffAttendanceSheet } from "../types/staff-attendance.types";
import { applyCheckIn, initialStaffDraft, timeError } from "./staff-draft";

const shift = { id: "s1", name: "Morning", startTime: "08:00", endTime: "14:00", lateAfter: "08:15" };

const sheet: StaffAttendanceSheet = {
  date: "2026-11-16",
  holiday: { isHoliday: false, teachers: [], staff: [] },
  isFuture: false,
  employees: [
    {
      employeeId: "e1",
      employeeNo: "T-001",
      fullName: "Teacher",
      employeeType: "TEACHER",
      designation: null,
      department: null,
      shift,
      isHoliday: false,
      approvedLeave: null,
      record: null,
    },
    {
      employeeId: "e2",
      employeeNo: "S-001",
      fullName: "Staff",
      employeeType: "STAFF",
      designation: null,
      department: null,
      shift: null,
      isHoliday: false,
      approvedLeave: null,
      record: {
        status: "LATE",
        checkIn: "08:40",
        checkOut: null,
        lateMinutes: 25,
        remarks: "Traffic",
        holidayOverride: false,
        recordedByName: null,
        recordedAt: "2026-11-16T03:00:00Z",
      },
    },
  ],
  summary: { present: 0, absent: 0, late: 1, leave: 0, unmarked: 1, total: 2 },
};

describe("staff attendance draft", () => {
  it("starts new employees as present and keeps saved records", () => {
    const draft = initialStaffDraft(sheet);
    expect(draft.e1).toEqual({ status: "PRESENT", checkIn: "", checkOut: "", remarks: "" });
    expect(draft.e2).toEqual({ status: "LATE", checkIn: "08:40", checkOut: "", remarks: "Traffic" });
  });

  it("starts someone on approved leave as Leave unless a record exists", () => {
    const onLeave = { ...sheet, employees: sheet.employees.map((e) => ({ ...e, approvedLeave: { requestId: "r", leaveType: "Casual", isPaid: true } })) };
    const draft = initialStaffDraft(onLeave);
    expect(draft.e1?.status).toBe("LEAVE");
    expect(draft.e2?.status).toBe("LATE");
  });

  it("turns Present into Late when check-in is after the late threshold", () => {
    const row = { status: "PRESENT" as const, checkIn: "", checkOut: "", remarks: "" };
    expect(applyCheckIn(row, "08:30", shift).status).toBe("LATE");
    expect(applyCheckIn(row, "08:10", shift).status).toBe("PRESENT");
    expect(applyCheckIn(row, "09:00", null).status).toBe("PRESENT");
    expect(applyCheckIn({ ...row, status: "LEAVE" }, "09:00", shift).status).toBe("LEAVE");
  });

  it("flags a check-out that is not after check-in", () => {
    expect(timeError({ status: "PRESENT", checkIn: "09:00", checkOut: "08:00", remarks: "" })).not.toBeNull();
    expect(timeError({ status: "PRESENT", checkIn: "08:00", checkOut: "14:00", remarks: "" })).toBeNull();
    expect(timeError({ status: "ABSENT", checkIn: "09:00", checkOut: "08:00", remarks: "" })).toBeNull();
  });
});
