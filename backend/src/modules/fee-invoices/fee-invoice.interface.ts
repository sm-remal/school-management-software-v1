// Student bills (Phase 8 step 3). See docs/FEES.md. Client decisions
// (2026-11-25): monthly fees are due on the 10th; fees come from the fee list
// (by class) less approved discounts.

import type { DiscountLike } from "../fee-discounts/fee-discount.service";
import type { FeeHead, FeeRateRow } from "../fees/fee.interface";

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type BillKind = "MONTHLY" | "ONE_TIME";
type BillStatus = "ISSUED" | "PARTIALLY_PAID" | "PAID" | "CANCELLED";
// What the screen shows: an unpaid bill past its due date is OVERDUE.
type BillState = "UNPAID" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "CANCELLED";

type BillBranch = Readonly<{
  id: string;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  organizationName: string;
}>;

type BillYear = Readonly<{ id: string; name: string; startDate: Date; endDate: Date }>;

type BillStudent = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
}>;

type LiveBill = Readonly<{ studentId: string; invoiceNo: string }>;

type NewLine = Readonly<{
  feeCategoryId: string;
  description: string;
  amount: number;
  discountAmount: number;
  discountId: string | null;
}>;

type NewBill = Readonly<{
  studentId: string;
  classId: string;
  sectionId: string | null;
  kind: BillKind;
  billingMonth: Date | null;
  title: string;
  dueDate: Date;
  lines: readonly NewLine[];
  subtotal: number;
  discountTotal: number;
  total: number;
}>;

type BillFilter = Readonly<{
  kind?: BillKind | undefined;
  month?: string | undefined; // YYYY-MM
  classId?: string | undefined;
  state?: BillState | undefined;
  search?: string | undefined;
}>;

type BillSummaryRow = Readonly<{
  id: string;
  invoiceNo: string;
  kind: BillKind;
  title: string;
  billingMonth: Date | null;
  student: Readonly<{ id: string; name: string; studentNumber: string }>;
  className: string | null;
  sectionName: string | null;
  issueDate: Date;
  dueDate: Date | null;
  subtotal: number;
  discountTotal: number;
  fineTotal: number;
  total: number;
  paidTotal: number;
  balance: number;
  status: BillStatus;
}>;

type BillDetailRow = BillSummaryRow &
  Readonly<{
    branchId: string;
    rollNumber: string | null;
    lines: readonly Readonly<{
      headName: string;
      itemType: "FEE" | "DISCOUNT" | "FINE";
      description: string | null;
      amount: number;
      discountAmount: number;
    }>[];
    createdByName: string | null;
    cancelledByName: string | null;
    cancelledAt: Date | null;
    cancelReason: string | null;
    fines: readonly BillFine[];
    payments: readonly BillPayment[];
  }>;

// A late fine on the bill (step 4). A waived fine no longer counts.
type BillFine = Readonly<{
  id: string;
  amount: number;
  reason: string;
  addedByName: string | null;
  addedAt: Date;
  waivedByName: string | null;
  waivedAt: Date | null;
  waiveReason: string | null;
}>;

// Money from a payment that went to this bill (step 4).
type BillPayment = Readonly<{
  paymentId: string;
  receiptNo: string;
  paidAt: Date;
  method: string;
  amount: number;
  status: string;
}>;

type ApprovedDiscount = DiscountLike & Readonly<{ studentId: string }>;

type InvoiceRepository = Readonly<{
  findBranch(branchId: string): Promise<BillBranch | null>;
  findCurrentYear(branchId: string): Promise<BillYear | null>;
  findClasses(branchId: string): Promise<readonly Readonly<{ id: string; name: string }>[]>;
  // Active students with an active enrollment in the year.
  findStudents(
    yearId: string,
    classId: string | null,
    studentIds: readonly string[] | null,
  ): Promise<readonly BillStudent[]>;
  findLiveMonthly(studentIds: readonly string[], month: Date): Promise<readonly LiveBill[]>;
  findLiveOneTime(studentIds: readonly string[], title: string): Promise<readonly LiveBill[]>;
  listHeads(): Promise<readonly FeeHead[]>;
  listRates(): Promise<readonly FeeRateRow[]>;
  findApprovedDiscounts(studentIds: readonly string[]): Promise<readonly ApprovedDiscount[]>;
  // Creates the bills in one transaction. Bills that became duplicates in the
  // meantime are skipped. Returns the numbers given.
  createBills(
    branch: BillBranch,
    yearId: string,
    bills: readonly NewBill[],
    actorId: string | null,
  ): Promise<Readonly<{ created: readonly LiveBill[]; skipped: readonly string[] }>>;
  list(branchId: string, filter: BillFilter, today: Date): Promise<readonly BillSummaryRow[]>;
  find(invoiceId: string): Promise<BillDetailRow | null>;
  cancel(invoiceId: string, reason: string, actorId: string | null): Promise<void>;
}>;

// ----------------------------------------------------------------- outputs

type PlanRow = Readonly<{
  student: BillStudent;
  // NEW is billed; the others are left out.
  status: "NEW" | "ALREADY_BILLED" | "NO_FEES";
  existingInvoiceNo: string | null;
  lines: readonly Readonly<{
    headName: string;
    amount: number;
    discountAmount: number;
    net: number;
  }>[];
  subtotal: number;
  discountTotal: number;
  total: number;
}>;

type BillPlan = Readonly<{
  kind: BillKind;
  title: string;
  month: string | null;
  dueDate: string;
  academicYear: Readonly<{ id: string; name: string }>;
  rows: readonly PlanRow[];
  summary: Readonly<{
    students: number;
    toBill: number;
    alreadyBilled: number;
    noFees: number;
    total: number;
  }>;
}>;

type BillView = Readonly<{
  id: string;
  invoiceNo: string;
  kind: BillKind;
  title: string;
  month: string | null;
  student: BillSummaryRow["student"];
  className: string | null;
  sectionName: string | null;
  issueDate: string;
  dueDate: string | null;
  subtotal: number;
  discountTotal: number;
  fineTotal: number;
  total: number;
  paidTotal: number;
  balance: number;
  status: BillStatus;
  state: BillState;
}>;

type BillDetail = BillView &
  Readonly<{
    branch: BillBranch;
    rollNumber: string | null;
    lines: BillDetailRow["lines"];
    createdByName: string | null;
    cancelledByName: string | null;
    cancelledAt: string | null;
    cancelReason: string | null;
    fines: readonly Readonly<{
      id: string;
      amount: number;
      reason: string;
      addedByName: string | null;
      addedAt: string;
      waivedByName: string | null;
      waivedAt: string | null;
      waiveReason: string | null;
    }>[];
    payments: readonly Readonly<{
      paymentId: string;
      receiptNo: string;
      paidOn: string;
      method: string;
      amount: number;
      status: string;
    }>[];
  }>;

export type {
  ApprovedDiscount,
  AuditContext,
  BillBranch,
  BillDetail,
  BillDetailRow,
  BillFilter,
  BillFine,
  BillKind,
  BillPayment,
  BillPlan,
  BillState,
  BillStatus,
  BillStudent,
  BillSummaryRow,
  BillView,
  BillYear,
  InvoiceRepository,
  LiveBill,
  NewBill,
  NewLine,
  PlanRow,
};
