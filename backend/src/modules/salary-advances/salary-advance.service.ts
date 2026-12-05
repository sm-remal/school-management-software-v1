import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { nextSequenceValue } from "../../utility/numberSequence";
import {
  noSubmittedInstalments,
  payrollMonthLocked,
  prismaSubmittedInstalmentMonths,
  type SubmittedInstalmentMonths,
} from "../../utility/payrollLock";
import {
  assignmentOn,
  employeeSalaryOn,
  prismaSalaryAssignmentRepository,
} from "../salary-assignments/salary-assignment.service";
import type {
  AdvanceDetail,
  AdvancePreview,
  AdvanceRow,
  AdvanceStatus,
  AdvanceSummary,
  AuditContext,
  GiveAdvanceInput,
  InstalmentView,
  PostponeInput,
  RepayInput,
  SalaryAdvanceRepository,
} from "./salary-advance.interface";

// Payroll, step 3 (Phase 10.3). Client decision 20 (2026-11-25): advances are
// deducted in instalments.
// - An advance is split into 1–36 equal monthly instalments in whole taka;
//   the last one takes what is left. No instalment may be larger than the
//   employee's net salary on the day the advance is given.
// - One ACTIVE advance per employee. An instalment can be postponed (it and
//   the later ones move a month), the rest can be paid back at once, and a
//   wrong advance can be cancelled while nothing has been recovered.
// - The monthly payroll (step 4) deducts the PENDING instalments of its month.
// See docs/PAYROLL.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());
const toNullable = (value: DecimalLike | null): number | null =>
  value === null ? null : toNumber(value);

const advanceSelect = {
  id: true,
  branchId: true,
  employeeId: true,
  advanceNo: true,
  amount: true,
  givenOn: true,
  method: true,
  reference: true,
  reason: true,
  status: true,
  repaidOn: true,
  repaidAmount: true,
  repaidMethod: true,
  repaidReference: true,
  cancelReason: true,
  cancelledAt: true,
  createdAt: true,
  employee: { select: { employeeNo: true, fullName: true } },
  createdBy: { select: { name: true } },
  repaidBy: { select: { name: true } },
  cancelledBy: { select: { name: true } },
  instalments: {
    select: { id: true, instalmentNo: true, month: true, amount: true, status: true },
    orderBy: { instalmentNo: "asc" },
  },
} as const;

type AdvanceRecord = Prisma.SalaryAdvanceGetPayload<{ select: typeof advanceSelect }>;

const toAdvance = (row: AdvanceRecord): AdvanceRow => ({
  id: row.id,
  branchId: row.branchId,
  employeeId: row.employeeId,
  employeeNo: row.employee.employeeNo,
  employeeName: row.employee.fullName,
  advanceNo: row.advanceNo,
  amount: toNumber(row.amount),
  givenOn: row.givenOn,
  method: row.method,
  reference: row.reference,
  reason: row.reason,
  status: row.status,
  repaidOn: row.repaidOn,
  repaidAmount: toNullable(row.repaidAmount),
  repaidMethod: row.repaidMethod,
  repaidReference: row.repaidReference,
  repaidByName: row.repaidBy?.name ?? null,
  cancelReason: row.cancelReason,
  cancelledByName: row.cancelledBy?.name ?? null,
  cancelledAt: row.cancelledAt,
  createdByName: row.createdBy?.name ?? null,
  createdAt: row.createdAt,
  instalments: row.instalments.map((instalment) => ({
    id: instalment.id,
    instalmentNo: instalment.instalmentNo,
    month: instalment.month,
    amount: toNumber(instalment.amount),
    status: instalment.status,
  })),
});

const nextMonth = (date: Date): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));

