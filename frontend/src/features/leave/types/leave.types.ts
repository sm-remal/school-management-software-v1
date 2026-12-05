type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
type EmployeeType = "TEACHER" | "STAFF";

type LeaveType = Readonly<{
  id: string;
  name: string;
  code: string;
  isPaid: boolean;
  annualQuota: number | null;
  status: "ACTIVE" | "INACTIVE";
}>;

type LeaveTypeInput = Readonly<{
  name: string;
  code: string;
  isPaid: boolean;
  annualQuota: number | null;
}>;

type LeaveRequest = Readonly<{
  id: string;
  employee: Readonly<{ id: string; employeeNo: string; fullName: string; employeeType: EmployeeType }>;
  leaveType: Readonly<{ id: string; name: string; code: string; isPaid: boolean }>;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  createdByName: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewRemarks: string | null;
  createdAt: string;
}>;

type LeaveRequestInput = Readonly<{
  employeeId: string;
  leaveTypeId: string;
  fromDate: string;
  toDate: string;
  reason: string | null;
}>;

type LeavePreview = Readonly<{ days: number; calendarDays: number; workingDates: readonly string[] }>;

type LeaveBalance = Readonly<{
  leaveTypeId: string;
  quota: number | null;
  approved: number;
  pending: number;
  remaining: number | null;
}>;

type LeaveBalances = Readonly<{
  year: number;
  leaveTypes: readonly Readonly<{
    id: string;
    name: string;
    code: string;
    isPaid: boolean;
    annualQuota: number | null;
  }>[];
  employees: readonly Readonly<{
    employeeId: string;
    employeeNo: string;
    fullName: string;
    employeeType: EmployeeType;
    balances: readonly LeaveBalance[];
  }>[];
}>;

const leaveStatusLabels: Readonly<Record<LeaveStatus, { label: string; className: string }>> = {
  PENDING: { label: "Pending", className: "border-amber-300 bg-amber-50 text-amber-900" },
  APPROVED: { label: "Approved", className: "border-green-300 bg-green-50 text-green-900" },
  REJECTED: { label: "Rejected", className: "border-red-300 bg-red-50 text-red-900" },
  CANCELLED: { label: "Cancelled", className: "border-border bg-muted text-muted-foreground" },
};

// Shown in the empty state so administrators have a starting point.
const suggestedLeaveTypes: readonly LeaveTypeInput[] = [
  { name: "Casual leave", code: "CASUAL", isPaid: true, annualQuota: 10 },
  { name: "Sick leave", code: "SICK", isPaid: true, annualQuota: 14 },
  { name: "Earned leave", code: "EARNED", isPaid: true, annualQuota: null },
  { name: "Maternity leave", code: "MATERNITY", isPaid: true, annualQuota: null },
  { name: "Leave without pay", code: "UNPAID", isPaid: false, annualQuota: null },
];

const describeBalance = (balance: LeaveBalance | undefined): string => {
  if (!balance) return "—";
  const pending = balance.pending > 0 ? ` (+${balance.pending} pending)` : "";
  return balance.quota === null
    ? `${balance.approved} used${pending}`
    : `${balance.remaining} of ${balance.quota} left${pending}`;
};

export { describeBalance, leaveStatusLabels, suggestedLeaveTypes };
export type {
  EmployeeType,
  LeaveBalance,
  LeaveBalances,
  LeavePreview,
  LeaveRequest,
  LeaveRequestInput,
  LeaveStatus,
  LeaveType,
  LeaveTypeInput,
};
