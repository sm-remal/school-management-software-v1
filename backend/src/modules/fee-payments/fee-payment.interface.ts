// Payments, receipts and fines (Phase 8 step 4). See docs/FEES.md. Client
// decisions (2026-11-25): the office records cash and bank receipts; receipt
// numbers look like MUGDA-26-000001; a late fine is added by hand.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type PaymentMethod = "CASH" | "BANK" | "CHEQUE" | "BKASH" | "NAGAD" | "ROCKET" | "CARD" | "OTHER";

type DueBill = Readonly<{
  id: string;
  branchId: string;
  studentId: string;
  invoiceNo: string;
  title: string;
  billingMonth: Date | null;
  dueDate: Date | null;
  total: number;
  fineTotal: number;
  paidTotal: number;
  balance: number;
  status: "ISSUED" | "PARTIALLY_PAID" | "PAID" | "CANCELLED";
}>;

type PayStudent = Readonly<{
  id: string;
  branchId: string;
  name: string;
  studentNumber: string;
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
}>;

type Allocation = Readonly<{ invoiceId: string; amount: number }>;

type NewPayment = Readonly<{
  studentId: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  paidAt: Date;
  notes: string | null;
  idempotencyKey: string;
  allocations: readonly Allocation[];
}>;

type PaymentRow = Readonly<{
  id: string;
  branchId: string;
  receiptNo: string;
  student: Readonly<{ id: string; name: string; studentNumber: string }>;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  status: string;
  paidAt: Date;
  createdAt: Date;
  notes: string | null;
  receivedById: string | null;
  receivedByName: string | null;
  reversal: Reversal | null;
  allocations: readonly Readonly<{
    invoiceId: string;
    invoiceNo: string;
    title: string;
    amount: number;
    balanceNow: number;
  }>[];
}>;

// Who reversed or refunded a payment, when and why (step 5). A refund also
// says how and on which day the money went back.
type Reversal = Readonly<{
  kind: "REVERSED" | "REFUNDED";
  at: Date;
  byName: string | null;
  reason: string;
  refundMethod: PaymentMethod | null;
  refundReference: string | null;
  refundedAt: Date | null;
}>;

// What the reversal transaction saves.
type ReversalInput = Readonly<{
  kind: "REVERSED" | "REFUNDED";
  reason: string;
  refundMethod: PaymentMethod | null;
  refundReference: string | null;
  refundedAt: Date | null;
}>;

// Checks the payment as it is now (locked) before it is reversed.
type ReversalCheck = (payment: Readonly<{ status: string; paidAt: Date }>) => void;

type PaymentFilter = Readonly<{
  from?: string | undefined;
  to?: string | undefined;
  method?: PaymentMethod | undefined;
  studentId?: string | undefined;
  search?: string | undefined;
}>;

type FineRow = Readonly<{
  id: string;
  invoiceId: string;
  amount: number;
  reason: string;
  waivedAt: Date | null;
}>;

// What happens inside the payment transaction: the bills as they are now
// (locked), so the amounts can be checked against them.
type PaymentPlanner = (locked: readonly DueBill[]) => readonly Allocation[];

type PaymentRepository = Readonly<{
  findStudent(studentId: string): Promise<PayStudent | null>;
  // Bills of the student with money still due, oldest first.
  findDueBills(studentId: string): Promise<readonly DueBill[]>;
  findByKey(branchId: string, idempotencyKey: string): Promise<string | null>;
  // Locks the bills, lets plan() decide the allocations against them, then
  // saves the payment and updates the bills. Returns the payment id.
  createPayment(
    branchId: string,
    receiptPrefix: string,
    payment: Omit<NewPayment, "allocations">,
    invoiceIds: readonly string[],
    plan: PaymentPlanner,
    actorId: string | null,
  ): Promise<string>;
  findBranch(branchId: string): Promise<Receipt["branch"] | null>;
  list(branchId: string, filter: PaymentFilter): Promise<readonly PaymentRow[]>;
  find(paymentId: string): Promise<PaymentRow | null>;
  findBill(invoiceId: string): Promise<DueBill | null>;
  findFine(fineId: string): Promise<FineRow | null>;
  addFine(bill: DueBill, amount: number, reason: string, actorId: string | null): Promise<void>;
  waiveFine(fine: FineRow, reason: string, actorId: string | null): Promise<void>;
  // Locks the payment and then its bills, lets check() refuse it, marks it
  // reversed or refunded and gives each allocation back to its bill.
  reversePayment(
    paymentId: string,
    input: ReversalInput,
    check: ReversalCheck,
    actorId: string | null,
  ): Promise<void>;
}>;

// ----------------------------------------------------------------- outputs

type DueBillView = Readonly<{
  id: string;
  invoiceNo: string;
  title: string;
  month: string | null;
  dueDate: string | null;
  overdue: boolean;
  total: number;
  fineTotal: number;
  paidTotal: number;
  balance: number;
}>;

type StudentDues = Readonly<{
  student: PayStudent;
  bills: readonly DueBillView[];
  totalDue: number;
}>;

type PaymentView = Readonly<{
  id: string;
  receiptNo: string;
  student: PaymentRow["student"];
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  status: string;
  paidOn: string;
  enteredAt: string;
  notes: string | null;
  receivedByName: string | null;
  reversal: ReversalView | null;
  allocations: PaymentRow["allocations"];
}>;

type ReversalView = Readonly<{
  kind: "REVERSED" | "REFUNDED";
  at: string;
  byName: string | null;
  reason: string;
  refundMethod: PaymentMethod | null;
  refundReference: string | null;
  refundedOn: string | null;
}>;

type Receipt = PaymentView &
  Readonly<{
    branch: Readonly<{
      name: string;
      code: string;
      address: string | null;
      phone: string | null;
      organizationName: string;
    }>;
    studentInfo: PayStudent;
  }>;

export type {
  Allocation,
  AuditContext,
  DueBill,
  DueBillView,
  FineRow,
  NewPayment,
  PaymentFilter,
  PaymentMethod,
  PaymentPlanner,
  PaymentRepository,
  PaymentRow,
  PaymentView,
  PayStudent,
  Receipt,
  Reversal,
  ReversalCheck,
  ReversalInput,
  ReversalView,
  StudentDues,
};
