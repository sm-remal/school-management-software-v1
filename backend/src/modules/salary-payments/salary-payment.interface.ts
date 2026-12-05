// Payroll, step 6 (Phase 10.6): paying salaries of an approved payroll, and
// employees' payslips. See docs/PAYROLL.md. A payment pays one employee's
// whole net once; a wrong one is reversed with a reason and kept. Paying the
// first salary makes the payroll FINALIZED, and paying everyone makes it PAID.

import type { ItemPayment, ItemView, RunStatus } from "../payroll-runs/payroll-run.interface";
import type { AuditContext } from "../salary-setup/salary-setup.interface";

type PaymentMethod = ItemPayment["method"];

type PayableRun = Readonly<{
  id: string;
  branchId: string;
  periodYear: number;
  periodMonth: number;
  status: RunStatus;
  approvedAt: Date | null;
}>;

// A payroll line and whether it has been paid.
type PayableItem = Readonly<{
  id: string;
  employeeId: string;
  employeeNo: string;
  fullName: string;
  netSalary: number;
  paid: boolean;
}>;

type PaymentRow = Readonly<{
  id: string;
  branchId: string;
  runId: string;
  periodYear: number;
  periodMonth: number;
  employeeNo: string;
  fullName: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  paidOn: Date | null;
  status: "PENDING" | "COMPLETED" | "FAILED" | "REVERSED" | "REFUNDED";
}>;

// An approved (or later) payroll and how much of it is paid.
type PayableRunSummary = Readonly<{
  month: string;
  status: RunStatus;
  employeeCount: number;
  totalNet: number;
  paidCount: number;
  unpaidCount: number;
  unpaidTotal: number;
}>;

type SalaryPaymentRepository = Readonly<{
  // The branch's APPROVED, FINALIZED and PAID payrolls, with what is paid.
  listPayableRuns(branchId: string): Promise<readonly PayableRunSummary[]>;
  findRun(branchId: string, year: number, month: number): Promise<PayableRun | null>;
  listItems(runId: string): Promise<readonly PayableItem[]>;
  // In one transaction: records a COMPLETED payment for each item, then sets
  // the run FINALIZED, or PAID when every line above 0 is paid. Returns the
  // run's new status, or null when the run is not approved (or later) or an
  // item was paid meanwhile.
  recordPayments(
    runId: string,
    payments: readonly Readonly<{ itemId: string; amount: number }>[],
    details: Readonly<{ method: PaymentMethod; paidOn: Date; reference: string | null }>,
    actorId: string | null,
  ): Promise<RunStatus | null>;
  findPayment(paymentId: string): Promise<PaymentRow | null>;
  // In one transaction: a COMPLETED payment becomes REVERSED, and the run goes
  // back to FINALIZED (or APPROVED when nothing is paid any more). Returns the
  // run's new status, or null when the payment was not COMPLETED.
  reversePayment(
    paymentId: string,
    reason: string,
    actorId: string | null,
  ): Promise<RunStatus | null>;
}>;

// ----------------------------------------------------------------- inputs

type PayInput = Readonly<{
  // null pays every line still unpaid.
  itemIds: readonly string[] | null;
  method: PaymentMethod;
  paidOn: string;
  reference: string | null;
}>;

// ----------------------------------------------------------------- outputs

type PayResult = Readonly<{ paid: number; total: number; runStatus: RunStatus }>;

// One month's payslip of an employee (for the payslip history).
type Payslip = Readonly<{
  month: string;
  heading: readonly string[];
  runStatus: RunStatus;
  item: ItemView;
}>;

export type {
  AuditContext,
  PayableItem,
  PayableRun,
  PayableRunSummary,
  PaymentMethod,
  PaymentRow,
  PayInput,
  PayResult,
  Payslip,
  SalaryPaymentRepository,
};
