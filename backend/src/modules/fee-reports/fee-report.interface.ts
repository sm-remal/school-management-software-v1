// Fee reports (Phase 8 step 6). See docs/FEES.md. Read-only views over bills,
// fines and payments: the dues list, the collection report, the student
// ledger and the monthly summary. All money is in taka with two decimals.

type PaymentMethod = "CASH" | "BANK" | "CHEQUE" | "BKASH" | "NAGAD" | "ROCKET" | "CARD" | "OTHER";

type ReportBranch = Readonly<{ id: string; name: string; code: string; organizationName: string }>;

// Which branches a report covers: one branch, or every branch (all-branch
// access only).
type ReportScope = Readonly<{ kind: "branch"; branchId: string }> | Readonly<{ kind: "all" }>;

// ------------------------------------------------------------- repository rows

type DueBillRow = Readonly<{
  id: string;
  studentId: string;
  kind: "MONTHLY" | "ONE_TIME";
  billingMonth: Date | null;
  dueDate: Date | null;
  issueDate: Date;
  balance: number;
}>;

// The student's class this year (current academic year), and the first
// guardian's name and phone (the primary one first).
type DueStudentRow = Readonly<{
  id: string;
  name: string;
  studentNumber: string;
  classId: string | null;
  className: string | null;
  classOrder: number | null;
  sectionId: string | null;
  sectionName: string | null;
  rollNumber: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
}>;

type CollectionPaymentRow = Readonly<{
  id: string;
  branchId: string;
  receiptNo: string;
  amount: number;
  method: PaymentMethod;
  status: "COMPLETED" | "REFUNDED";
  paidAt: Date;
  refundedAt: Date | null;
  refundMethod: PaymentMethod | null;
  receivedByName: string | null;
  // Money per bill, with the bill's class name.
  allocations: readonly Readonly<{ amount: number; className: string | null }>[];
}>;

type LedgerBillRow = Readonly<{
  id: string;
  invoiceNo: string;
  title: string;
  kind: "MONTHLY" | "ONE_TIME";
  billingMonth: Date | null;
  issueDate: Date;
  subtotal: number;
  discountTotal: number;
  total: number;
  balance: number;
  status: string;
  cancelledAt: Date | null;
  cancelReason: string | null;
  fines: readonly Readonly<{
    id: string;
    amount: number;
    reason: string;
    addedAt: Date;
    waivedAt: Date | null;
    waiveReason: string | null;
  }>[];
}>;

type LedgerPaymentRow = Readonly<{
  id: string;
  receiptNo: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  status: string;
  paidAt: Date;
  reversedAt: Date | null;
  reversalReason: string | null;
  refundedAt: Date | null;
  refundMethod: PaymentMethod | null;
  refundReference: string | null;
  invoiceNos: readonly string[];
}>;

type LedgerStudent = Readonly<{
  id: string;
  branchId: string;
  name: string;
  studentNumber: string;
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
}>;

type YearRow = Readonly<{
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  isCurrent: boolean;
}>;

type MonthlyBillRow = Readonly<{
  branchId: string;
  className: string | null;
  classOrder: number | null;
  status: string;
  subtotal: number;
  discountTotal: number;
  fineTotal: number;
  total: number;
  paidTotal: number;
  balance: number;
  items: readonly Readonly<{
    headName: string;
    headOrder: number;
    amount: number;
    discountAmount: number;
  }>[];
}>;

type FeeReportRepository = Readonly<{
  findBranch(branchId: string): Promise<ReportBranch | null>;
  findBranches(): Promise<readonly ReportBranch[]>;
  // Live bills of the branch with money due.
  findDueBills(branchId: string): Promise<readonly DueBillRow[]>;
  findDueStudents(
    branchId: string,
    studentIds: readonly string[],
  ): Promise<readonly DueStudentRow[]>;
  // Payments received in [from, to) that were not reversed, and payments
  // refunded in [from, to).
  findCollection(
    branchIds: readonly string[] | null,
    from: Date,
    to: Date,
  ): Promise<readonly CollectionPaymentRow[]>;
  findLedgerStudent(studentId: string): Promise<LedgerStudent | null>;
  findLedgerBills(branchId: string, studentId: string): Promise<readonly LedgerBillRow[]>;
  findLedgerPayments(branchId: string, studentId: string): Promise<readonly LedgerPaymentRow[]>;
  findYears(branchId: string): Promise<readonly YearRow[]>;
  // Monthly bills of the month and one-time bills due in the month.
  findMonthBills(
    branchIds: readonly string[] | null,
    monthStart: Date,
    nextMonthStart: Date,
  ): Promise<readonly MonthlyBillRow[]>;
}>;

