// Payroll, step 7 (Phase 10.7): payroll reports. See docs/PAYROLL.md. They read
// approved payrolls (APPROVED, FINALIZED, PAID) and salary payments; the
// advance report shows today's state, and the all-branch summary also shows
// branches whose payroll is not approved yet. Each report comes ready to show,
// download as CSV and print.

import type { AdvanceRow } from "../salary-advances/salary-advance.interface";

type RunStatus =
  | "DRAFT"
  | "CALCULATED"
  | "SUBMITTED"
  | "APPROVED"
  | "FINALIZED"
  | "PAID"
  | "CANCELLED";
type LineType = "COMPONENT" | "ABSENCE" | "ADVANCE";
type PaymentMethod = "CASH" | "BANK" | "BKASH" | "NAGAD" | "ROCKET" | "CARD" | "CHEQUE" | "OTHER";

type ReportBranch = Readonly<{ id: string; name: string; organizationName: string }>;

type ReportLine = Readonly<{
  lineType: LineType;
  componentId: string | null;
  componentName: string;
  amount: number;
  isAddition: boolean;
}>;

type ReportItem = Readonly<{
  employeeId: string;
  employeeNo: string;
  fullName: string;
  designationName: string | null;
  employedDays: number;
  absenceDays: number;
  basicSalary: number;
  grossSalary: number;
  totalDeduction: number;
  netSalary: number;
  lines: readonly ReportLine[];
  payment: Readonly<{ method: PaymentMethod; paidOn: string; reference: string | null }> | null;
}>;

type ReportRun = Readonly<{
  periodYear: number;
  periodMonth: number;
  status: RunStatus;
  items: readonly ReportItem[];
}>;

type BranchMonthRun = Readonly<{
  branchId: string;
  status: RunStatus;
  employeeCount: number;
  totalGross: number;
  totalDeduction: number;
  totalNet: number;
  paidTotal: number;
}>;

type PaymentRecord = Readonly<{
  paidOn: string;
  month: string;
  employeeNo: string;
  fullName: string;
  method: PaymentMethod;
  reference: string | null;
  amount: number;
  status: "COMPLETED" | "REVERSED";
  paidByName: string | null;
  reversedOn: string | null;
  reverseReason: string | null;
}>;

type PayrollReportRepository = Readonly<{
  findBranch(branchId: string): Promise<ReportBranch | null>;
  listBranches(): Promise<readonly ReportBranch[]>;
  // The branch's approved (or later) payrolls from one month to another
  // (inclusive, YYYY-MM).
  approvedRuns(branchId: string, from: string, to: string): Promise<readonly ReportRun[]>;
  // Every branch's payroll of a month, in any state.
  monthRuns(year: number, month: number): Promise<readonly BranchMonthRun[]>;
  // Payments paid (by paidOn) between two dates, completed and reversed.
  payments(branchId: string, from: Date, to: Date): Promise<readonly PaymentRecord[]>;
  findEmployee(employeeId: string): Promise<Readonly<{
    id: string;
    branchId: string;
    employeeNo: string;
    fullName: string;
    designationName: string | null;
  }> | null>;
  componentName(componentId: string): Promise<string | null>;
  listAdvances(branchId: string): Promise<readonly AdvanceRow[]>;
}>;

// ----------------------------------------------------------------- outputs

type Cell = string | number | null;

type ReportTable = Readonly<{
  title: string;
  columns: readonly string[];
  rows: readonly (readonly Cell[])[];
  note?: string;
}>;

type PayrollReport = Readonly<{
  heading: readonly string[];
  summary: string;
  tables: readonly ReportTable[];
  fileName: string;
  signatures: readonly string[];
}>;

export type {
  BranchMonthRun,
  Cell,
  LineType,
  PaymentMethod,
  PaymentRecord,
  PayrollReport,
  PayrollReportRepository,
  ReportBranch,
  ReportItem,
  ReportLine,
  ReportRun,
  ReportTable,
  RunStatus,
};
