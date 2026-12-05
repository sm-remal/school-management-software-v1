import { prisma } from "../lib/prisma";
import { AppError } from "./AppError";

// Payroll step 5 (Phase 10.5): once a branch's monthly payroll is submitted to
// Head Office or approved, what it was worked out from cannot change for that
// month: staff attendance, employee salaries, approved leave, and the advances
// on it. See docs/PAYROLL.md.

const lockedStatuses = ["SUBMITTED", "APPROVED", "FINALIZED", "PAID"] as const;

// The locked months (YYYY-MM) of a branch that overlap from..to. A null `to`
// means "from then on".
type LockedPayrollMonths = (
  branchId: string,
  from: Date,
  to: Date | null,
) => Promise<readonly string[]>;

const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

const prismaLockedPayrollMonths: LockedPayrollMonths = async (branchId, from, to) => {
  const runs = await prisma.payrollRun.findMany({
    where: { branchId, status: { in: [...lockedStatuses] } },
    select: { periodYear: true, periodMonth: true },
  });
  return runs
    .filter((run) => {
      const first = Date.UTC(run.periodYear, run.periodMonth - 1, 1);
      const last = Date.UTC(run.periodYear, run.periodMonth, 0);
      return last >= from.getTime() && (to === null || first <= to.getTime());
    })
    .map((run) => monthKey(run.periodYear, run.periodMonth))
    .sort();
};

// No lock lookups: used by services built with an injected (test) repository.
const noPayrollLocks: LockedPayrollMonths = async () => [];

// The months (YYYY-MM) of submitted payrolls that deduct any of these advance
// instalments. (An approved payroll's instalments are already DEDUCTED.)
type SubmittedInstalmentMonths = (instalmentIds: readonly string[]) => Promise<readonly string[]>;

const prismaSubmittedInstalmentMonths: SubmittedInstalmentMonths = async (instalmentIds) => {
  if (instalmentIds.length === 0) return [];
  const rows = await prisma.payrollItemComponent.findMany({
    where: {
      advanceInstalmentId: { in: [...instalmentIds] },
      payrollItem: { payrollRun: { status: "SUBMITTED" } },
    },
    select: {
      payrollItem: { select: { payrollRun: { select: { periodYear: true, periodMonth: true } } } },
    },
  });
  return [
    ...new Set(
      rows.map((row) =>
        monthKey(row.payrollItem.payrollRun.periodYear, row.payrollItem.payrollRun.periodMonth),
      ),
    ),
  ].sort();
};

const noSubmittedInstalments: SubmittedInstalmentMonths = async () => [];

const payrollMonthLocked = (months: readonly string[], what: string) =>
  new AppError(
    409,
    `The payroll for ${months.join(", ")} has been submitted or approved, so ${what} for that month cannot change. Head Office can return the payroll first.`,
    { code: "PAYROLL_MONTH_LOCKED", details: months },
  );

const assertPayrollMonthsOpen = async (
  lookup: LockedPayrollMonths,
  branchId: string,
  from: Date,
  to: Date | null,
  what: string,
): Promise<void> => {
  const months = await lookup(branchId, from, to);
  if (months.length > 0) throw payrollMonthLocked(months, what);
};

export type { LockedPayrollMonths, SubmittedInstalmentMonths };
export {
  assertPayrollMonthsOpen,
  lockedStatuses,
  noPayrollLocks,
  noSubmittedInstalments,
  payrollMonthLocked,
  prismaLockedPayrollMonths,
  prismaSubmittedInstalmentMonths,
};
