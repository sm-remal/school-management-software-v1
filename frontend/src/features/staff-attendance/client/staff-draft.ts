import { type AttendanceStatus, attendanceStatuses } from "@/features/attendance/types/attendance.types";
import type { ShiftTimes, StaffAttendanceSheet } from "../types/staff-attendance.types";

type StaffDraftRow = Readonly<{ status: AttendanceStatus; checkIn: string; checkOut: string; remarks: string }>;

const isStatus = (value: string): value is AttendanceStatus =>
  (attendanceStatuses as readonly string[]).includes(value);

// New rows start as Present with empty times, so only exceptions need work.
// Someone on approved leave that day starts as Leave.
const initialStaffDraft = (sheet: StaffAttendanceSheet): Record<string, StaffDraftRow> =>
  Object.fromEntries(
    sheet.employees.map((employee) => [
      employee.employeeId,
      {
        status:
          employee.record && isStatus(employee.record.status)
            ? employee.record.status
            : employee.record === null && employee.approvedLeave
              ? "LEAVE"
              : "PRESENT",
        checkIn: employee.record?.checkIn ?? "",
        checkOut: employee.record?.checkOut ?? "",
        remarks: employee.record?.remarks ?? "",
      },
    ]),
  );

const lateThreshold = (shift: ShiftTimes | null): string | null => shift?.lateAfter ?? shift?.startTime ?? null;

// Typing a check-in after the shift's late threshold turns Present into Late.
// Any other status the user picked is left alone.
const applyCheckIn = (row: StaffDraftRow, checkIn: string, shift: ShiftTimes | null): StaffDraftRow => {
  const threshold = lateThreshold(shift);
  const late = threshold !== null && checkIn !== "" && checkIn > threshold;
  return { ...row, checkIn, status: late && row.status === "PRESENT" ? "LATE" : row.status };
};

const attended = (status: AttendanceStatus) => status === "PRESENT" || status === "LATE";

const timeError = (row: StaffDraftRow): string | null =>
  attended(row.status) && row.checkIn && row.checkOut && row.checkOut <= row.checkIn
    ? "Check-out must be after check-in"
    : null;

export { applyCheckIn, attended, initialStaffDraft, lateThreshold, timeError };
export type { StaffDraftRow };