const prismaSalaryAdvanceRepository: SalaryAdvanceRepository = {
  async findEmployee(employeeId) {
    const row = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        branchId: true,
        employeeNo: true,
        fullName: true,
        status: true,
        joiningDate: true,
      },
    });
    return row ? { ...row, status: row.status === "ACTIVE" ? "ACTIVE" : "INACTIVE" } : null;
  },
  async netSalaryOn(branchId, employeeId, date) {
    const [assignments, components, scaleValues] = await Promise.all([
      prismaSalaryAssignmentRepository.listAssignments({ branchId, employeeId }),
      prismaSalaryAssignmentRepository.listComponents(),
      prismaSalaryAssignmentRepository.listScaleValues(),
    ]);
    const assignment = assignmentOn(assignments, employeeId, date);
    return assignment
      ? employeeSalaryOn(assignment, components, scaleValues, date).totals.net
      : null;
  },
  async listAdvances(filter) {
    const rows = await prisma.salaryAdvance.findMany({
      where: {
        branchId: filter.branchId,
        ...(filter.employeeId ? { employeeId: filter.employeeId } : {}),
      },
      select: advanceSelect,
    });
    return rows.map(toAdvance);
  },
  async findAdvance(advanceId) {
    const row = await prisma.salaryAdvance.findUnique({
      where: { id: advanceId },
      select: advanceSelect,
    });
    return row ? toAdvance(row) : null;
  },
  async createAdvance(data, actorId) {
    return prisma.$transaction(async (tx) => {
      const year = data.givenOn.getUTCFullYear();
      const serial = await nextSequenceValue(tx, "SALARY_ADVANCE", data.branchId, String(year));
      const created = await tx.salaryAdvance.create({
        data: {
          branchId: data.branchId,
          employeeId: data.employeeId,
          advanceNo: `ADV-${year}-${String(serial).padStart(4, "0")}`,
          amount: data.amount,
          givenOn: data.givenOn,
          method: data.method,
          reference: data.reference,
          reason: data.reason,
          createdById: actorId,
          instalments: { create: data.instalments.map((instalment) => ({ ...instalment })) },
        },
        select: { id: true },
      });
      return created.id;
    }, transactionOptions);
  },
  async postpone(advanceId, instalmentIds) {
    return prisma.$transaction(async (tx) => {
      const rows = await tx.salaryAdvanceInstalment.findMany({
        where: {
          advanceId,
          id: { in: [...instalmentIds] },
          status: "PENDING",
          advance: { status: "ACTIVE" },
        },
        select: { id: true, month: true },
      });
      if (rows.length !== instalmentIds.length) return false;
      // Latest first, so no two instalments share a month on the way.
      for (const row of [...rows].sort(
        (left, right) => right.month.getTime() - left.month.getTime(),
      )) {
        await tx.salaryAdvanceInstalment.update({
          where: { id: row.id },
          data: { month: nextMonth(row.month) },
        });
      }
      return true;
    }, transactionOptions);
  },
  async repay(advanceId, data, actorId) {
    return prisma.$transaction(async (tx) => {
      const closed = await tx.salaryAdvance.updateMany({
        where: { id: advanceId, status: "ACTIVE" },
        data: {
          status: "CLOSED",
          repaidOn: data.repaidOn,
          repaidAmount: data.repaidAmount,
          repaidMethod: data.method,
          repaidReference: data.reference,
          repaidById: actorId,
          repaidAt: new Date(),
        },
      });
      if (closed.count !== 1) return false;
      const pending = await tx.salaryAdvanceInstalment.aggregate({
        where: { advanceId, status: "PENDING" },
        _sum: { amount: true },
      });
      // The amount was worked out from the same instalments; refuse if one
      // was deducted meanwhile.
      if (toNumber(pending._sum.amount ?? 0) !== data.repaidAmount) {
        throw new AppError(409, "The advance changed meanwhile. Load it again.", {
          code: "SALARY_ADVANCE_CHANGED",
        });
      }
      await tx.salaryAdvanceInstalment.updateMany({
        where: { advanceId, status: "PENDING" },
        data: { status: "REPAID" },
      });
      return true;
    }, transactionOptions);
  },
  async cancel(advanceId, reason, actorId) {
    return prisma.$transaction(async (tx) => {
      const recovered = await tx.salaryAdvanceInstalment.count({
        where: { advanceId, status: { not: "PENDING" } },
      });
      if (recovered > 0) return false;
      const cancelled = await tx.salaryAdvance.updateMany({
        where: { id: advanceId, status: "ACTIVE" },
        data: {
          status: "CANCELLED",
          cancelReason: reason,
          cancelledById: actorId,
          cancelledAt: new Date(),
        },
      });
      return cancelled.count === 1;
    }, transactionOptions);
  },
};

