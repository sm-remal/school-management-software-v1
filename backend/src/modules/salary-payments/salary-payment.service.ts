import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type { RunStatus } from "../payroll-runs/payroll-run.interface";
import { prismaPayrollRunRepository, toItemView } from "../payroll-runs/payroll-run.service";
import type {
  AuditContext,
  PayableItem,
  PayInput,
  PayResult,
  Payslip,
  SalaryPaymentRepository,
} from "./salary-payment.interface";

// Payroll, step 6 (Phase 10.6).
// - Salaries of an APPROVED (or FINALIZED) payroll are paid, each employee's
//   whole net at once; a line with net 0 has nothing to pay.
// - The paid date is not before the approval date nor after today.
// - The first payment makes the payroll FINALIZED; paying every line above 0
//   makes it PAID. A wrong payment is reversed with a reason (kept), and the
//   payroll goes back to FINALIZED, or APPROVED when nothing is paid.
// - Payslips are worked out from the payroll's snapshot.
// See docs/PAYROLL.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;
const payableStatuses: readonly RunStatus[] = ["APPROVED", "FINALIZED", "PAID"];

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());

// The run's status from what is paid: PAID when every line above 0 is paid,
// FINALIZED when something is paid, APPROVED when nothing is.
const statusFor = (lines: readonly Readonly<{ net: number; paid: boolean }>[]): RunStatus => {
  const due = lines.filter((line) => line.net > 0);
  if (due.length > 0 && due.every((line) => line.paid)) return "PAID";
  return due.some((line) => line.paid) ? "FINALIZED" : "APPROVED";
};

const runLines = async (
  tx: Pick<typeof prisma, "payrollItem">,
  runId: string,
): Promise<{ net: number; paid: boolean }[]> => {
  const items = await tx.payrollItem.findMany({
    where: { payrollRunId: runId },
    select: { netSalary: true, payments: { where: { status: "COMPLETED" }, select: { id: true } } },
  });
  return items.map((item) => ({ net: toNumber(item.netSalary), paid: item.payments.length > 0 }));
};

const prismaSalaryPaymentRepository: SalaryPaymentRepository = {
  async listPayableRuns(branchId) {
    const runs = await prisma.payrollRun.findMany({
      where: { branchId, status: { in: ["APPROVED", "FINALIZED", "PAID"] } },
      select: {
        periodYear: true,
        periodMonth: true,
        status: true,
        employeeCount: true,
        totalNet: true,
        items: {
          select: {
            netSalary: true,
            payments: { where: { status: "COMPLETED" }, select: { id: true } },
          },
        },
      },
    });
    return runs.map((run) => {
      const due = run.items.filter((item) => toNumber(item.netSalary) > 0);
      const unpaid = due.filter((item) => item.payments.length === 0);
      return {
        month: `${run.periodYear}-${String(run.periodMonth).padStart(2, "0")}`,
        status: run.status,
        employeeCount: run.employeeCount,
        totalNet: toNumber(run.totalNet),
        paidCount: due.length - unpaid.length,
        unpaidCount: unpaid.length,
        unpaidTotal:
          unpaid.reduce((sum, item) => sum + Math.round(toNumber(item.netSalary) * 100), 0) / 100,
      };
    });
  },
  async findRun(branchId, year, month) {
    return prisma.payrollRun.findUnique({
      where: {
        branchId_periodYear_periodMonth: { branchId, periodYear: year, periodMonth: month },
      },
      select: {
        id: true,
        branchId: true,
        periodYear: true,
        periodMonth: true,
        status: true,
        approvedAt: true,
      },
    });
  },
  async listItems(runId) {
    const rows = await prisma.payrollItem.findMany({
      where: { payrollRunId: runId },
      select: {
        id: true,
        employeeId: true,
        netSalary: true,
        employee: { select: { employeeNo: true, fullName: true } },
        payments: { where: { status: "COMPLETED" }, select: { id: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      employeeId: row.employeeId,
      employeeNo: row.employee.employeeNo,
      fullName: row.employee.fullName,
      netSalary: toNumber(row.netSalary),
      paid: row.payments.length > 0,
    }));
  },
  async recordPayments(runId, payments, details, actorId) {
    try {
      return await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ status: string; branchId: string }[]>`
          SELECT "status"::text AS "status", "branchId"::text AS "branchId"
          FROM "PayrollRun" WHERE "id" = ${runId}::uuid FOR UPDATE`;
        const run = locked[0];
        if (!run || !payableStatuses.some((status) => status === run.status)) return null;
        const now = new Date();
        await tx.salaryPayment.createMany({
          data: payments.map((payment) => ({
            branchId: run.branchId,
            payrollItemId: payment.itemId,
            amount: payment.amount,
            method: details.method,
            reference: details.reference,
            status: "COMPLETED" as const,
            paidOn: details.paidOn,
            paidAt: now,
            paidById: actorId,
          })),
        });
        const status = statusFor(await runLines(tx, runId));
        await tx.payrollRun.update({
          where: { id: runId },
          data: {
            status,
            ...(run.status === "APPROVED" ? { finalizedAt: now, finalizedById: actorId } : {}),
          },
        });
        return status;
      }, transactionOptions);
    } catch (caught) {
      // Another payment for the same line got there first (partial unique).
      if (caught instanceof Error && "code" in caught && caught.code === "P2002") return null;
      throw caught;
    }
  },
  async findPayment(paymentId) {
    const row = await prisma.salaryPayment.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        branchId: true,
        amount: true,
        method: true,
        reference: true,
        paidOn: true,
        status: true,
        payrollItem: {
          select: {
            payrollRun: { select: { id: true, periodYear: true, periodMonth: true } },
            employee: { select: { employeeNo: true, fullName: true } },
          },
        },
      },
    });
    return row
      ? {
          id: row.id,
          branchId: row.branchId,
          runId: row.payrollItem.payrollRun.id,
          periodYear: row.payrollItem.payrollRun.periodYear,
          periodMonth: row.payrollItem.payrollRun.periodMonth,
          employeeNo: row.payrollItem.employee.employeeNo,
          fullName: row.payrollItem.employee.fullName,
          amount: toNumber(row.amount),
          method: row.method,
          reference: row.reference,
          paidOn: row.paidOn,
          status: row.status,
        }
      : null;
  },
  async reversePayment(paymentId, reason, actorId) {
    return prisma.$transaction(async (tx) => {
      const payment = await tx.salaryPayment.findUnique({
        where: { id: paymentId },
        select: { payrollItem: { select: { payrollRunId: true } } },
      });
      if (!payment) return null;
      const runId = payment.payrollItem.payrollRunId;
      await tx.$queryRaw`SELECT "id" FROM "PayrollRun" WHERE "id" = ${runId}::uuid FOR UPDATE`;
      const reversed = await tx.salaryPayment.updateMany({
        where: { id: paymentId, status: "COMPLETED" },
        data: {
          status: "REVERSED",
          reversedAt: new Date(),
          reversedById: actorId,
          reverseReason: reason,
        },
      });
      if (reversed.count !== 1) return null;
      const status = statusFor(await runLines(tx, runId));
      await tx.payrollRun.update({
        where: { id: runId },
        data: {
          status,
          ...(status === "APPROVED" ? { finalizedAt: null, finalizedById: null } : {}),
        },
      });
      return status;
    }, transactionOptions);
  },
};

