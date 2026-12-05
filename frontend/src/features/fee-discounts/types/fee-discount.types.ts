// Student fee discounts and scholarships (Phase 8 step 2). Requested with
// fees.create, approved by the branch admin with fees.approve. The server
// checks every rule; these helpers only shape the screen.
import { taka } from "@/features/fees/types/fee.types";

type DiscountKind = "DISCOUNT" | "SCHOLARSHIP" | "SIBLING" | "OTHER";
type DiscountType = "PERCENTAGE" | "FIXED_AMOUNT";
type DiscountStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
type DiscountTiming = "CURRENT" | "UPCOMING" | "OVER" | null;

type DiscountStudent = Readonly<{
  id: string;
  branchId: string;
  studentNumber: string;
  name: string;
  status: string;
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
}>;

type Discount = Readonly<{
  id: string;
  student: Readonly<{ id: string; studentNumber: string; name: string }>;
  head: Readonly<{ id: string; name: string }> | null;
  kind: DiscountKind;
  type: DiscountType;
  value: number;
  validFrom: string;
  validTo: string | null;
  reason: string;
  status: DiscountStatus;
  timing: DiscountTiming;
  requestedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  endedByName: string | null;
  endedAt: string | null;
  endReason: string | null;
  createdAt: string;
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

type DiscountPreview = Readonly<{
  date: string;
  student: DiscountStudent;
  lines: readonly Readonly<{
    headId: string;
    headName: string;
    amount: number;
    discount: number;
    net: number;
    discountId: string | null;
  }>[];
  total: number;
  discountTotal: number;
  net: number;
  pending: readonly Discount[];
}>;

const kindLabels: Readonly<Record<DiscountKind, string>> = {
  DISCOUNT: "Discount",
  SCHOLARSHIP: "Scholarship",
  SIBLING: "Sibling discount",
  OTHER: "Other",
};

const statusLabels: Readonly<Record<DiscountStatus, string>> = {
  PENDING: "Waiting for approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

// "50%" or "৳300 a month"; a 100% discount is a full waiver.
const amountLabel = (discount: Pick<Discount, "type" | "value">): string => {
  if (discount.type === "PERCENTAGE") return discount.value === 100 ? "100% (free)" : `${discount.value}%`;
  return `${taka(discount.value)} taka a month`;
};

const periodLabel = (discount: Pick<Discount, "validFrom" | "validTo">): string =>
  discount.validTo ? `${discount.validFrom} to ${discount.validTo}` : `from ${discount.validFrom}, no end`;

// What the status column says.
// A stopped discount says so, with its last day.
const stateLabel = (discount: Pick<Discount, "status" | "timing" | "endedAt" | "validTo">): string => {
  if (discount.status !== "APPROVED") return statusLabels[discount.status];
  if (discount.endedAt) return `Stopped discount (last day ${discount.validTo ?? "—"})`;
  if (discount.timing === "UPCOMING") return "Approved, starts later";
  if (discount.timing === "OVER") return "Approved, over";
  return "Approved, in effect";
};

type FormText = { value: string; validFrom: string; validTo: string; reason: string };

// The first problem with the typed form, or null.
const formProblem = (type: DiscountType, headId: string | null, form: FormText): string | null => {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(form.value.trim()) || Number(form.value) <= 0) {
    return "Enter the discount as a number above 0, with at most two decimals.";
  }
  if (type === "PERCENTAGE" && Number(form.value) > 100) return "A percentage cannot be more than 100.";
  if (type === "FIXED_AMOUNT" && !headId) return "A fixed amount needs one fee head.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.validFrom)) return "Choose the start date.";
  if (form.validTo && form.validTo < form.validFrom) return "The end date is before the start date.";
  if (form.reason.trim().length < 3) return "Write the reason (at least 3 characters).";
  return null;
};

export type {
  Discount,
  DiscountInput,
  DiscountKind,
  DiscountPreview,
  DiscountStatus,
  DiscountStudent,
  DiscountTiming,
  DiscountType,
  FormText,
};
export { amountLabel, formProblem, kindLabels, periodLabel, stateLabel, statusLabels };
