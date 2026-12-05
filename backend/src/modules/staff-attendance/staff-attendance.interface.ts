// Daily staff (employee) attendance for a branch. Statuses match student
// attendance; HALF_DAY stays hidden until the client asks for it.
const staffAttendanceStatuses = ["PRESENT", "ABSENT", "LATE", "LEAVE"] as const;
type StaffAttendanceStatus = (typeof staffAttendanceStatuses)[number];
type EmployeeType = "TEACHER" | "STAFF";

type ShiftTimes = Readonly<{
  id: string;
  name: string;
  startTime: string | null;
  endTime: string | null;
  lateAfter: string | null;
}>;

type RosterEmployee = Readonly<{
  employeeId: string;
  employeeNo: string;
  fullName: string;
  employeeType: EmployeeType;
  designation: string | null;
  department: string | null;
  joiningDate: Date | null;
  leavingDate: Date | null;
  shift: ShiftTimes | null;
}>;

type StaffRecord = Readonly<{
  employeeId: string;
  date: Date;
  status: string;
  checkIn: Date | null;
  checkOut: Date | null;
  lateMinutes: number | null;
  remarks: string | null;
  holidayOverride: boolean;
  recordedByName: string | null;
  createdAt: Date;
}>;

type ApprovedLeave = Readonly<{
  requestId: string;
  employeeId: string;
  fromDate: Date;
  toDate: Date;
  leaveType: string;
  isPaid: boolean;
}>;

type SaveRow = Readonly<{
  employeeId: string;
  shiftId: string | null;
  status: StaffAttendanceStatus;
  checkIn: Date | null;
  checkOut: Date | null;
  lateMinutes: number | null;
  remarks: string | null;
  holidayOverride: boolean;
}>;

type StaffAttendanceRepository = Readonly<{
  branchExists(branchId: string): Promise<boolean>;
  // Active employees of the branch employed at some point between from and to,
  // plus anyone (even inactive now) who has a record in that range.
  findRoster(branchId: string, from: Date, to: Date): Promise<readonly RosterEmployee[]>;
  findRecords(branchId: string, from: Date, to: Date): Promise<readonly StaffRecord[]>;
  // Approved leave applications overlapping the range (see docs/LEAVE_MANAGEMENT.md).
  findApprovedLeaves(branchId: string, from: Date, to: Date): Promise<readonly ApprovedLeave[]>;
  saveSheet(
    branchId: string,
    date: Date,
    rows: readonly SaveRow[],
    recordedById: string,
  ): Promise<void>;
}>;

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type SaveInput = Readonly<{
  date: Date;
  confirmHoliday: boolean;
  entries: readonly Readonly<{
    employeeId: string;
    status: StaffAttendanceStatus;
    checkIn: string | null;
    checkOut: string | null;
    remarks: string | null;
  }>[];
}>;

export type {
  ApprovedLeave,
  AuditContext,
  EmployeeType,
  RosterEmployee,
  SaveInput,
  SaveRow,
  ShiftTimes,
  StaffAttendanceRepository,
  StaffAttendanceStatus,
  StaffRecord,
};
export { staffAttendanceStatuses };
