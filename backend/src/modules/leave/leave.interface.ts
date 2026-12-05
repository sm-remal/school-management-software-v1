// Staff leave (6.6) types. See docs/LEAVE_MANAGEMENT.md.

type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
type EmployeeType = "TEACHER" | "STAFF";

type LeaveTypeRecord = Readonly<{
  id: string;
  name: string;
  code: string;
  isPaid: boolean;
  annualQuota: number | null;
  status: string;
}>;

type LeaveTypeFields = Readonly<{
  name: string;
  code: string;
  isPaid: boolean;
  annualQuota: number | null;
}>;

type LeaveEmployee = Readonly<{
  id: string;
  branchId: string;
  employeeNo: string;
  fullName: string;
  employeeType: EmployeeType;
  status: string;
  joiningDate: Date | null;
  leavingDate: Date | null;
  userId: string | null;
}>;

type LeaveRequestRecord = Readonly<{
  id: string;
  branchId: string;
  employee: Readonly<{
    id: string;
    employeeNo: string;
    fullName: string;
    employeeType: EmployeeType;
    userId: string | null;
  }>;
  leaveType: Readonly<{ id: string; name: string; code: string; isPaid: boolean }>;
  fromDate: Date;
  toDate: Date;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  createdByName: string | null;
  reviewedByName: string | null;
  reviewedAt: Date | null;
  reviewRemarks: string | null;
  createdAt: Date;
}>;

type RequestFilters = Readonly<{
  status?: LeaveStatus | undefined;
  employeeId?: string | undefined;
  year?: number | undefined;
}>;

type LeaveTypeChanges = Readonly<{
  name?: string | undefined;
  code?: string | undefined;
  isPaid?: boolean | undefined;
  annualQuota?: number | null | undefined;
  status?: "ACTIVE" | "INACTIVE" | undefined;
}>;

type NewRequest = Readonly<{
  branchId: string;
  employeeId: string;
  leaveTypeId: string;
  fromDate: Date;
  toDate: Date;
  days: number;
  reason: string | null;
  createdById: string;
}>;

type Review = Readonly<{
  status: LeaveStatus;
  reviewedById: string;
  reviewRemarks: string | null;
}>;

type LeaveRepository = Readonly<{
  listTypes(): Promise<readonly LeaveTypeRecord[]>;
  findType(id: string): Promise<LeaveTypeRecord | null>;
  findTypeByCode(code: string): Promise<LeaveTypeRecord | null>;
  createType(fields: LeaveTypeFields): Promise<LeaveTypeRecord>;
  updateType(id: string, fields: LeaveTypeChanges): Promise<LeaveTypeRecord>;
  findEmployee(id: string): Promise<LeaveEmployee | null>;
  listEmployees(branchId: string): Promise<readonly LeaveEmployee[]>;
  listRequests(branchId: string, filters: RequestFilters): Promise<readonly LeaveRequestRecord[]>;
  findRequest(id: string): Promise<LeaveRequestRecord | null>;
  // PENDING or APPROVED requests of the employee overlapping the range.
  countOverlapping(employeeId: string, from: Date, to: Date): Promise<number>;
  // Days of the employee's requests of a type, with fromDate in the year, by status.
  sumDays(
    employeeId: string,
    leaveTypeId: string,
    year: number,
    status: LeaveStatus,
  ): Promise<number>;
  // Pending and approved day totals for every employee of the branch in the year.
  sumDaysForBranch(
    branchId: string,
    year: number,
  ): Promise<
    readonly Readonly<{
      employeeId: string;
      leaveTypeId: string;
      status: LeaveStatus;
      days: number;
    }>[]
  >;
  createRequest(data: NewRequest): Promise<LeaveRequestRecord>;
  review(id: string, review: Review): Promise<LeaveRequestRecord>;
}>;

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type {
  AuditContext,
  EmployeeType,
  LeaveEmployee,
  LeaveRepository,
  LeaveRequestRecord,
  LeaveStatus,
  LeaveTypeChanges,
  LeaveTypeFields,
  LeaveTypeRecord,
  NewRequest,
  RequestFilters,
  Review,
};
