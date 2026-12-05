// Staff self-service: "My leave" and "My routine" (approved 2026-12-01, client
// decision 27). See docs/MY_WORK.md. A signed-in user linked to an active
// employee (Employee.userId) sees and changes only their own records; no
// extra permission is needed.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type MyEmployee = Readonly<{
  id: string;
  branchId: string;
  branchName: string;
  employeeNo: string;
  fullName: string;
  employeeType: "TEACHER" | "STAFF";
  designationName: string | null;
}>;

type DayOfWeek = "SATURDAY" | "SUNDAY" | "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY";

type PeriodInfo = Readonly<{
  periodNo: number;
  periodName: string;
  startTime: string;
  endTime: string;
}>;

// A regular weekly class of the teacher.
type MyRoutineEntry = PeriodInfo &
  Readonly<{
    dayOfWeek: DayOfWeek;
    className: string;
    sectionName: string;
    subjectName: string;
    subjectCode: string;
    room: string | null;
  }>;

// A substitute class this week: one the teacher covers for someone, or one of
// the teacher's own classes someone else covers.
type MySubstitute = PeriodInfo &
  Readonly<{
    date: string;
    role: "COVERING" | "COVERED";
    className: string;
    sectionName: string;
    subjectName: string;
    room: string | null;
    // The regular teacher (COVERING) or the substitute (COVERED).
    otherTeacherName: string | null;
  }>;

type MyRoutine = Readonly<{
  academicYear: Readonly<{ id: string; name: string }> | null;
  entries: readonly MyRoutineEntry[];
  // The seven days from `from` to `to`.
  from: string;
  to: string;
  substitutes: readonly MySubstitute[];
}>;

type MeRepository = Readonly<{
  // The active employee linked to the user, or null.
  findEmployee(userId: string): Promise<MyEmployee | null>;
  currentYear(branchId: string): Promise<Readonly<{ id: string; name: string }> | null>;
  findRoutine(
    branchId: string,
    academicYearId: string,
    employeeId: string,
  ): Promise<readonly MyRoutineEntry[]>;
  findSubstitutes(
    branchId: string,
    employeeId: string,
    from: Date,
    to: Date,
  ): Promise<readonly MySubstitute[]>;
}>;

type LeaveApplication = Readonly<{
  leaveTypeId: string;
  fromDate: Date;
  toDate: Date;
  reason: string | null;
}>;

export type {
  AuditContext,
  DayOfWeek,
  LeaveApplication,
  MeRepository,
  MyEmployee,
  MyRoutine,
  MyRoutineEntry,
  MySubstitute,
};
