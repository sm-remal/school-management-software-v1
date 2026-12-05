// Payroll, step 4 (Phase 10.4): the monthly payroll of a branch. See
// docs/PAYROLL.md. Client decision 20 (2026-11-25): an absence outside
// approved leave deducts basic / 30, 3 late days count as 1 absence, and
// advances are deducted in instalments.

import type { AssignmentRow } from "../salary-assignments/salary-assignment.interface";
import type {
  AuditContext,
  SalaryComponent,
  SalaryValueRow,
} from "../salary-setup/salary-setup.interface";

// Payroll step 5 (Phase 10.5, decision 22): the branch submits the payroll,
// Head Office approves (or returns) it, and an approved payroll is locked.
type RunStatus =
  | "DRAFT"
  | "CALCULATED"
  | "SUBMITTED"
  | "APPROVED"
  | "FINALIZED"
  | "PAID"
  | "CANCELLED";
type LineType = "COMPONENT" | "ABSENCE" | "ADVANCE";

type PayrollEmployee = Readonly<{
  id: string;
  employeeNo: string;
  fullName: string;
  employeeType: "TEACHER" | "STAFF";
  designationName: string | null;
  joiningDate: Date | null;
  leavingDate: Date | null;
}>;

// From the staff attendance month summary.
type AttendanceCounts = Readonly<{
  workingDays: number;
  absent: number;
  late: number;
  unpaidLeaveDays: number;
  absentOnUnpaidLeave: number;
  unmarked: number;
}>;

type PendingInstalment = Readonly<{
  id: string;
  advanceNo: string;
  employeeId: string;
  instalmentNo: number;
  amount: number;
}>;

type PayrollLine = Readonly<{
  lineType: LineType;
  componentId: string | null;
  advanceInstalmentId: string | null;
  componentName: string;
  amount: number;
  isAddition: boolean;
}>;

// What one employee's payroll was worked out from, kept with the item.
type PayrollSnapshot = Readonly<{
  employee: Readonly<{
    employeeNo: string;
    fullName: string;
    employeeType: "TEACHER" | "STAFF";
    designationName: string | null;
  }>;
  daysInMonth: number;
  // The days of the month the employee was employed.
  employed: Readonly<{ from: string; to: string; days: number }>;
  // Runs of days with the same salary.
  segments: readonly Readonly<{
    from: string;
    to: string;
    days: number;
    payScale: string;
    lines: readonly Readonly<{ code: string; amount: number }>[];
  }>[];
  daysWithoutSalary: number;
  attendance: AttendanceCounts | null;
  absence: Readonly<{
    absentDays: number;
    unpaidLeaveDays: number;
    lateDays: number;
    lateAsAbsence: number;
    days: number;
    basic: number;
    amount: number;
    deducted: number;
  }>;
  advances: readonly Readonly<{
    advanceNo: string;
    instalmentNo: number;
    amount: number;
    deducted: boolean;
  }>[];
  warnings: readonly string[];
}>;

type ItemSave = Readonly<{
  employeeId: string;
  basicSalary: number;
  grossSalary: number;
  totalDeduction: number;
  netSalary: number;
  snapshot: PayrollSnapshot;
  lines: readonly PayrollLine[];
}>;

// The salary paid for an item (step 6): its COMPLETED payment.
type ItemPayment = Readonly<{
  id: string;
  amount: number;
  method: "CASH" | "BANK" | "BKASH" | "NAGAD" | "ROCKET" | "CARD" | "CHEQUE" | "OTHER";
  reference: string | null;
  paidOn: string;
  paidByName: string | null;
}>;

type ItemRow = ItemSave & Readonly<{ id: string; payment: ItemPayment | null }>;

type RunRow = Readonly<{
  id: string;
  branchId: string;
  periodYear: number;
  periodMonth: number;
  status: RunStatus;
  totalGross: number;
  totalDeduction: number;
  totalNet: number;
  employeeCount: number;
  warningCount: number;
  calculatedAt: Date | null;
  calculatedByName: string | null;
  submittedAt: Date | null;
  submittedByName: string | null;
  submitNote: string | null;
  returnedAt: Date | null;
  returnedByName: string | null;
  returnReason: string | null;
  approvedAt: Date | null;
  approvedByName: string | null;
}>;

// A submitted run with its branch, for Head Office's list.
type SubmittedRun = RunRow & Readonly<{ branchName: string }>;

// What approving did to the advances.
type ApprovalResult = Readonly<{
  deducted: readonly Readonly<{ advanceNo: string; instalmentNo: number; amount: number }>[];
  closedAdvances: readonly string[];
}>;

type RunSave = Readonly<{
  branchId: string;
  periodYear: number;
  periodMonth: number;
  totalGross: number;
  totalDeduction: number;
  totalNet: number;
  warningCount: number;
  items: readonly ItemSave[];
}>;

