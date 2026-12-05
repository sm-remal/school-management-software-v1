import { randomUUID } from "node:crypto";
import type { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type { AssignmentRow } from "../salary-assignments/salary-assignment.interface";
import {
  assignmentOn,
  employeeSalaryOn,
  prismaSalaryAssignmentRepository,
} from "../salary-assignments/salary-assignment.service";
import {
  BASIC_CODE,
  type SalaryComponent,
  type SalaryValueRow,
} from "../salary-setup/salary-setup.interface";
import { staffAttendanceService } from "../staff-attendance/staff-attendance.service";
import type {
  AttendanceCounts,
  AuditContext,
  ItemRow,
  ItemSave,
  ItemView,
  PayrollEmployee,
  PayrollLine,
  PayrollRunRepository,
  PayrollSnapshot,
  PendingInstalment,
  RunDetail,
  RunRow,
  RunSummary,
  SubmittedSummary,
} from "./payroll-run.interface";

// Payroll, step 4 (Phase 10.4). Client decision 20 (2026-11-25):
// - Pay is by the days of the month: each run of days with the same salary
//   pays salary × days / days in the month (joining, leaving and mid-month
//   changes).
// - An absence (an Absent mark, or a day of approved unpaid leave) deducts the
//   month's full basic / 30; every 3 late days count as 1 absence, and the
//   rest are dropped. Unmarked working days are not deducted but warned about.
// - The month's PENDING instalments of running advances are deducted; they
//   are marked DEDUCTED on approval (step 5), not here.
// - Component deductions first, then the absence, then advances; the net
//   never goes below 0. Amounts are whole taka (instalments keep their own).
// A run is only for a month that has ended, and can be recalculated or
// deleted until it is submitted.
// Step 5 (Phase 10.5, decision 22): the branch submits a calculated payroll
// (and may withdraw it); Head Office approves or returns it, and may revoke an
// approval before salaries are paid. Approving marks the advance instalments
// DEDUCTED and closes paid-off advances. Earlier pending instalments are
// deducted too. See docs/PAYROLL.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;
const DAY_MS = 86_400_000;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());

const runSelect = {
  id: true,
  branchId: true,
  periodYear: true,
  periodMonth: true,
  status: true,
  totalGross: true,
  totalDeduction: true,
  totalNet: true,
  employeeCount: true,
  warningCount: true,
  calculatedAt: true,
  calculatedBy: { select: { name: true } },
  submittedAt: true,
  submittedBy: { select: { name: true } },
  submitNote: true,
  returnedAt: true,
  returnedBy: { select: { name: true } },
  returnReason: true,
  approvedAt: true,
  approvedBy: { select: { name: true } },
} as const;

type RunRecord = Prisma.PayrollRunGetPayload<{ select: typeof runSelect }>;

const toRun = (row: RunRecord): RunRow => ({
  id: row.id,
  branchId: row.branchId,
  periodYear: row.periodYear,
  periodMonth: row.periodMonth,
  status: row.status,
  totalGross: toNumber(row.totalGross),
  totalDeduction: toNumber(row.totalDeduction),
  totalNet: toNumber(row.totalNet),
  employeeCount: row.employeeCount,
  warningCount: row.warningCount,
  calculatedAt: row.calculatedAt,
  calculatedByName: row.calculatedBy?.name ?? null,
  submittedAt: row.submittedAt,
  submittedByName: row.submittedBy?.name ?? null,
  submitNote: row.submitNote,
  returnedAt: row.returnedAt,
  returnedByName: row.returnedBy?.name ?? null,
  returnReason: row.returnReason,
  approvedAt: row.approvedAt,
  approvedByName: row.approvedBy?.name ?? null,
});

const openStatuses = ["DRAFT", "CALCULATED"] as const;

class PayrollChangedError extends AppError {
  constructor(message: string) {
    super(409, message, { code: "PAYROLL_CHANGED" });
  }
}

