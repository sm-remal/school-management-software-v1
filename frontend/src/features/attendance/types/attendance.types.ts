import type { HolidayReason } from "@/features/holidays/types/holiday.types";

const attendanceStatuses = ["PRESENT", "ABSENT", "LATE", "LEAVE"] as const;
type AttendanceStatus = (typeof attendanceStatuses)[number];

const statusLabels: Readonly<Record<AttendanceStatus, { short: string; long: string; className: string }>> = {
  PRESENT: { short: "P", long: "Present", className: "bg-green-600 text-white border-green-600" },
  ABSENT: { short: "A", long: "Absent", className: "bg-red-600 text-white border-red-600" },
  LATE: { short: "L", long: "Late", className: "bg-amber-500 text-white border-amber-500" },
  LEAVE: { short: "Lv", long: "Leave", className: "bg-blue-600 text-white border-blue-600" },
};

type SheetStudent = Readonly<{
  studentId: string;
  enrollmentId: string;
  studentNumber: string;
  fullName: string;
  rollNumber: string | null;
  approvedLeave: Readonly<{ requestId: string; reason: string }> | null;
  record: Readonly<{
    status: string;
    remarks: string | null;
    holidayOverride: boolean;
    recordedByName: string | null;
    recordedAt: string;
  }> | null;
}>;

type AttendanceSheet = Readonly<{
  date: string;
  section: Readonly<{ id: string; name: string; className: string; academicYear: string }>;
  holiday: Readonly<{ isHoliday: boolean; reasons: readonly HolidayReason[] }>;
  isFuture: boolean;
  students: readonly SheetStudent[];
  summary: Readonly<{ present: number; absent: number; late: number; leave: number; unmarked: number; total: number }>;
}>;

type SaveSheetInput = Readonly<{
  sectionId: string;
  date: string;
  confirmHoliday: boolean;
  entries: readonly Readonly<{ studentId: string; status: AttendanceStatus; remarks: string | null }>[];
}>;

export { attendanceStatuses, statusLabels };
export type { AttendanceSheet, AttendanceStatus, SaveSheetInput, SheetStudent };
