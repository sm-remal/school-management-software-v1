import type { DayOfWeek } from "@/features/class-routines/types/class-routine.types";
import { daysOfWeek } from "@/features/class-routines/types/class-routine.types";
import type { LeaveBalance, LeaveBalances, LeaveRequest } from "@/features/leave/types/leave.types";

// Staff self-service: "My leave" and "My routine" (approved 2026-12-01).
// See docs/MY_WORK.md.

type MyEmployee = Readonly<{
  id: string;
  branchId: string;
  branchName: string;
  employeeNo: string;
  fullName: string;
  employeeType: "TEACHER" | "STAFF";
  designationName: string | null;
}>;

type MyLeave = Readonly<{
  employee: MyEmployee;
  year: number;
  leaveTypes: LeaveBalances["leaveTypes"];
  balances: readonly LeaveBalance[];
  requests: readonly LeaveRequest[];
}>;

type MyLeaveInput = Readonly<{
  leaveTypeId: string;
  fromDate: string;
  toDate: string;
  reason: string | null;
}>;

type PeriodInfo = Readonly<{ periodNo: number; periodName: string; startTime: string; endTime: string }>;

type MyRoutineEntry = PeriodInfo &
  Readonly<{
    dayOfWeek: DayOfWeek;
    className: string;
    sectionName: string;
    subjectName: string;
    subjectCode: string;
    room: string | null;
  }>;

type MySubstitute = PeriodInfo &
  Readonly<{
    date: string;
    role: "COVERING" | "COVERED";
    className: string;
    sectionName: string;
    subjectName: string;
    room: string | null;
    otherTeacherName: string | null;
  }>;

type MyRoutine = Readonly<{
  academicYear: Readonly<{ id: string; name: string }> | null;
  entries: readonly MyRoutineEntry[];
  from: string;
  to: string;
  substitutes: readonly MySubstitute[];
}>;

const dayLabel = (day: DayOfWeek): string => day.charAt(0) + day.slice(1).toLowerCase();

// The routine as a grid: the periods used (in order) and, per day, the class
// in each period. Days without classes are left out, except when there are no
// classes at all.
const routineGrid = (entries: readonly MyRoutineEntry[]) => {
  const periods = [...new Map(entries.map((entry) => [entry.periodNo, entry])).values()]
    .map(({ periodNo, periodName, startTime, endTime }) => ({ periodNo, periodName, startTime, endTime }))
    .sort((left, right) => left.periodNo - right.periodNo);
  const days = daysOfWeek
    .filter((day) => entries.some((entry) => entry.dayOfWeek === day))
    .map((day) => ({
      day,
      cells: periods.map(
        (period) => entries.find((entry) => entry.dayOfWeek === day && entry.periodNo === period.periodNo) ?? null,
      ),
    }));
  return { periods, days };
};

const weekday = (date: string): string =>
  new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export type { MyEmployee, MyLeave, MyLeaveInput, MyRoutine, MyRoutineEntry, MySubstitute };
export { dayLabel, routineGrid, weekday };