const prismaPayrollRunRepository: PayrollRunRepository = {
  async findBranch(branchId) {
    const row = await prisma.branch.findUnique({
      where: { id: branchId },
      select: { name: true, organization: { select: { name: true } } },
    });
    return row ? { name: row.name, organizationName: row.organization.name } : null;
  },
  async listEmployees(branchId, from, to) {
    const rows = await prisma.employee.findMany({
      where: {
        branchId,
        AND: [
          { OR: [{ joiningDate: null }, { joiningDate: { lte: to } }] },
          { OR: [{ leavingDate: null }, { leavingDate: { gte: from } }] },
          { OR: [{ status: "ACTIVE" }, { leavingDate: { gte: from } }] },
        ],
      },
      select: {
        id: true,
        employeeNo: true,
        fullName: true,
        employeeType: true,
        joiningDate: true,
        leavingDate: true,
        designation: { select: { name: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      employeeNo: row.employeeNo,
      fullName: row.fullName,
      employeeType: row.employeeType,
      designationName: row.designation?.name ?? null,
      joiningDate: row.joiningDate,
      leavingDate: row.leavingDate,
    }));
  },
  async attendance(branchId, month) {
    const summary = await staffAttendanceService.getMonthlySummary(branchId, month);
    return new Map(
      summary.employees.map((row) => [
        row.employeeId,
        {
          workingDays: row.workingDays,
          absent: row.absent,
          late: row.late,
          unpaidLeaveDays: row.unpaidLeaveDays,
          absentOnUnpaidLeave: row.absentOnUnpaidLeave,
          unmarked: row.unmarked,
        },
      ]),
    );
  },
  listAssignments: (branchId) => prismaSalaryAssignmentRepository.listAssignments({ branchId }),
  listComponents: () => prismaSalaryAssignmentRepository.listComponents(),
  listScaleValues: () => prismaSalaryAssignmentRepository.listScaleValues(),
  async listPayScales() {
    return (await prismaSalaryAssignmentRepository.listPayScales()).map((scale) => ({
      id: scale.id,
      name: scale.name,
    }));
  },
  async pendingInstalments(branchId, month) {
    const rows = await prisma.salaryAdvanceInstalment.findMany({
      where: {
        // Due by this month, including earlier ones left pending...
        month: { lte: month },
        status: "PENDING",
        advance: { status: "ACTIVE", branchId },
        // ...that no other month's payroll already takes.
        OR: [
          { payrollLine: null },
          {
            payrollLine: {
              payrollItem: {
                payrollRun: {
                  branchId,
                  periodYear: month.getUTCFullYear(),
                  periodMonth: month.getUTCMonth() + 1,
                },
              },
            },
          },
        ],
      },
      select: {
        id: true,
        instalmentNo: true,
        amount: true,
        advance: { select: { advanceNo: true, employeeId: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      advanceNo: row.advance.advanceNo,
      employeeId: row.advance.employeeId,
      instalmentNo: row.instalmentNo,
      amount: toNumber(row.amount),
    }));
  },
  async listRuns(branchId) {
    const rows = await prisma.payrollRun.findMany({ where: { branchId }, select: runSelect });
    return rows.map(toRun);
  },
  async findRun(branchId, year, month) {
    const row = await prisma.payrollRun.findUnique({
      where: {
        branchId_periodYear_periodMonth: { branchId, periodYear: year, periodMonth: month },
      },
      select: runSelect,
    });
    return row ? toRun(row) : null;
  },
  async listItems(runId) {
    const rows = await prisma.payrollItem.findMany({
      where: { payrollRunId: runId },
      select: {
        id: true,
        employeeId: true,
        basicSalary: true,
        grossSalary: true,
        totalDeduction: true,
        netSalary: true,
        calculationSnapshot: true,
        components: {
          select: {
            lineType: true,
            componentId: true,
            advanceInstalmentId: true,
            componentName: true,
            amount: true,
            isAddition: true,
          },
        },
        payments: {
          where: { status: "COMPLETED" },
          select: {
            id: true,
            amount: true,
            method: true,
            reference: true,
            paidOn: true,
            paidBy: { select: { name: true } },
          },
        },
      },
    });
    return rows.map((row) => {
      const payment = row.payments[0];
      return {
        id: row.id,
        employeeId: row.employeeId,
        basicSalary: toNumber(row.basicSalary),
        grossSalary: toNumber(row.grossSalary),
        totalDeduction: toNumber(row.totalDeduction),
        netSalary: toNumber(row.netSalary),
        snapshot: row.calculationSnapshot as unknown as PayrollSnapshot,
        lines: row.components.map((line) => ({ ...line, amount: toNumber(line.amount) })),
        payment: payment
          ? {
              id: payment.id,
              amount: toNumber(payment.amount),
              method: payment.method,
              reference: payment.reference,
              paidOn: payment.paidOn ? payment.paidOn.toISOString().slice(0, 10) : "",
              paidByName: payment.paidBy?.name ?? null,
            }
          : null,
      };
    });
  },
  async advancesLeft(branchId) {
    const rows = await prisma.salaryAdvanceInstalment.findMany({
      where: { status: "PENDING", advance: { status: "ACTIVE", branchId } },
      select: { amount: true, advance: { select: { employeeId: true } } },
    });
    const left = new Map<string, number>();
    for (const row of rows) {
      const id = row.advance.employeeId;
      left.set(
        id,
        (Math.round((left.get(id) ?? 0) * 100) + Math.round(toNumber(row.amount) * 100)) / 100,
      );
    }
    return left;
  },
  async saveRun(data, actorId) {
    return prisma.$transaction(async (tx) => {
      const key = {
        branchId_periodYear_periodMonth: {
          branchId: data.branchId,
          periodYear: data.periodYear,
          periodMonth: data.periodMonth,
        },
      };
      const existing = await tx.payrollRun.findUnique({ where: key, select: { id: true } });
      let runId: string;
      if (existing) {
        // Lock the run so two calculations cannot interleave.
        const locked = await tx.$queryRaw<{ status: string }[]>`
          SELECT "status"::text AS "status" FROM "PayrollRun" WHERE "id" = ${existing.id}::uuid FOR UPDATE`;
        if (!openStatuses.some((status) => status === locked[0]?.status)) return null;
        await tx.payrollItem.deleteMany({ where: { payrollRunId: existing.id } });
        runId = existing.id;
      } else {
        runId = (
          await tx.payrollRun.create({
            data: {
              branchId: data.branchId,
              periodYear: data.periodYear,
              periodMonth: data.periodMonth,
              status: "DRAFT",
            },
            select: { id: true },
          })
        ).id;
      }
      const items = data.items.map((item) => ({ ...item, id: randomUUID() }));
      if (items.length > 0) {
        await tx.payrollItem.createMany({
          data: items.map((item) => ({
            id: item.id,
            branchId: data.branchId,
            payrollRunId: runId,
            employeeId: item.employeeId,
            basicSalary: item.basicSalary,
            grossSalary: item.grossSalary,
            totalDeduction: item.totalDeduction,
            netSalary: item.netSalary,
            calculationSnapshot: item.snapshot as unknown as Prisma.InputJsonValue,
          })),
        });
        const lines = items.flatMap((item) =>
          item.lines.map((line) => ({ ...line, payrollItemId: item.id })),
        );
        if (lines.length > 0) await tx.payrollItemComponent.createMany({ data: lines });
      }
      await tx.payrollRun.update({
        where: { id: runId },
        data: {
          status: "CALCULATED",
          totalGross: data.totalGross,
          totalDeduction: data.totalDeduction,
          totalNet: data.totalNet,
          employeeCount: items.length,
          warningCount: data.warningCount,
          calculatedAt: new Date(),
          calculatedById: actorId,
        },
      });
      return runId;
    }, transactionOptions);
  },
  async deleteRun(runId) {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT "status"::text AS "status" FROM "PayrollRun" WHERE "id" = ${runId}::uuid FOR UPDATE`;
      if (!openStatuses.some((status) => status === locked[0]?.status)) return false;
      await tx.payrollItem.deleteMany({ where: { payrollRunId: runId } });
      await tx.payrollRun.delete({ where: { id: runId } });
      return true;
    }, transactionOptions);
  },
  async listSubmitted() {
    const rows = await prisma.payrollRun.findMany({
      where: { status: "SUBMITTED" },
      select: { ...runSelect, branch: { select: { name: true } } },
    });
    return rows.map((row) => ({ ...toRun(row), branchName: row.branch.name }));
  },
  async transition(runId, from, data) {
    const changed = await prisma.payrollRun.updateMany({
      where: { id: runId, status: from },
      data,
    });
    return changed.count === 1;
  },
  async approve(runId, actorId) {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        { status: string; periodYear: number; periodMonth: number }[]
      >`
        SELECT "status"::text AS "status", "periodYear", "periodMonth"
        FROM "PayrollRun" WHERE "id" = ${runId}::uuid FOR UPDATE`;
      const run = locked[0];
      if (run?.status !== "SUBMITTED") return null;
      const runMonth = Date.UTC(run.periodYear, run.periodMonth - 1, 1);
      const lines = await tx.payrollItemComponent.findMany({
        where: { lineType: "ADVANCE", payrollItem: { payrollRunId: runId } },
        select: {
          amount: true,
          advanceInstalment: {
            select: {
              id: true,
              instalmentNo: true,
              month: true,
              amount: true,
              status: true,
              advance: { select: { id: true, advanceNo: true, status: true } },
            },
          },
        },
      });
      const instalments = lines.flatMap((line) =>
        line.advanceInstalment ? [{ ...line.advanceInstalment, lineAmount: line.amount }] : [],
      );
      for (const instalment of instalments) {
        if (
          instalment.status !== "PENDING" ||
          instalment.advance.status !== "ACTIVE" ||
          instalment.month.getTime() > runMonth ||
          toNumber(instalment.amount) !== toNumber(instalment.lineAmount)
        ) {
          throw new PayrollChangedError(
            `Advance ${instalment.advance.advanceNo} changed after this payroll was calculated. Return it so the branch can recalculate.`,
          );
        }
      }
      if (instalments.length > 0) {
        await tx.salaryAdvanceInstalment.updateMany({
          where: { id: { in: instalments.map((instalment) => instalment.id) }, status: "PENDING" },
          data: { status: "DEDUCTED" },
        });
      }
      await tx.payrollRun.update({
        where: { id: runId },
        data: { status: "APPROVED", approvedAt: new Date(), approvedById: actorId },
      });
      // Advances with nothing left pending are paid off.
      const advanceIds = [...new Set(instalments.map((instalment) => instalment.advance.id))];
      const closedAdvances: string[] = [];
      for (const advanceId of advanceIds) {
        const pending = await tx.salaryAdvanceInstalment.count({
          where: { advanceId, status: "PENDING" },
        });
        if (pending > 0) continue;
        await tx.salaryAdvance.update({ where: { id: advanceId }, data: { status: "CLOSED" } });
        closedAdvances.push(
          instalments.find((instalment) => instalment.advance.id === advanceId)?.advance
            .advanceNo ?? advanceId,
        );
      }
      return {
        deducted: instalments.map((instalment) => ({
          advanceNo: instalment.advance.advanceNo,
          instalmentNo: instalment.instalmentNo,
          amount: toNumber(instalment.amount),
        })),
        closedAdvances,
      };
    }, transactionOptions);
  },
  async revokeApproval(runId, data) {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT "status"::text AS "status" FROM "PayrollRun" WHERE "id" = ${runId}::uuid FOR UPDATE`;
      if (locked[0]?.status !== "APPROVED") return null;
      const payments = await tx.salaryPayment.count({
        where: { payrollItem: { payrollRunId: runId } },
      });
      if (payments > 0) {
        throw new AppError(
          409,
          "Salaries of this payroll have been paid, so its approval cannot be revoked.",
          { code: "PAYROLL_ALREADY_PAID" },
        );
      }
      const lines = await tx.payrollItemComponent.findMany({
        where: { lineType: "ADVANCE", payrollItem: { payrollRunId: runId } },
        select: {
          advanceInstalment: {
            select: {
              id: true,
              instalmentNo: true,
              amount: true,
              advance: {
                select: {
                  id: true,
                  advanceNo: true,
                  status: true,
                  employeeId: true,
                  repaidOn: true,
                },
              },
            },
          },
        },
      });
      const instalments = lines.flatMap((line) =>
        line.advanceInstalment ? [line.advanceInstalment] : [],
      );
      // Advances this payroll closed (not paid back at once) open again.
      const reopen = [
        ...new Map(
          instalments
            .filter(
              (instalment) =>
                instalment.advance.status === "CLOSED" && instalment.advance.repaidOn === null,
            )
            .map((instalment) => [instalment.advance.id, instalment.advance]),
        ).values(),
      ];
      for (const advance of reopen) {
        const other = await tx.salaryAdvance.count({
          where: { employeeId: advance.employeeId, status: "ACTIVE", id: { not: advance.id } },
        });
        if (other > 0) {
          throw new AppError(
            409,
            `Advance ${advance.advanceNo} would open again, but the employee already has another advance running.`,
            { code: "PAYROLL_REVOKE_BLOCKED" },
          );
        }
      }
      if (instalments.length > 0) {
        await tx.salaryAdvanceInstalment.updateMany({
          where: { id: { in: instalments.map((instalment) => instalment.id) }, status: "DEDUCTED" },
          data: { status: "PENDING" },
        });
      }
      for (const advance of reopen) {
        await tx.salaryAdvance.update({ where: { id: advance.id }, data: { status: "ACTIVE" } });
      }
      await tx.payrollRun.update({
        where: { id: runId },
        data: {
          status: "CALCULATED",
          approvedAt: null,
          approvedById: null,
          returnedAt: new Date(),
          returnedById: data.actorId,
          returnReason: data.reason,
        },
      });
      return {
        deducted: instalments.map((instalment) => ({
          advanceNo: instalment.advance.advanceNo,
          instalmentNo: instalment.instalmentNo,
          amount: toNumber(instalment.amount),
        })),
        closedAdvances: reopen.map((advance) => advance.advanceNo),
      };
    }, transactionOptions);
  },
};

// ------------------------------------------------------------ pure helpers

const cents = (value: number): number => Math.round(value * 100);
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const wholeTaka = (value: number): number => Math.round(value);

const monthBounds = (month: string) => {
  const first = asDate(`${month}-01`);
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  return { first, last, daysInMonth: last.getUTCDate() };
};

type EmployeeInput = Readonly<{
  employee: PayrollEmployee;
  month: string;
  assignments: readonly AssignmentRow[];
  components: readonly SalaryComponent[];
  scaleValues: readonly SalaryValueRow[];
  payScaleName: (structureId: string) => string;
  attendance: AttendanceCounts | null;
  instalments: readonly PendingInstalment[];
}>;

// One employee's payroll for a month, or null when they had no salary on any
// employed day (they are then listed as left out).
const calculateEmployee = (input: EmployeeInput): ItemSave | null => {
  const { employee, components } = input;
  const { first, last, daysInMonth } = monthBounds(input.month);
  const from =
    employee.joiningDate && employee.joiningDate.getTime() > first.getTime()
      ? employee.joiningDate
      : first;
  const to =
    employee.leavingDate && employee.leavingDate.getTime() < last.getTime()
      ? employee.leavingDate
      : last;
  if (from.getTime() > to.getTime()) return null;
  const componentOf = new Map(components.map((component) => [component.id, component]));
  const basicComponent = components.find((component) => component.code === BASIC_CODE);

  // Runs of days with the same salary.
  type Segment = {
    from: Date;
    to: Date;
    days: number;
    structureId: string;
    amounts: Map<string, number>;
    basic: number;
  };
  const segments: Segment[] = [];
  let daysWithoutSalary = 0;
  for (let time = from.getTime(); time <= to.getTime(); time += DAY_MS) {
    const day = new Date(time);
    const assignment = assignmentOn(input.assignments, employee.id, day);
    if (!assignment) {
      daysWithoutSalary += 1;
      continue;
    }
    const breakdown = employeeSalaryOn(assignment, components, input.scaleValues, day);
    const amounts = new Map(
      breakdown.lines
        .filter((line) => line.amount > 0)
        .map((line) => [line.component.id, line.amount]),
    );
    const previous = segments.at(-1);
    const same =
      previous &&
      previous.to.getTime() + DAY_MS === time &&
      previous.structureId === assignment.structureId &&
      previous.amounts.size === amounts.size &&
      [...amounts].every(([id, amount]) => previous.amounts.get(id) === amount);
    if (previous && same) {
      previous.to = day;
      previous.days += 1;
    } else {
      segments.push({
        from: day,
        to: day,
        days: 1,
        structureId: assignment.structureId,
        amounts,
        basic: breakdown.totals.basic,
      });
    }
  }
  if (segments.length === 0) return null;

  // Each component: amount × days / days in the month, in whole taka.
  const exact = new Map<string, number>();
  for (const segment of segments) {
    for (const [id, amount] of segment.amounts) {
      exact.set(id, (exact.get(id) ?? 0) + (amount * segment.days) / daysInMonth);
    }
  }
  const ordered = [...exact.keys()]
    .map((id) => componentOf.get(id))
    .filter((component): component is SalaryComponent => component !== undefined)
    .sort(
      (left, right) =>
        Number(right.code === BASIC_CODE) - Number(left.code === BASIC_CODE) ||
        Number(right.isAddition) - Number(left.isAddition) ||
        left.displayOrder - right.displayOrder ||
        left.name.localeCompare(right.name),
    );
  const componentLines: PayrollLine[] = ordered
    .map((component) => ({
      lineType: "COMPONENT" as const,
      componentId: component.id,
      advanceInstalmentId: null,
      componentName: component.name,
      amount: wholeTaka(exact.get(component.id) ?? 0),
      isAddition: component.isAddition,
    }))
    .filter((line) => line.amount > 0);

  const warnings: string[] = [];
  const additions = componentLines
    .filter((line) => line.isAddition)
    .reduce((sum, line) => sum + line.amount, 0);
  // Component deductions above the gross are trimmed from the last one.
  let room = additions;
  const lines: PayrollLine[] = [];
  for (const line of componentLines) {
    if (line.isAddition) {
      lines.push(line);
      continue;
    }
    const taken = Math.min(line.amount, room);
    if (taken < line.amount) {
      warnings.push(`${line.componentName} was cut to ${taken} taka to keep the salary above 0.`);
    }
    room -= taken;
    if (taken > 0) lines.push({ ...line, amount: taken });
  }

  // The absence deduction: the month's full basic / 30 a day.
  const lastSegment = segments.at(-1) as Segment;
  const fullBasic = lastSegment.basic;
  const attendance = input.attendance;
  const absentDays = attendance
    ? Math.max(0, attendance.absent - attendance.absentOnUnpaidLeave)
    : 0;
  const unpaidLeaveDays = attendance?.unpaidLeaveDays ?? 0;
  const lateDays = attendance?.late ?? 0;
  const lateAsAbsence = Math.floor(lateDays / 3);
  const absenceDays = absentDays + unpaidLeaveDays + lateAsAbsence;
  const absenceAmount = wholeTaka((absenceDays * fullBasic) / 30);
  const absenceDeducted = Math.min(absenceAmount, room);
  if (absenceDeducted < absenceAmount) {
    warnings.push(
      `The absence deduction was cut from ${absenceAmount} to ${absenceDeducted} taka to keep the salary above 0.`,
    );
  }
  if (absenceDeducted > 0) {
    lines.push({
      lineType: "ABSENCE",
      componentId: null,
      advanceInstalmentId: null,
      componentName: `Absence (${absenceDays} day${absenceDays === 1 ? "" : "s"})`,
      amount: absenceDeducted,
      isAddition: false,
    });
  }
  room -= absenceDeducted;

  // Advance instalments, whole or not at all.
  const advances: { advanceNo: string; instalmentNo: number; amount: number; deducted: boolean }[] =
    [];
  for (const instalment of [...input.instalments].sort((left, right) =>
    left.advanceNo.localeCompare(right.advanceNo),
  )) {
    const fits = cents(instalment.amount) <= cents(room);
    advances.push({
      advanceNo: instalment.advanceNo,
      instalmentNo: instalment.instalmentNo,
      amount: instalment.amount,
      deducted: fits,
    });
    if (!fits) {
      warnings.push(
        `Advance ${instalment.advanceNo} instalment ${instalment.instalmentNo} (${instalment.amount} taka) is more than the salary left, so it stays pending.`,
      );
      continue;
    }
    lines.push({
      lineType: "ADVANCE",
      componentId: null,
      advanceInstalmentId: instalment.id,
      componentName: `Advance ${instalment.advanceNo} (instalment ${instalment.instalmentNo})`,
      amount: instalment.amount,
      isAddition: false,
    });
    room = (cents(room) - cents(instalment.amount)) / 100;
  }

  if (!attendance) {
    warnings.push("No attendance for this month, so nothing was deducted for absence.");
  } else if (attendance.unmarked > 0) {
    warnings.push(
      `${attendance.unmarked} working day(s) have no attendance and no approved leave; they were counted as present.`,
    );
  }
  if (daysWithoutSalary > 0) {
    warnings.push(`${daysWithoutSalary} employed day(s) had no salary and are not paid.`);
  }

  const gross = lines
    .filter((line) => line.isAddition)
    .reduce((sum, line) => sum + cents(line.amount), 0);
  const deduction = lines
    .filter((line) => !line.isAddition)
    .reduce((sum, line) => sum + cents(line.amount), 0);
  const basicPaid = basicComponent
    ? (lines.find((line) => line.componentId === basicComponent.id)?.amount ?? 0)
    : 0;
  const codeOf = (id: string) => componentOf.get(id)?.code ?? id;
  return {
    employeeId: employee.id,
    basicSalary: basicPaid,
    grossSalary: gross / 100,
    totalDeduction: deduction / 100,
    netSalary: (gross - deduction) / 100,
    lines,
    snapshot: {
      employee: {
        employeeNo: employee.employeeNo,
        fullName: employee.fullName,
        employeeType: employee.employeeType,
        designationName: employee.designationName,
      },
      daysInMonth,
      employed: {
        from: isoDate(from),
        to: isoDate(to),
        days: Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1,
      },
      segments: segments.map((segment) => ({
        from: isoDate(segment.from),
        to: isoDate(segment.to),
        days: segment.days,
        payScale: input.payScaleName(segment.structureId),
        lines: [...segment.amounts].map(([id, amount]) => ({ code: codeOf(id), amount })),
      })),
      daysWithoutSalary,
      attendance,
      absence: {
        absentDays,
        unpaidLeaveDays,
        lateDays,
        lateAsAbsence,
        days: absenceDays,
        basic: fullBasic,
        amount: absenceAmount,
        deducted: absenceDeducted,
      },
      advances,
      warnings,
    },
  };
};

const monthKeyOf = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

const toSummary = (run: RunRow): RunSummary => ({
  id: run.id,
  month: monthKeyOf(run.periodYear, run.periodMonth),
  status: run.status,
  totalGross: run.totalGross,
  totalDeduction: run.totalDeduction,
  totalNet: run.totalNet,
  employeeCount: run.employeeCount,
  warningCount: run.warningCount,
  calculatedAt: run.calculatedAt?.toISOString() ?? null,
  calculatedByName: run.calculatedByName,
  submittedAt: run.submittedAt?.toISOString() ?? null,
  submittedByName: run.submittedByName,
  submitNote: run.submitNote,
  returnedAt: run.returnedAt?.toISOString() ?? null,
  returnedByName: run.returnedByName,
  returnReason: run.returnReason,
  approvedAt: run.approvedAt?.toISOString() ?? null,
  approvedByName: run.approvedByName,
});

const toItemView = (item: ItemRow, advanceLeft = 0): ItemView => ({
  id: item.id,
  payment: item.payment,
  advanceLeft,
  employee: {
    id: item.employeeId,
    employeeNo: item.snapshot.employee.employeeNo,
    fullName: item.snapshot.employee.fullName,
    employeeType: item.snapshot.employee.employeeType,
    designationName: item.snapshot.employee.designationName,
  },
  basicSalary: item.basicSalary,
  grossSalary: item.grossSalary,
  totalDeduction: item.totalDeduction,
  netSalary: item.netSalary,
  lines: [...item.lines]
    .sort((left, right) => {
      const rank = (line: PayrollLine) =>
        line.isAddition
          ? 0
          : line.lineType === "COMPONENT"
            ? 1
            : line.lineType === "ABSENCE"
              ? 2
              : 3;
      return rank(left) - rank(right);
    })
    .map((line) => ({
      lineType: line.lineType,
      name: line.componentName,
      amount: line.amount,
      isAddition: line.isAddition,
    })),
  snapshot: item.snapshot,
});

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const runLocked = () =>
  error(
    409,
    "PAYROLL_RUN_LOCKED",
    "This payroll is no longer a draft, so it cannot be recalculated or deleted.",
  );

// ---------------------------------------------------------------- service

type PayrollRunServiceOptions = Readonly<{
  repository?: PayrollRunRepository;
  audit?: AuditServiceOptions;
  today?: () => Date;
}>;

const dhakaToday = (): Date =>
  asDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));