type PayrollRunRepository = Readonly<{
  findBranch(
    branchId: string,
  ): Promise<Readonly<{ name: string; organizationName: string }> | null>;
  // Employees of the branch employed on some day of the period.
  listEmployees(branchId: string, from: Date, to: Date): Promise<readonly PayrollEmployee[]>;
  // Attendance counts by employee for a month (YYYY-MM).
  attendance(branchId: string, month: string): Promise<ReadonlyMap<string, AttendanceCounts>>;
  listAssignments(branchId: string): Promise<readonly AssignmentRow[]>;
  listComponents(): Promise<readonly SalaryComponent[]>;
  listScaleValues(): Promise<readonly SalaryValueRow[]>;
  listPayScales(): Promise<readonly Readonly<{ id: string; name: string }>[]>;
  // PENDING instalments due by the month (its own and earlier ones left
  // pending) from ACTIVE advances of the branch.
  pendingInstalments(branchId: string, month: Date): Promise<readonly PendingInstalment[]>;
  listRuns(branchId: string): Promise<readonly RunRow[]>;
  findRun(branchId: string, year: number, month: number): Promise<RunRow | null>;
  listItems(runId: string): Promise<readonly ItemRow[]>;
  // What each employee's running advances still owe (PENDING instalments).
  advancesLeft(branchId: string): Promise<ReadonlyMap<string, number>>;
  // Creates the run or replaces its items, in one transaction. Returns null
  // when the run exists and is no longer open (DRAFT or CALCULATED).
  saveRun(data: RunSave, actorId: string | null): Promise<string | null>;
  // Deletes an open run with its items. Returns false when it is not open.
  deleteRun(runId: string): Promise<boolean>;
  // Every SUBMITTED run of every branch.
  listSubmitted(): Promise<readonly SubmittedRun[]>;
  // Moves a run from one status to another, setting fields; false when its
  // status was not `from` (someone else changed it).
  transition(
    runId: string,
    from: RunStatus,
    data: Readonly<{
      status: RunStatus;
      submittedAt?: Date | null;
      submittedById?: string | null;
      submitNote?: string | null;
      returnedAt?: Date | null;
      returnedById?: string | null;
      returnReason?: string | null;
    }>,
  ): Promise<boolean>;
  // In one transaction: a SUBMITTED run becomes APPROVED, its advance
  // instalments DEDUCTED, and advances with nothing pending CLOSED. Null when
  // the run was not SUBMITTED; throws PAYROLL_CHANGED when an instalment
  // changed since the calculation.
  approve(runId: string, actorId: string | null): Promise<ApprovalResult | null>;
  // In one transaction: an APPROVED run with no salary payment goes back to
  // CALCULATED, its instalments to PENDING, and advances closed by it reopen.
  // Null when the run was not APPROVED.
  revokeApproval(
    runId: string,
    data: Readonly<{ reason: string; actorId: string | null }>,
  ): Promise<ApprovalResult | null>;
}>;

// ----------------------------------------------------------------- outputs

type RunSummary = Readonly<{
  id: string;
  month: string;
  status: RunStatus;
  totalGross: number;
  totalDeduction: number;
  totalNet: number;
  employeeCount: number;
  warningCount: number;
  calculatedAt: string | null;
  calculatedByName: string | null;
  submittedAt: string | null;
  submittedByName: string | null;
  submitNote: string | null;
  returnedAt: string | null;
  returnedByName: string | null;
  returnReason: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
}>;

type SubmittedSummary = RunSummary & Readonly<{ branchId: string; branchName: string }>;

type ItemView = Readonly<{
  id: string;
  employee: Readonly<{
    id: string;
    employeeNo: string;
    fullName: string;
    employeeType: "TEACHER" | "STAFF";
    designationName: string | null;
  }>;
  basicSalary: number;
  grossSalary: number;
  totalDeduction: number;
  netSalary: number;
  lines: readonly Readonly<{
    lineType: LineType;
    name: string;
    amount: number;
    isAddition: boolean;
  }>[];
  snapshot: PayrollSnapshot;
  // Step 6: the salary paid, and what the employee's advances still owe now.
  payment: ItemPayment | null;
  advanceLeft: number;
}>;

type RunDetail = Readonly<{
  month: string;
  heading: readonly string[];
  // Whether the month has ended, so it can be calculated.
  ended: boolean;
  run: RunSummary | null;
  items: readonly ItemView[];
  // Employees of the month left out for having no salary.
  withoutSalary: readonly Readonly<{ id: string; employeeNo: string; fullName: string }>[];
}>;

export type {
  ApprovalResult,
  AttendanceCounts,
  AuditContext,
  ItemPayment,
  SubmittedRun,
  SubmittedSummary,
  ItemRow,
  ItemSave,
  ItemView,
  LineType,
  PayrollEmployee,
  PayrollLine,
  PayrollRunRepository,
  PayrollSnapshot,
  PendingInstalment,
  RunDetail,
  RunRow,
  RunSave,
  RunStatus,
  RunSummary,
};
