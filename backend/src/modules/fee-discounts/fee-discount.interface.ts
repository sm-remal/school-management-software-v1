// Student fee discounts and scholarships (Phase 8 step 2). See docs/FEES.md.
// Client decision (2026-11-25): a percentage or a fixed amount, approved by
// the branch admin with a reason that is kept on record.

import type { FeeHead, FeeRateRow } from "../fees/fee.interface";

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type DiscountKind = "DISCOUNT" | "SCHOLARSHIP" | "SIBLING" | "OTHER";
type DiscountType = "PERCENTAGE" | "FIXED_AMOUNT";
type DiscountStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

type DiscountStudent = Readonly<{
  id: string;
  branchId: string;
  studentNumber: string;
  name: string;
  status: string;
  // The class of the branch's current academic year, if the student has one.
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
}>;

type DiscountRow = Readonly<{
  id: string;
  branchId: string;
  student: Readonly<{ id: string; studentNumber: string; name: string }>;
  feeCategoryId: string | null;
  kind: DiscountKind;
  type: DiscountType;
  value: number;
  validFrom: Date;
  validTo: Date | null;
  reason: string;
  status: DiscountStatus;
  requestedById: string | null;
  requestedByName: string | null;
  decidedByName: string | null;
  decidedAt: Date | null;
  decisionNote: string | null;
  endedByName: string | null;
  endedAt: Date | null;
  endReason: string | null;
  createdAt: Date;
}>;

type DiscountInput = Readonly<{
  studentId: string;
  feeCategoryId: string | null;
  kind: DiscountKind;
  type: DiscountType;
  value: number;
  validFrom: string;
  validTo: string | null;
  reason: string;
}>;

type DiscountFilter = Readonly<{
  status?: DiscountStatus | undefined;
  studentId?: string | undefined;
}>;

type DiscountDecision =
  | Readonly<{ status: "APPROVED"; note: string | null }>
  | Readonly<{ status: "REJECTED" | "CANCELLED"; note: string }>;

type DiscountRepository = Readonly<{
  findStudent(studentId: string): Promise<DiscountStudent | null>;
  searchStudents(branchId: string, search: string): Promise<readonly DiscountStudent[]>;
  list(branchId: string, filter: DiscountFilter): Promise<readonly DiscountRow[]>;
  find(discountId: string): Promise<DiscountRow | null>;
  // Live (pending or approved) discounts of the student.
  findLive(studentId: string): Promise<readonly DiscountRow[]>;
  create(branchId: string, input: DiscountInput, requestedById: string | null): Promise<string>;
  decide(discountId: string, decision: DiscountDecision, actorId: string | null): Promise<void>;
  end(discountId: string, endDate: Date, reason: string, actorId: string | null): Promise<void>;
  listHeads(): Promise<readonly FeeHead[]>;
  listRates(classKey: string): Promise<readonly FeeRateRow[]>;
}>;

// ----------------------------------------------------------------- outputs

type DiscountView = Readonly<{
  id: string;
  student: DiscountRow["student"];
  head: Readonly<{ id: string; name: string }> | null;
  kind: DiscountKind;
  type: DiscountType;
  value: number;
  validFrom: string;
  validTo: string | null;
  reason: string;
  status: DiscountStatus;
  // APPROVED and in effect today, APPROVED but not started, or APPROVED and over.
  timing: "CURRENT" | "UPCOMING" | "OVER" | null;
  requestedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  endedByName: string | null;
  endedAt: string | null;
  endReason: string | null;
  createdAt: string;
}>;

type PreviewLine = Readonly<{
  headId: string;
  headName: string;
  amount: number;
  discount: number;
  net: number;
  discountId: string | null;
}>;

type DiscountPreview = Readonly<{
  date: string;
  student: DiscountStudent;
  // Monthly heads of the student's class on the date.
  lines: readonly PreviewLine[];
  total: number;
  discountTotal: number;
  net: number;
  // Pending discounts are not applied; they are listed so the approver sees them.
  pending: readonly DiscountView[];
}>;

export type {
  AuditContext,
  DiscountDecision,
  DiscountFilter,
  DiscountInput,
  DiscountKind,
  DiscountPreview,
  DiscountRepository,
  DiscountRow,
  DiscountStatus,
  DiscountStudent,
  DiscountType,
  DiscountView,
  PreviewLine,
};