// ------------------------------------------------------------ pure helpers

const cents = (value: number): number => Math.round(value * 100);
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const monthKey = (value: Date): string => value.toISOString().slice(0, 7);
const monthStart = (key: string): Date => asDate(`${key}-01`);

// Equal monthly instalments in whole taka; the last one takes the rest.
// Returns null when the amount is too small for that many instalments.
const splitInstalments = (
  amount: number,
  count: number,
  firstMonth: string,
): Readonly<{ instalmentNo: number; month: Date; amount: number }>[] | null => {
  const total = cents(amount);
  const each = Math.floor(total / 100 / count) * 100;
  if (each <= 0) return null;
  let month = monthStart(firstMonth);
  const rows: { instalmentNo: number; month: Date; amount: number }[] = [];
  for (let index = 1; index <= count; index += 1) {
    const share = index === count ? total - each * (count - 1) : each;
    rows.push({ instalmentNo: index, month, amount: share / 100 });
    month = nextMonth(month);
  }
  return rows;
};

const recoveredOf = (advance: AdvanceRow): number =>
  advance.instalments.reduce(
    (sum, instalment) => (instalment.status === "PENDING" ? sum : sum + cents(instalment.amount)),
    0,
  ) / 100;

const toSummary = (advance: AdvanceRow): AdvanceSummary => {
  const recovered = recoveredOf(advance);
  const next =
    advance.status === "ACTIVE"
      ? [...advance.instalments]
          .filter((instalment) => instalment.status === "PENDING")
          .sort((left, right) => left.month.getTime() - right.month.getTime())[0]
      : undefined;
  return {
    id: advance.id,
    advanceNo: advance.advanceNo,
    employee: {
      id: advance.employeeId,
      employeeNo: advance.employeeNo,
      fullName: advance.employeeName,
    },
    amount: advance.amount,
    givenOn: isoDate(advance.givenOn),
    status: advance.status,
    recovered,
    left: advance.status === "CANCELLED" ? 0 : (cents(advance.amount) - cents(recovered)) / 100,
    nextInstalment: next ? { month: monthKey(next.month), amount: next.amount } : null,
  };
};

const toDetail = (advance: AdvanceRow): AdvanceDetail => ({
  ...toSummary(advance),
  method: advance.method,
  reference: advance.reference,
  reason: advance.reason,
  createdByName: advance.createdByName,
  createdAt: advance.createdAt.toISOString(),
  repaid:
    advance.repaidOn && advance.repaidAmount !== null && advance.repaidMethod
      ? {
          on: isoDate(advance.repaidOn),
          amount: advance.repaidAmount,
          method: advance.repaidMethod,
          reference: advance.repaidReference,
          byName: advance.repaidByName,
        }
      : null,
  cancelled:
    advance.cancelledAt && advance.cancelReason
      ? {
          reason: advance.cancelReason,
          byName: advance.cancelledByName,
          at: advance.cancelledAt.toISOString(),
        }
      : null,
  instalments: [...advance.instalments]
    .sort((left, right) => left.instalmentNo - right.instalmentNo)
    .map((instalment) => ({
      id: instalment.id,
      instalmentNo: instalment.instalmentNo,
      month: monthKey(instalment.month),
      amount: instalment.amount,
      status: instalment.status,
    })),
});

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const advanceNotFound = () =>
  error(404, "SALARY_ADVANCE_NOT_FOUND", "The salary advance was not found");
const advanceChanged = () =>
  error(409, "SALARY_ADVANCE_CHANGED", "The advance changed meanwhile. Load it again.");

const isUniqueConflict = (value: unknown): boolean =>
  value instanceof Prisma.PrismaClientKnownRequestError && value.code === "P2002";

