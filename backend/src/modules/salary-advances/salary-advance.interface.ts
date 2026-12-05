// Payroll, step 3 (Phase 10.3): salary advances and their instalments. See
// docs/PAYROLL.md. Client decision 20 (2026-11-25): advances are deducted in
// instalments. Per branch, like employee salaries.

import type { AuditContext } from "../salary-setup/salary-setup.interface";

type PaymentMethod = "CASH" | "BANK" | "BKASH" | "NAGAD" | "ROCKET" | "CARD" | "CHEQUE" | "OTHER";
type AdvanceStatus = "ACTIVE" | "CLOSED" | "CANCELLED";
type InstalmentStatus = "PENDING" | "DEDUCTED" | "REPAID";

type InstalmentRow = Readonly<{
  id: string;
  instalmentNo: number;
  // The first day of the month.
  month: Date;
  amount: number;
  status: InstalmentStatus;
}>;

type AdvanceRow = Readonly<{
  id: string;
  branchId: string;
  employeeId: string;
  employeeNo: string;
  employeeName: string;
  advanceNo: string;
  amount: number;
  givenOn: Date;
  method: PaymentMethod;
  reference: string | null;
  reason: string;
  status: AdvanceStatus;
  repaidOn: Date | null;
  repaidAmount: number | null;
  repaidMethod: PaymentMethod | null;
  repaidReference: string | null;
  repaidByName: string | null;
  cancelReason: string | null;
  cancelledByName: string | null;
  cancelledAt: Date | null;
  createdByName: string | null;
  createdAt: Date;
  instalments: readonly InstalmentRow[];
}>;

type AdvanceEmployee = Readonly<{
  id: string;
  branchId: string;
  employeeNo: string;
  fullName: string;
  status: "ACTIVE" | "INACTIVE";
  joiningDate: Date | null;
}>;

type NewAdvance = Readonly<{
  branchId: string;
  employeeId: string;
  amount: number;
  givenOn: Date;
  method: PaymentMethod;
  reference: string | null;
  reason: string;
  instalments: readonly Readonly<{ instalmentNo: number; month: Date; amount: number }>[];
}>;

type SalaryAdvanceRepository = Readonly<{
  findEmployee(employeeId: string): Promise<AdvanceEmployee | null>;
  // The employee's net salary on a date (step 2), or null without a salary.
  netSalaryOn(branchId: string, employeeId: string, date: Date): Promise<number | null>;
  listAdvances(
    filter: Readonly<{ branchId: string; employeeId?: string }>,
  ): Promise<readonly AdvanceRow[]>;
  findAdvance(advanceId: string): Promise<AdvanceRow | null>;
  // Numbers and saves the advance with its instalments in one transaction.
  createAdvance(data: NewAdvance, actorId: string | null): Promise<string>;
  // Moves these PENDING instalments one month later, in one transaction.
  // Returns false when the advance or an instalment changed meanwhile.
  postpone(advanceId: string, instalmentIds: readonly string[]): Promise<boolean>;
  // Marks every PENDING instalment REPAID and closes the advance.
  repay(
    advanceId: string,
    data: Readonly<{
      repaidOn: Date;
      repaidAmount: number;
      method: PaymentMethod;
      reference: string | null;
    }>,
    actorId: string | null,
  ): Promise<boolean>;
  cancel(advanceId: string, reason: string, actorId: string | null): Promise<boolean>;
}>;

// ----------------------------------------------------------------- inputs

type GiveAdvanceInput = Readonly<{
  employeeId: string;
  amount: number;
  givenOn: string;
  method: PaymentMethod;
  reference: string | null;
  reason: string;
  instalmentCount: number;
  // YYYY-MM
  firstMonth: string;
}>;

type PostponeInput = Readonly<{ month: string; reason: string }>;

type RepayInput = Readonly<{
  repaidOn: string;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
}>;

// ----------------------------------------------------------------- outputs

type InstalmentView = Readonly<{
  id: string | null;
  instalmentNo: number;
  // YYYY-MM
  month: string;
  amount: number;
  status: InstalmentStatus;
}>;

type AdvanceSummary = Readonly<{
  id: string;
  advanceNo: string;
  employee: Readonly<{ id: string; employeeNo: string; fullName: string }>;
  amount: number;
  givenOn: string;
  status: AdvanceStatus;
  // Deducted plus paid back.
  recovered: number;
  left: number;
  nextInstalment: Readonly<{ month: string; amount: number }> | null;
}>;

type AdvanceDetail = AdvanceSummary &
  Readonly<{
    method: PaymentMethod;
    reference: string | null;
    reason: string;
    createdByName: string | null;
    createdAt: string;
    repaid: Readonly<{
      on: string;
      amount: number;
      method: PaymentMethod;
      reference: string | null;
      byName: string | null;
    }> | null;
    cancelled: Readonly<{ reason: string; byName: string | null; at: string }> | null;
    instalments: readonly InstalmentView[];
  }>;

type AdvancePreview = Readonly<{
  employee: Readonly<{ id: string; employeeNo: string; fullName: string }>;
  amount: number;
  netSalary: number;
  instalments: readonly InstalmentView[];
  // The largest instalment as a share of the net salary, in percent.
  share: number;
}>;

export type {
  AdvanceDetail,
  AdvanceEmployee,
  AdvancePreview,
  AdvanceRow,
  AdvanceStatus,
  AdvanceSummary,
  AuditContext,
  GiveAdvanceInput,
  InstalmentRow,
  InstalmentStatus,
  InstalmentView,
  NewAdvance,
  PaymentMethod,
  PostponeInput,
  RepayInput,
  SalaryAdvanceRepository,
};
