import type { AttendanceStatus } from "@/features/attendance/types/attendance.types";
import type { HolidayReason } from "@/features/holidays/types/holiday.types";

type EmployeeType = "TEACHER" | "STAFF";

type ShiftTimes = Readonly<{
  id: string;
  name: string;
  startTime: string | null;
  endTime: string | null;
  lateAfter: string | null;
}>;

type StaffSheetEmployee = Readonly<{
  employeeId: string;
  employeeNo: string;
  fullName: string;
  employeeType: EmployeeType;
  designation: string | null;
  department: string | null;
  shift: ShiftTimes | null;
  isHoliday: boolean;
  approvedLeave: Readonly<{ requestId: string; leaveType: string; isPaid: boolean }> | null;
  record: Readonly<{
    status: string;
    checkIn: string | null;
    checkOut: string | null;
    lateMinutes: number | null;
    remarks: string | null;
    holidayOverride: boolean;
    recordedByName: string | null;
    recordedAt: string;
  }> | null;
}>;

type StaffAttendanceSheet = Readonly<{
  date: string;
  holiday: Readonly<{
    isHoliday: boolean;
    teachers: readonly HolidayReason[];
    staff: readonly HolidayReason[];
  }>;
  isFuture: boolean;
  employees: readonly StaffSheetEmployee[];
  summary: Readonly<{ present: number; absent: number; late: number; leave: number; unmarked: number; total: number }>;
}>;

type SaveStaffSheetInput = Readonly<{
  date: string;
  confirmHoliday: boolean;
  entries: readonly Readonly<{
    employeeId: string;
    status: AttendanceStatus;
    checkIn: string | null;
    checkOut: string | null;
    remarks: string | null;
  }>[];
}>;

type StaffMonthlyRow = Readonly<{
  employeeId: string;
  employeeNo: string;
  fullName: string;
  employeeType: EmployeeType;
  designation: string | null;
  workingDays: number;
  present: number;
  absent: number;
  late: number;
  leave: number;
  onApprovedLeave: number;
  unmarked: number;
  unpaidLeaveDays: number;
  holidayWorked: number;
  lateMinutes: number;
}>;

type StaffMonthlySummary = Readonly<{
  month: string;
  from: string;
  to: string;
  workingDays: Readonly<{ teachers: number; staff: number }>;
  employees: readonly StaffMonthlyRow[];
}>;

const employeeTypeLabels: Readonly<Record<EmployeeType, string>> = { TEACHER: "Teacher", STAFF: "Staff" };

export { employeeTypeLabels };
export type {
  EmployeeType,
  SaveStaffSheetInput,
  ShiftTimes,
  StaffAttendanceSheet,
  StaffMonthlyRow,
  StaffMonthlySummary,
  StaffSheetEmployee,
};