// ------------------------------------------------------------------ outputs

type Money = Readonly<{ count: number; amount: number }>;

type DuesRow = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  bills: number;
  oldestMonth: string | null;
  due: number;
  overdue: number;
}>;

type DuesReport = Readonly<{
  branch: ReportBranch;
  today: string;
  upToMonth: string | null;
  rows: readonly DuesRow[];
  byClass: readonly Readonly<{
    className: string;
    students: number;
    due: number;
    overdue: number;
  }>[];
  totals: Readonly<{ students: number; bills: number; due: number; overdue: number }>;
}>;

// Dues by age (added 2026-12-02): days since a bill's due date (or its issue
// day when it has none), in Asia/Dhaka.
type AgeBucket = "notDue" | "days1to30" | "days31to60" | "days61to90" | "over90";

type AgeAmounts = Readonly<Record<AgeBucket, number>>;

type AgingRow = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  amounts: AgeAmounts;
  total: number;
  // Days past the due date of the oldest overdue bill; null when nothing is overdue.
  oldestDays: number | null;
}>;

type AgingReport = Readonly<{
  branch: ReportBranch;
  today: string;
  sort: "oldest" | "class";
  rows: readonly AgingRow[];
  byClass: readonly Readonly<{
    className: string;
    students: number;
    amounts: AgeAmounts;
    total: number;
  }>[];
  totals: Readonly<{ students: number; amounts: AgeAmounts; total: number }>;
}>;

type MethodAmounts = Readonly<Partial<Record<PaymentMethod, number>>>;

type CollectionReport = Readonly<{
  branches: readonly ReportBranch[];
  allBranches: boolean;
  from: string;
  to: string;
  totals: Readonly<{
    received: Money;
    refunded: Money;
    net: number;
    receivedByMethod: MethodAmounts;
    refundedByMethod: MethodAmounts;
  }>;
  days: readonly Readonly<{
    date: string;
    receivedByMethod: MethodAmounts;
    received: number;
    refunded: number;
    net: number;
  }>[];
  byClass: readonly Readonly<{
    className: string;
    received: number;
    refunded: number;
    net: number;
  }>[];
  byCollector: readonly Readonly<{ name: string; count: number; received: number }>[];
  byBranch: readonly Readonly<{
    branchId: string;
    branchName: string;
    received: number;
    refunded: number;
    net: number;
  }>[];
}>;

type LedgerKind =
  | "BILL"
  | "FINE"
  | "FINE_WAIVED"
  | "BILL_CANCELLED"
  | "PAYMENT"
  | "PAYMENT_REVERSED"
  | "REFUND";

type LedgerEntry = Readonly<{
  date: string;
  at: string;
  kind: LedgerKind;
  reference: string;
  description: string;
  debit: number;
  credit: number;
  // null for a reversed payment, which does not count.
  balance: number | null;
}>;

type Ledger = Readonly<{
  branch: ReportBranch;
  student: LedgerStudent;
  years: readonly Readonly<{ id: string; name: string; isCurrent: boolean }>[];
  period: Readonly<{ academicYearId: string; name: string; from: string; to: string }> | null;
  opening: number;
  entries: readonly LedgerEntry[];
  totals: Readonly<{ debit: number; credit: number }>;
  closing: number;
}>;

type MonthlyFigures = Readonly<{
  bills: number;
  cancelled: number;
  fee: number;
  discount: number;
  fine: number;
  net: number;
  paid: number;
  due: number;
  // Paid as a share of net, in percent with one decimal; null with no money.
  rate: number | null;
}>;

type MonthlySummary = Readonly<{
  branches: readonly ReportBranch[];
  allBranches: boolean;
  month: string;
  byClass: readonly (MonthlyFigures & Readonly<{ className: string }>)[];
  byBranch: readonly (MonthlyFigures & Readonly<{ branchId: string; branchName: string }>)[];
  byHead: readonly Readonly<{ head: string; amount: number; discount: number; net: number }>[];
  totals: MonthlyFigures;
}>;

export type {
  CollectionPaymentRow,
  CollectionReport,
  DueBillRow,
  AgeAmounts,
  AgeBucket,
  AgingReport,
  AgingRow,
  DuesReport,
  DuesRow,
  DueStudentRow,
  FeeReportRepository,
  Ledger,
  LedgerBillRow,
  LedgerEntry,
  LedgerKind,
  LedgerPaymentRow,
  LedgerStudent,
  MethodAmounts,
  Money,
  MonthlyBillRow,
  MonthlyFigures,
  MonthlySummary,
  PaymentMethod,
  ReportBranch,
  ReportScope,
  YearRow,
};
