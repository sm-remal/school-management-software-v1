// Payroll, step 3 (Phase 10.3): salary advances and their monthly instalments
// (client decision 20, 2026-11-25: advances are deducted in instalments). Per
// branch. The server checks every rule; these helpers only shape the screen.

type PaymentMethod = "CASH" | "BANK" | "BKASH" | "NAGAD" | "ROCKET" | "CARD" | "CHEQUE" | "OTHER";
type AdvanceStatus = "ACTIVE" | "CLOSED" | "CANCELLED";
type InstalmentStatus = "PENDING" | "DEDUCTED" | "REPAID";

type InstalmentView = Readonly<{
  id: string | null;
  instalmentNo: number;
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
  share: number;
}>;

type GiveAdvanceInput = Readonly<{
  employeeId: string;
  amount: number;
  givenOn: string;
  method: PaymentMethod;
  reference: string | null;
  reason: string;
  instalmentCount: number;
  firstMonth: string;
}>;

const statusLabels: Readonly<Record<AdvanceStatus, string>> = {
  ACTIVE: "Running",
  CLOSED: "Paid back",
  CANCELLED: "Cancelled",
};

const instalmentLabels: Readonly<Record<InstalmentStatus, string>> = {
  PENDING: "Pending",
  DEDUCTED: "Deducted from salary",
  REPAID: "Paid back at once",
};

const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2027-03" → "Mar 2027".
const monthLabel = (month: string): string => {
  const [year, index] = month.split("-");
  return `${monthNames[Number(index) - 1] ?? index} ${year}`;
};

// The month after a date: the default first instalment.
const monthAfter = (date: string): string => {
  const [year, month] = date.split("-").map(Number);
  if (!year || !month) return "";
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
};

// A share of the net salary above half is worth a warning, not a refusal.
const heavyShare = (share: number): boolean => share > 50;

type GiveForm = Readonly<{
  employeeId: string;
  amount: string;
  givenOn: string;
  method: PaymentMethod;
  reference: string;
  reason: string;
  instalmentCount: string;
  firstMonth: string;
}>;

// The form as an API body, or the first problem.
const giveInput = (
  form: GiveForm,
): Readonly<{ input: GiveAdvanceInput; problem: null }> | Readonly<{ input: null; problem: string }> => {
  if (!form.employeeId) return { input: null, problem: "Choose an employee." };
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(form.amount.trim()) || Number(form.amount) <= 0) {
    return { input: null, problem: "Enter the amount, like 10000 or 10000.50." };
  }
  if (Number(form.amount) > 1_000_000) return { input: null, problem: "The amount can be at most 10,00,000." };
  const count = Number(form.instalmentCount);
  if (!Number.isInteger(count) || count < 1 || count > 36) {
    return { input: null, problem: "Instalments: a whole number from 1 to 36." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.givenOn)) return { input: null, problem: "Choose the date it is given." };
  if (!/^\d{4}-\d{2}$/.test(form.firstMonth)) return { input: null, problem: "Choose the first instalment month." };
  if (form.reason.trim().length < 3) return { input: null, problem: "Write the reason (at least 3 letters)." };
  return {
    input: {
      employeeId: form.employeeId,
      amount: Number(form.amount),
      givenOn: form.givenOn,
      method: form.method,
      reference: form.reference.trim() || null,
      reason: form.reason.trim(),
      instalmentCount: count,
      firstMonth: form.firstMonth,
    },
    problem: null,
  };
};

export type {
  AdvanceDetail,
  AdvancePreview,
  AdvanceStatus,
  AdvanceSummary,
  GiveAdvanceInput,
  GiveForm,
  InstalmentStatus,
  InstalmentView,
  PaymentMethod,
};
export { giveInput, heavyShare, instalmentLabels, monthAfter, monthLabel, statusLabels };