// ---------------------------------------------------------------- service

type SalaryAdvanceServiceOptions = Readonly<{
  repository?: SalaryAdvanceRepository;
  audit?: AuditServiceOptions;
  // Months of submitted payrolls that deduct given instalments (step 5).
  submittedInstalments?: SubmittedInstalmentMonths;
}>;

type ListFilter = Readonly<{ status?: AdvanceStatus | undefined; search?: string | undefined }>;

const createSalaryAdvanceService = (options: SalaryAdvanceServiceOptions = {}) => {
  const repository = options.repository ?? prismaSalaryAdvanceRepository;
  const submittedInstalments =
    options.submittedInstalments ??
    (options.repository ? noSubmittedInstalments : prismaSubmittedInstalmentMonths);

  const audit = (
    action: string,
    context: AuditContext,
    branchId: string,
    entityId: string,
    data: Readonly<{ before?: Record<string, unknown>; after?: Record<string, unknown> }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "payroll",
        branchId,
        entityType: "SalaryAdvance",
        entityId,
        ...(data.before ? { beforeData: data.before } : {}),
        ...(data.after ? { afterData: data.after } : {}),
      },
      options.audit,
    );

  const branchAdvance = async (branchId: string, advanceId: string): Promise<AdvanceRow> => {
    const advance = await repository.findAdvance(advanceId);
    if (!advance || advance.branchId !== branchId) throw advanceNotFound();
    return advance;
  };

  // A pending instalment on a payroll sent to Head Office keeps the advance
  // as it is until that payroll is approved or returned (payroll step 5).
  const assertNotSubmitted = async (advance: AdvanceRow) => {
    const months = await submittedInstalments(
      advance.instalments
        .filter((instalment) => instalment.status === "PENDING")
        .map((instalment) => instalment.id),
    );
    if (months.length > 0) throw payrollMonthLocked(months, `advance ${advance.advanceNo}`);
  };

  const list = async (branchId: string, filter: ListFilter): Promise<readonly AdvanceSummary[]> => {
    const text = filter.search?.trim().toLowerCase() ?? "";
    return (await repository.listAdvances({ branchId }))
      .filter((advance) => !filter.status || advance.status === filter.status)
      .filter(
        (advance) =>
          !text ||
          [advance.advanceNo, advance.employeeNo, advance.employeeName].some((value) =>
            value.toLowerCase().includes(text),
          ),
      )
      .sort(
        (left, right) =>
          right.givenOn.getTime() - left.givenOn.getTime() ||
          right.advanceNo.localeCompare(left.advanceNo, undefined, { numeric: true }),
      )
      .map(toSummary);
  };

  const detail = async (branchId: string, advanceId: string): Promise<AdvanceDetail> =>
    toDetail(await branchAdvance(branchId, advanceId));

  // Every check of a new advance; returns the instalments and the salary.
  const plan = async (branchId: string, input: GiveAdvanceInput) => {
    const employee = await repository.findEmployee(input.employeeId);
    if (!employee || employee.branchId !== branchId) {
      throw error(404, "SALARY_EMPLOYEE_NOT_FOUND", "The employee was not found in this branch");
    }
    if (employee.status !== "ACTIVE") {
      throw error(
        409,
        "SALARY_EMPLOYEE_INACTIVE",
        `${employee.fullName} is not an active employee`,
      );
    }
    const givenOn = asDate(input.givenOn);
    if (employee.joiningDate && givenOn.getTime() < employee.joiningDate.getTime()) {
      throw error(
        422,
        "SALARY_BEFORE_JOINING",
        `${employee.fullName} joined on ${isoDate(employee.joiningDate)}`,
      );
    }
    if (input.firstMonth < monthKey(givenOn)) {
      throw error(
        422,
        "SALARY_ADVANCE_INVALID",
        "The first instalment cannot be before the month the advance is given",
      );
    }
    const instalments = splitInstalments(input.amount, input.instalmentCount, input.firstMonth);
    if (!instalments) {
      throw error(
        422,
        "SALARY_ADVANCE_INVALID",
        "The amount is too small for that many instalments (at least 1 taka each)",
      );
    }
    const [netSalary, existing] = await Promise.all([
      repository.netSalaryOn(branchId, employee.id, givenOn),
      repository.listAdvances({ branchId, employeeId: employee.id }),
    ]);
    if (netSalary === null || netSalary <= 0) {
      throw error(
        409,
        "SALARY_ADVANCE_NO_SALARY",
        `${employee.fullName} has no salary on ${input.givenOn}. Give a pay scale first.`,
      );
    }
    const open = existing.find((advance) => advance.status === "ACTIVE");
    if (open) {
      throw error(
        409,
        "SALARY_ADVANCE_OPEN_EXISTS",
        `${employee.fullName} still has advance ${open.advanceNo} running`,
      );
    }
    const largest = Math.max(...instalments.map((instalment) => instalment.amount));
    if (largest > netSalary) {
      throw error(
        422,
        "SALARY_ADVANCE_TOO_HIGH",
        `An instalment of ${largest} taka is more than the net salary of ${netSalary} taka. Use more instalments.`,
      );
    }
    return { employee, givenOn, instalments, netSalary, largest };
  };

  const preview = async (branchId: string, input: GiveAdvanceInput): Promise<AdvancePreview> => {
    const { employee, instalments, netSalary, largest } = await plan(branchId, input);
    return {
      employee: { id: employee.id, employeeNo: employee.employeeNo, fullName: employee.fullName },
      amount: cents(input.amount) / 100,
      netSalary,
      instalments: instalments.map(
        (instalment): InstalmentView => ({
          id: null,
          instalmentNo: instalment.instalmentNo,
          month: monthKey(instalment.month),
          amount: instalment.amount,
          status: "PENDING",
        }),
      ),
      share: Math.round((largest / netSalary) * 1000) / 10,
    };
  };

  const give = async (
    branchId: string,
    input: GiveAdvanceInput,
    context: AuditContext,
  ): Promise<AdvanceDetail> => {
    const { employee, givenOn, instalments } = await plan(branchId, input);
    let advanceId: string;
    try {
      advanceId = await repository.createAdvance(
        {
          branchId,
          employeeId: employee.id,
          amount: cents(input.amount) / 100,
          givenOn,
          method: input.method,
          reference: input.reference?.trim() || null,
          reason: input.reason.trim(),
          instalments,
        },
        context.actorId,
      );
    } catch (caught) {
      if (isUniqueConflict(caught)) {
        throw error(
          409,
          "SALARY_ADVANCE_OPEN_EXISTS",
          `${employee.fullName} already has an advance running`,
        );
      }
      throw caught;
    }
    const saved = await branchAdvance(branchId, advanceId);
    await audit("SALARY_ADVANCE_GIVEN", context, branchId, saved.id, {
      after: {
        advanceNo: saved.advanceNo,
        employee: employee.employeeNo,
        amount: saved.amount,
        givenOn: input.givenOn,
        method: saved.method,
        reference: saved.reference,
        reason: saved.reason,
        instalments: instalments.map((instalment) => ({
          month: monthKey(instalment.month),
          amount: instalment.amount,
        })),
      },
    });
    return toDetail(saved);
  };

  // Moves the instalment of a month, and every later one, a month later.
  const postpone = async (
    branchId: string,
    advanceId: string,
    input: PostponeInput,
    context: AuditContext,
  ): Promise<AdvanceDetail> => {
    const advance = await branchAdvance(branchId, advanceId);
    if (advance.status !== "ACTIVE") {
      throw error(409, "SALARY_ADVANCE_NOT_ACTIVE", `Advance ${advance.advanceNo} is not running`);
    }
    const target = advance.instalments.find(
      (instalment) => monthKey(instalment.month) === input.month,
    );
    if (target?.status !== "PENDING") {
      throw error(
        422,
        "SALARY_ADVANCE_INVALID",
        `Advance ${advance.advanceNo} has no pending instalment in ${input.month}`,
      );
    }
    const moving = advance.instalments.filter(
      (instalment) => instalment.month.getTime() >= target.month.getTime(),
    );
    if (moving.some((instalment) => instalment.status !== "PENDING")) {
      throw advanceChanged();
    }
    await assertNotSubmitted(advance);
    if (
      !(await repository.postpone(
        advance.id,
        moving.map((instalment) => instalment.id),
      ))
    ) {
      throw advanceChanged();
    }
    const saved = await branchAdvance(branchId, advanceId);
    await audit("SALARY_ADVANCE_RESCHEDULED", context, branchId, advance.id, {
      before: {
        advanceNo: advance.advanceNo,
        months: moving.map((instalment) => monthKey(instalment.month)),
      },
      after: {
        reason: input.reason.trim(),
        months: moving.map((instalment) => monthKey(nextMonth(instalment.month))),
      },
    });
    return toDetail(saved);
  };

  // The employee pays back everything still pending, at once.
  const repay = async (
    branchId: string,
    advanceId: string,
    input: RepayInput,
    context: AuditContext,
  ): Promise<AdvanceDetail> => {
    const advance = await branchAdvance(branchId, advanceId);
    if (advance.status !== "ACTIVE") {
      throw error(409, "SALARY_ADVANCE_NOT_ACTIVE", `Advance ${advance.advanceNo} is not running`);
    }
    const repaidOn = asDate(input.repaidOn);
    if (repaidOn.getTime() < advance.givenOn.getTime()) {
      throw error(
        422,
        "SALARY_ADVANCE_INVALID",
        "It cannot be paid back before the advance was given",
      );
    }
    const pending = advance.instalments.filter((instalment) => instalment.status === "PENDING");
    const amount = pending.reduce((sum, instalment) => sum + cents(instalment.amount), 0) / 100;
    if (amount <= 0) throw advanceChanged();
    await assertNotSubmitted(advance);
    const reference = input.reference?.trim() || null;
    if (
      !(await repository.repay(
        advance.id,
        { repaidOn, repaidAmount: amount, method: input.method, reference },
        context.actorId,
      ))
    ) {
      throw advanceChanged();
    }
    const saved = await branchAdvance(branchId, advanceId);
    await audit("SALARY_ADVANCE_REPAID", context, branchId, advance.id, {
      after: {
        advanceNo: advance.advanceNo,
        repaidOn: input.repaidOn,
        amount,
        method: input.method,
        reference,
        note: input.note?.trim() || null,
        months: pending.map((instalment) => monthKey(instalment.month)),
      },
    });
    return toDetail(saved);
  };

  // A wrong entry, before anything was deducted or paid back.
  const cancel = async (
    branchId: string,
    advanceId: string,
    reason: string,
    context: AuditContext,
  ): Promise<AdvanceDetail> => {
    const advance = await branchAdvance(branchId, advanceId);
    if (advance.status !== "ACTIVE") {
      throw error(409, "SALARY_ADVANCE_NOT_ACTIVE", `Advance ${advance.advanceNo} is not running`);
    }
    if (recoveredOf(advance) > 0) {
      throw error(
        409,
        "SALARY_ADVANCE_RECOVERED",
        "Part of this advance has been recovered, so it cannot be cancelled",
      );
    }
    await assertNotSubmitted(advance);
    if (!(await repository.cancel(advance.id, reason.trim(), context.actorId))) {
      throw advanceChanged();
    }
    const saved = await branchAdvance(branchId, advanceId);
    await audit("SALARY_ADVANCE_CANCELLED", context, branchId, advance.id, {
      before: { advanceNo: advance.advanceNo, status: advance.status, amount: advance.amount },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return toDetail(saved);
  };

  return { cancel, detail, give, list, postpone, preview, repay };
};

const salaryAdvanceService = createSalaryAdvanceService();

export type { SalaryAdvanceServiceOptions };
export {
  createSalaryAdvanceService,
  prismaSalaryAdvanceRepository,
  salaryAdvanceService,
  splitInstalments,
};