// ------------------------------------------------------------ pure helpers

const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const dhakaDate = (value: Date): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(value);
const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;
const cents = (value: number): number => Math.round(value * 100);

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const changed = () =>
  error(409, "PAYROLL_CHANGED", "The payroll changed meanwhile. Load it again.");

// ---------------------------------------------------------------- service

type SalaryPaymentServiceOptions = Readonly<{
  repository?: SalaryPaymentRepository;
  audit?: AuditServiceOptions;
  today?: () => string;
}>;

const createSalaryPaymentService = (options: SalaryPaymentServiceOptions = {}) => {
  const repository = options.repository ?? prismaSalaryPaymentRepository;
  const today = options.today ?? (() => dhakaDate(new Date()));

  const audit = (
    action: string,
    context: AuditContext,
    branchId: string,
    entityType: string,
    entityId: string,
    data: Readonly<{ before?: Record<string, unknown>; after?: Record<string, unknown> }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "payroll",
        branchId,
        entityType,
        entityId,
        ...(data.before ? { beforeData: data.before } : {}),
        ...(data.after ? { afterData: data.after } : {}),
      },
      options.audit,
    );

  // Records salaries paid for some (or all unpaid) employees of a payroll.
  const pay = async (
    branchId: string,
    month: string,
    input: PayInput,
    context: AuditContext,
  ): Promise<PayResult> => {
    const [year, number] = month.split("-").map(Number) as [number, number];
    const run = await repository.findRun(branchId, year, number);
    if (!run) throw error(404, "PAYROLL_RUN_NOT_FOUND", `There is no payroll for ${month}`);
    if (!payableStatuses.includes(run.status)) {
      throw error(
        409,
        "PAYROLL_NOT_APPROVED",
        "Salaries can be paid only after Head Office approves the payroll",
      );
    }
    const approvedOn = run.approvedAt ? dhakaDate(run.approvedAt) : null;
    if (approvedOn && input.paidOn < approvedOn) {
      throw error(
        422,
        "SALARY_PAY_INVALID",
        `The payroll was approved on ${approvedOn}; salaries cannot be paid before that`,
      );
    }
    if (input.paidOn > today()) {
      throw error(422, "SALARY_PAY_INVALID", "The paid date cannot be in the future");
    }
    const items = await repository.listItems(run.id);
    const problems: string[] = [];
    let chosen: PayableItem[];
    if (input.itemIds === null) {
      chosen = items.filter((item) => !item.paid && item.netSalary > 0);
    } else {
      const byId = new Map(items.map((item) => [item.id, item]));
      chosen = [];
      for (const id of new Set(input.itemIds)) {
        const item = byId.get(id);
        if (!item) problems.push(`Line ${id} is not on this payroll.`);
        else if (item.paid) problems.push(`${item.fullName} (${item.employeeNo}) is already paid.`);
        else if (item.netSalary <= 0) {
          problems.push(`${item.fullName} (${item.employeeNo}) has nothing to pay.`);
        } else chosen.push(item);
      }
    }
    if (problems.length > 0) {
      throw error(422, "SALARY_PAY_INVALID", "Some salaries cannot be paid", problems);
    }
    if (chosen.length === 0) {
      throw error(422, "SALARY_PAY_NOTHING", "Every salary of this payroll is already paid");
    }
    const reference = input.reference?.trim() || null;
    const status = await repository.recordPayments(
      run.id,
      chosen.map((item) => ({ itemId: item.id, amount: item.netSalary })),
      { method: input.method, paidOn: asDate(input.paidOn), reference },
      context.actorId,
    );
    if (!status) throw changed();
    const total = chosen.reduce((sum, item) => sum + cents(item.netSalary), 0) / 100;
    await audit("SALARY_PAID", context, branchId, "PayrollRun", run.id, {
      before: { runStatus: run.status },
      after: {
        month,
        method: input.method,
        paidOn: input.paidOn,
        reference,
        employees: chosen.map((item) => ({ employee: item.employeeNo, amount: item.netSalary })),
        total,
        runStatus: status,
      },
    });
    return { paid: chosen.length, total, runStatus: status };
  };

  // A wrong payment record is reversed with a reason; the salary is unpaid
  // again.
  const reverse = async (
    branchId: string,
    paymentId: string,
    reason: string,
    context: AuditContext,
  ): Promise<Readonly<{ runStatus: RunStatus }>> => {
    const payment = await repository.findPayment(paymentId);
    if (!payment || payment.branchId !== branchId) {
      throw error(404, "SALARY_PAYMENT_NOT_FOUND", "The salary payment was not found");
    }
    if (payment.status !== "COMPLETED") {
      throw error(409, "SALARY_PAYMENT_NOT_COMPLETED", "Only a completed payment can be reversed");
    }
    const status = await repository.reversePayment(paymentId, reason.trim(), context.actorId);
    if (!status) throw changed();
    await audit("SALARY_PAYMENT_REVERSED", context, branchId, "SalaryPayment", payment.id, {
      before: {
        month: monthKey(payment.periodYear, payment.periodMonth),
        employee: payment.employeeNo,
        amount: payment.amount,
        method: payment.method,
        reference: payment.reference,
        paidOn: payment.paidOn ? isoDate(payment.paidOn) : null,
        status: "COMPLETED",
      },
      after: { status: "REVERSED", reason: reason.trim(), runStatus: status },
    });
    return { runStatus: status };
  };

  // An employee's payslips: every approved (or later) payroll of the branch
  // that pays them, newest first.
  const payslips = async (branchId: string, employeeId: string): Promise<readonly Payslip[]> => {
    const [branch, runs, advancesLeft] = await Promise.all([
      prismaPayrollRunRepository.findBranch(branchId),
      prismaPayrollRunRepository.listRuns(branchId),
      prismaPayrollRunRepository.advancesLeft(branchId),
    ]);
    if (!branch) throw error(404, "BRANCH_NOT_FOUND", "The branch was not found");
    const approved = runs
      .filter((run) => payableStatuses.includes(run.status))
      .sort(
        (left, right) => right.periodYear - left.periodYear || right.periodMonth - left.periodMonth,
      )
      .slice(0, 24);
    const found: Payslip[] = [];
    for (const run of approved) {
      const item = (await prismaPayrollRunRepository.listItems(run.id)).find(
        (entry) => entry.employeeId === employeeId,
      );
      if (!item) continue;
      const month = monthKey(run.periodYear, run.periodMonth);
      found.push({
        month,
        heading: [branch.organizationName, branch.name, `Payslip — ${month}`],
        runStatus: run.status,
        item: toItemView(item, advancesLeft.get(employeeId) ?? 0),
      });
    }
    return found;
  };

  // The branch's approved payrolls with what is still to pay: the months still
  // owing first (oldest first), then fully paid ones (newest first).
  const payableRuns = async (branchId: string) =>
    [...(await repository.listPayableRuns(branchId))].sort((left, right) => {
      const leftOwing = left.unpaidCount > 0;
      const rightOwing = right.unpaidCount > 0;
      if (leftOwing !== rightOwing) return leftOwing ? -1 : 1;
      return leftOwing
        ? left.month.localeCompare(right.month)
        : right.month.localeCompare(left.month);
    });

  return { pay, payableRuns, payslips, reverse };
};

const salaryPaymentService = createSalaryPaymentService();

export type { SalaryPaymentServiceOptions };
export {
  createSalaryPaymentService,
  prismaSalaryPaymentRepository,
  salaryPaymentService,
  statusFor,
};