const createPayrollRunService = (options: PayrollRunServiceOptions = {}) => {
  const repository = options.repository ?? prismaPayrollRunRepository;
  const today = options.today ?? dhakaToday;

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
        entityType: "PayrollRun",
        entityId,
        ...(data.before ? { beforeData: data.before } : {}),
        ...(data.after ? { afterData: data.after } : {}),
      },
      options.audit,
    );

  const branchOf = async (branchId: string) => {
    const branch = await repository.findBranch(branchId);
    if (!branch) throw error(404, "BRANCH_NOT_FOUND", "The branch was not found");
    return branch;
  };

  const parseMonth = (month: string) => {
    const [year, number] = month.split("-").map(Number);
    return { year: year as number, number: number as number };
  };

  const ended = (month: string): boolean => monthBounds(month).last.getTime() < today().getTime();

  // Works out every employee's payroll for the month, nothing saved.
  const work = async (branchId: string, month: string) => {
    const { first, last } = monthBounds(month);
    const [employees, attendance, assignments, components, scaleValues, instalments, payScales] =
      await Promise.all([
        repository.listEmployees(branchId, first, last),
        repository.attendance(branchId, month),
        repository.listAssignments(branchId),
        repository.listComponents(),
        repository.listScaleValues(),
        repository.pendingInstalments(branchId, first),
        repository.listPayScales(),
      ]);
    const scaleNames = new Map(payScales.map((scale) => [scale.id, scale.name]));
    const payScaleName = (structureId: string) => scaleNames.get(structureId) ?? structureId;
    const items: ItemSave[] = [];
    const withoutSalary: { id: string; employeeNo: string; fullName: string }[] = [];
    for (const employee of [...employees].sort((left, right) =>
      left.employeeNo.localeCompare(right.employeeNo, undefined, { numeric: true }),
    )) {
      const item = calculateEmployee({
        employee,
        month,
        assignments: assignments.filter((row) => row.employeeId === employee.id),
        components,
        scaleValues,
        payScaleName,
        attendance: attendance.get(employee.id) ?? null,
        instalments: instalments.filter((row) => row.employeeId === employee.id),
      });
      if (item) items.push(item);
      else
        withoutSalary.push({
          id: employee.id,
          employeeNo: employee.employeeNo,
          fullName: employee.fullName,
        });
    }
    return { items, withoutSalary };
  };

  const list = async (branchId: string) => {
    await branchOf(branchId);
    return [...(await repository.listRuns(branchId))]
      .sort(
        (left, right) => right.periodYear - left.periodYear || right.periodMonth - left.periodMonth,
      )
      .map(toSummary);
  };

  const detail = async (branchId: string, month: string): Promise<RunDetail> => {
    const branch = await branchOf(branchId);
    const { year, number } = parseMonth(month);
    const run = await repository.findRun(branchId, year, number);
    const items = run ? await repository.listItems(run.id) : [];
    // Employees of the month without a salary, worked out now.
    const { first, last } = monthBounds(month);
    const [employees, assignments, advancesLeft] = await Promise.all([
      repository.listEmployees(branchId, first, last),
      repository.listAssignments(branchId),
      items.length > 0 ? repository.advancesLeft(branchId) : new Map<string, number>(),
    ]);
    const paid = new Set(items.map((item) => item.employeeId));
    const withoutSalary = employees
      .filter(
        (employee) =>
          !paid.has(employee.id) &&
          !assignments.some(
            (row) =>
              row.employeeId === employee.id && row.effectiveFrom.getTime() <= last.getTime(),
          ),
      )
      .sort((left, right) =>
        left.employeeNo.localeCompare(right.employeeNo, undefined, { numeric: true }),
      )
      .map((employee) => ({
        id: employee.id,
        employeeNo: employee.employeeNo,
        fullName: employee.fullName,
      }));
    return {
      month,
      heading: [branch.organizationName, branch.name, `Salary sheet — ${month}`],
      ended: ended(month),
      run: run ? toSummary(run) : null,
      items: [...items]
        .sort((left, right) =>
          left.snapshot.employee.employeeNo.localeCompare(
            right.snapshot.employee.employeeNo,
            undefined,
            {
              numeric: true,
            },
          ),
        )
        .map((item) => toItemView(item, advancesLeft.get(item.employeeId) ?? 0)),
      withoutSalary,
    };
  };

  // Calculates the month, or recalculates an open run from scratch.
  const calculate = async (
    branchId: string,
    month: string,
    context: AuditContext,
  ): Promise<RunDetail> => {
    await branchOf(branchId);
    if (!ended(month)) {
      throw error(
        409,
        "PAYROLL_MONTH_NOT_ENDED",
        `${month} has not ended yet. A payroll is made after the month, with its full attendance.`,
      );
    }
    const { year, number } = parseMonth(month);
    const before = await repository.findRun(branchId, year, number);
    if (before && !openStatuses.some((status) => status === before.status)) throw runLocked();
    const { items, withoutSalary } = await work(branchId, month);
    if (items.length === 0) {
      throw error(
        422,
        "PAYROLL_NOTHING_TO_PAY",
        "No employee of this branch had a salary in this month. Give pay scales first.",
      );
    }
    const totalGross = items.reduce((sum, item) => sum + cents(item.grossSalary), 0) / 100;
    const totalDeduction = items.reduce((sum, item) => sum + cents(item.totalDeduction), 0) / 100;
    const warningCount =
      withoutSalary.length + items.reduce((sum, item) => sum + item.snapshot.warnings.length, 0);
    const runId = await repository.saveRun(
      {
        branchId,
        periodYear: year,
        periodMonth: number,
        totalGross,
        totalDeduction,
        totalNet: (cents(totalGross) - cents(totalDeduction)) / 100,
        warningCount,
        items,
      },
      context.actorId,
    );
    if (!runId) throw runLocked();
    const totals = (
      run: Pick<RunRow, "totalGross" | "totalDeduction" | "totalNet" | "employeeCount">,
    ) => ({
      employees: run.employeeCount,
      gross: run.totalGross,
      deductions: run.totalDeduction,
      net: run.totalNet,
    });
    await audit(before ? "PAYROLL_RECALCULATED" : "PAYROLL_CALCULATED", context, branchId, runId, {
      ...(before ? { before: { month, ...totals(before) } } : {}),
      after: {
        month,
        ...totals({
          totalGross,
          totalDeduction,
          totalNet: (cents(totalGross) - cents(totalDeduction)) / 100,
          employeeCount: items.length,
        }),
        warnings: warningCount,
        withoutSalary: withoutSalary.map((employee) => employee.employeeNo),
      },
    });
    return detail(branchId, month);
  };

  const remove = async (branchId: string, month: string, context: AuditContext): Promise<void> => {
    await branchOf(branchId);
    const { year, number } = parseMonth(month);
    const run = await repository.findRun(branchId, year, number);
    if (!run) throw error(404, "PAYROLL_RUN_NOT_FOUND", `There is no payroll for ${month}`);
    if (!(await repository.deleteRun(run.id))) throw runLocked();
    await audit("PAYROLL_DELETED", context, branchId, run.id, {
      before: {
        month,
        status: run.status,
        employees: run.employeeCount,
        gross: run.totalGross,
        deductions: run.totalDeduction,
        net: run.totalNet,
      },
    });
  };

  // ---- step 5: submit, withdraw, approve, return, revoke

  const runOf = async (branchId: string, month: string): Promise<RunRow> => {
    await branchOf(branchId);
    const { year, number } = parseMonth(month);
    const run = await repository.findRun(branchId, year, number);
    if (!run) throw error(404, "PAYROLL_RUN_NOT_FOUND", `There is no payroll for ${month}`);
    return run;
  };

  const wrongState = (run: RunRow, action: string) =>
    error(
      409,
      "PAYROLL_WRONG_STATE",
      `This payroll is ${run.status.toLowerCase()}, so it cannot be ${action}.`,
    );

  const totalsOf = (run: RunRow) => ({
    month: monthKeyOf(run.periodYear, run.periodMonth),
    employees: run.employeeCount,
    gross: run.totalGross,
    deductions: run.totalDeduction,
    net: run.totalNet,
  });

  // The branch sends a calculated payroll to Head Office.
  const submit = async (
    branchId: string,
    month: string,
    note: string | null,
    context: AuditContext,
  ): Promise<RunDetail> => {
    const run = await runOf(branchId, month);
    if (run.status !== "CALCULATED") throw wrongState(run, "submitted");
    const cleanNote = note?.trim() || null;
    const moved = await repository.transition(run.id, "CALCULATED", {
      status: "SUBMITTED",
      submittedAt: new Date(),
      submittedById: context.actorId,
      submitNote: cleanNote,
      returnedAt: null,
      returnedById: null,
      returnReason: null,
    });
    if (!moved) throw wrongState(run, "submitted");
    await audit("PAYROLL_SUBMITTED", context, branchId, run.id, {
      after: { ...totalsOf(run), note: cleanNote },
    });
    return detail(branchId, month);
  };

  // The branch takes a submission back before Head Office decides.
  const withdraw = async (
    branchId: string,
    month: string,
    reason: string,
    context: AuditContext,
  ): Promise<RunDetail> => {
    const run = await runOf(branchId, month);
    if (run.status !== "SUBMITTED") throw wrongState(run, "withdrawn");
    if (!(await repository.transition(run.id, "SUBMITTED", { status: "CALCULATED" }))) {
      throw wrongState(run, "withdrawn");
    }
    await audit("PAYROLL_SUBMISSION_WITHDRAWN", context, branchId, run.id, {
      before: { status: "SUBMITTED" },
      after: { ...totalsOf(run), status: "CALCULATED", reason: reason.trim() },
    });
    return detail(branchId, month);
  };

  // Head Office sends a submission back to the branch with a reason.
  const returnRun = async (
    branchId: string,
    month: string,
    reason: string,
    context: AuditContext,
  ): Promise<RunDetail> => {
    const run = await runOf(branchId, month);
    if (run.status !== "SUBMITTED") throw wrongState(run, "returned");
    const moved = await repository.transition(run.id, "SUBMITTED", {
      status: "CALCULATED",
      returnedAt: new Date(),
      returnedById: context.actorId,
      returnReason: reason.trim(),
    });
    if (!moved) throw wrongState(run, "returned");
    await audit("PAYROLL_RETURNED", context, branchId, run.id, {
      before: { status: "SUBMITTED" },
      after: { ...totalsOf(run), status: "CALCULATED", reason: reason.trim() },
    });
    return detail(branchId, month);
  };

  // Head Office approves: the payroll is locked and its advance instalments
  // are marked DEDUCTED.
  const approve = async (
    branchId: string,
    month: string,
    context: AuditContext,
  ): Promise<RunDetail> => {
    const run = await runOf(branchId, month);
    if (run.status !== "SUBMITTED") throw wrongState(run, "approved");
    const result = await repository.approve(run.id, context.actorId);
    if (!result) throw wrongState(run, "approved");
    await audit("PAYROLL_APPROVED", context, branchId, run.id, {
      before: { status: "SUBMITTED", submittedBy: run.submittedByName },
      after: {
        ...totalsOf(run),
        status: "APPROVED",
        deducted: result.deducted,
        closedAdvances: result.closedAdvances,
      },
    });
    return detail(branchId, month);
  };

  // Head Office undoes an approval before any salary is paid.
  const revoke = async (
    branchId: string,
    month: string,
    reason: string,
    context: AuditContext,
  ): Promise<RunDetail> => {
    const run = await runOf(branchId, month);
    if (run.status !== "APPROVED") throw wrongState(run, "revoked");
    const result = await repository.revokeApproval(run.id, {
      reason: reason.trim(),
      actorId: context.actorId,
    });
    if (!result) throw wrongState(run, "revoked");
    await audit("PAYROLL_APPROVAL_REVOKED", context, branchId, run.id, {
      before: { status: "APPROVED", approvedBy: run.approvedByName },
      after: {
        ...totalsOf(run),
        status: "CALCULATED",
        reason: reason.trim(),
        pendingAgain: result.deducted,
        reopenedAdvances: result.closedAdvances,
      },
    });
    return detail(branchId, month);
  };

  // Every branch's payroll waiting for Head Office.
  const listSubmitted = async (): Promise<readonly SubmittedSummary[]> =>
    [...(await repository.listSubmitted())]
      .sort(
        (left, right) =>
          left.periodYear - right.periodYear ||
          left.periodMonth - right.periodMonth ||
          left.branchName.localeCompare(right.branchName),
      )
      .map((run) => ({ ...toSummary(run), branchId: run.branchId, branchName: run.branchName }));

  return {
    approve,
    calculate,
    detail,
    list,
    listSubmitted,
    remove,
    returnRun,
    revoke,
    submit,
    withdraw,
  };
};

const payrollRunService = createPayrollRunService();

export type { PayrollRunServiceOptions };
export {
  calculateEmployee,
  createPayrollRunService,
  payrollRunService,
  prismaPayrollRunRepository,
  toItemView,
};
