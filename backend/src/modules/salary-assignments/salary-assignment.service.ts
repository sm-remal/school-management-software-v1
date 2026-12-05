import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import {
  assertPayrollMonthsOpen,
  type LockedPayrollMonths,
  noPayrollLocks,
  prismaLockedPayrollMonths,
} from "../../utility/payrollLock";
import type {
  AuditContext,
  PayScale,
  SalaryBreakdown,
  SalaryComponent,
  SalaryValueRow,
} from "../salary-setup/salary-setup.interface";
import { prismaSalarySetupRepository, salaryOn } from "../salary-setup/salary-setup.service";
import type {
  AssignInput,
  AssignManyInput,
  AssignmentHistoryEntry,
  AssignmentRow,
  CurrentSalary,
  EmployeeSalary,
  EmployeeSummary,
  OwnValueInput,
  SalaryAssignmentRepository,
  SalaryEmployee,
  SalaryOverview,
  SalaryOverviewRow,
  SalaryPreview,
} from "./salary-assignment.interface";

// Payroll, step 2 (Phase 10.2). Client decision 19 (2026-11-25): salaries are
// built from components per post or employee, and changes carry a date.
// - An assignment gives an employee a pay scale from a date, until the
//   employee's next assignment. Same employee and date again replaces it.
// - Its own values replace the pay scale's values for those components; a
//   percent component uses the employee's own basic when one is given.
// - Per branch: payroll.read / payroll.update for the employee's branch.
// See docs/PAYROLL.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());

const employeeSelect = {
  id: true,
  branchId: true,
  employeeNo: true,
  fullName: true,
  employeeType: true,
  status: true,
  joiningDate: true,
  designation: { select: { name: true } },
  department: { select: { name: true } },
} as const;

const toEmployee = (row: {
  id: string;
  branchId: string;
  employeeNo: string;
  fullName: string;
  employeeType: "TEACHER" | "STAFF";
  status: string;
  joiningDate: Date | null;
  designation: { name: string } | null;
  department: { name: string } | null;
}): SalaryEmployee => ({
  id: row.id,
  branchId: row.branchId,
  employeeNo: row.employeeNo,
  fullName: row.fullName,
  employeeType: row.employeeType,
  designationName: row.designation?.name ?? null,
  departmentName: row.department?.name ?? null,
  status: row.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
  joiningDate: row.joiningDate,
});

const assignmentSelect = {
  id: true,
  employeeId: true,
  structureId: true,
  effectiveFrom: true,
  note: true,
  createdAt: true,
  createdBy: { select: { name: true } },
  items: { select: { componentId: true, value: true } },
  employee: { select: { branchId: true } },
} as const;

const toAssignment = (row: {
  id: string;
  employeeId: string;
  structureId: string;
  effectiveFrom: Date;
  note: string | null;
  createdAt: Date;
  createdBy: { name: string } | null;
  items: { componentId: string; value: DecimalLike }[];
}): AssignmentRow => ({
  id: row.id,
  employeeId: row.employeeId,
  structureId: row.structureId,
  effectiveFrom: row.effectiveFrom,
  note: row.note,
  createdByName: row.createdBy?.name ?? null,
  createdAt: row.createdAt,
  items: row.items.map((item) => ({ componentId: item.componentId, value: toNumber(item.value) })),
});

const prismaSalaryAssignmentRepository: SalaryAssignmentRepository = {
  async listEmployees(branchId) {
    const rows = await prisma.employee.findMany({ where: { branchId }, select: employeeSelect });
    return rows.map(toEmployee);
  },
  async findEmployee(employeeId) {
    const row = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: employeeSelect,
    });
    return row ? toEmployee(row) : null;
  },
  async listAssignments(filter) {
    const rows = await prisma.salaryAssignment.findMany({
      where: {
        employee: { branchId: filter.branchId },
        ...(filter.employeeId ? { employeeId: filter.employeeId } : {}),
      },
      select: assignmentSelect,
    });
    return rows.map(toAssignment);
  },
  async findAssignment(assignmentId) {
    const row = await prisma.salaryAssignment.findUnique({
      where: { id: assignmentId },
      select: assignmentSelect,
    });
    return row ? { ...toAssignment(row), branchId: row.employee.branchId } : null;
  },
  listComponents: () => prismaSalarySetupRepository.listComponents(),
  listPayScales: () => prismaSalarySetupRepository.listPayScales(),
  async listScaleValues() {
    const rows = await prisma.salaryStructureItem.findMany({
      select: {
        id: true,
        structureId: true,
        componentId: true,
        value: true,
        effectiveFrom: true,
        updatedAt: true,
      },
    });
    return rows.map((row) => ({ ...row, value: toNumber(row.value), createdByName: null }));
  },
  async saveAssignment(row, actorId) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.salaryAssignment.findUnique({
        where: {
          employeeId_effectiveFrom: {
            employeeId: row.employeeId,
            effectiveFrom: row.effectiveFrom,
          },
        },
        select: { id: true },
      });
      const items = row.items.map((item) => ({ componentId: item.componentId, value: item.value }));
      if (existing) {
        await tx.salaryAssignmentItem.deleteMany({ where: { assignmentId: existing.id } });
        await tx.salaryAssignment.update({
          where: { id: existing.id },
          data: {
            structureId: row.structureId,
            note: row.note,
            createdById: actorId,
            items: { create: items },
          },
        });
        return existing.id;
      }
      const created = await tx.salaryAssignment.create({
        data: {
          employeeId: row.employeeId,
          structureId: row.structureId,
          effectiveFrom: row.effectiveFrom,
          note: row.note,
          createdById: actorId,
          items: { create: items },
        },
        select: { id: true },
      });
      return created.id;
    }, transactionOptions);
  },
  async createAssignments(rows, actorId) {
    await prisma.salaryAssignment.createMany({
      data: rows.map((row) => ({
        employeeId: row.employeeId,
        structureId: row.structureId,
        effectiveFrom: row.effectiveFrom,
        note: row.note,
        createdById: actorId,
      })),
    });
  },
  async deleteAssignment(assignmentId) {
    await prisma.salaryAssignment.delete({ where: { id: assignmentId } });
  },
};

// ------------------------------------------------------------ pure helpers

const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const cents = (value: number): number => Math.round(value * 100);

// The employee's assignment in effect on a date: the latest one that starts
// on or before it.
const assignmentOn = (
  assignments: readonly AssignmentRow[],
  employeeId: string,
  date: Date,
): AssignmentRow | null => {
  let found: AssignmentRow | null = null;
  for (const row of assignments) {
    if (row.employeeId !== employeeId || row.effectiveFrom.getTime() > date.getTime()) continue;
    if (!found || row.effectiveFrom.getTime() > found.effectiveFrom.getTime()) found = row;
  }
  return found;
};

// The employee's salary on a date under one assignment: the pay scale's
// values on that date, with the employee's own values over them. The monthly
// payroll (step 4) uses this.
const employeeSalaryOn = (
  assignment: Pick<AssignmentRow, "structureId" | "items">,
  components: readonly SalaryComponent[],
  scaleValues: readonly SalaryValueRow[],
  date: Date,
): SalaryBreakdown =>
  salaryOn(
    components,
    scaleValues.filter((row) => row.structureId === assignment.structureId),
    date,
    new Map(assignment.items.map((item) => [item.componentId, item.value])),
  );

const toSummary = (employee: SalaryEmployee): EmployeeSummary => ({
  id: employee.id,
  employeeNo: employee.employeeNo,
  fullName: employee.fullName,
  employeeType: employee.employeeType,
  designationName: employee.designationName,
  departmentName: employee.departmentName,
  status: employee.status,
  joiningDate: employee.joiningDate ? isoDate(employee.joiningDate) : null,
});

const valueText = (component: SalaryComponent | undefined, value: number): string =>
  component?.calculation === "PERCENT_OF_BASIC" ? `${value}%` : `${value} taka`;

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const employeeNotFound = () =>
  error(404, "SALARY_EMPLOYEE_NOT_FOUND", "The employee was not found in this branch");

// ---------------------------------------------------------------- service

type SalaryAssignmentServiceOptions = Readonly<{
  repository?: SalaryAssignmentRepository;
  audit?: AuditServiceOptions;
  today?: () => Date;
  // Months whose payroll is submitted or approved (payroll step 5).
  payrollLocks?: LockedPayrollMonths;
}>;

const dhakaToday = (): Date =>
  asDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));

const createSalaryAssignmentService = (options: SalaryAssignmentServiceOptions = {}) => {
  const repository = options.repository ?? prismaSalaryAssignmentRepository;
  const payrollLocks =
    options.payrollLocks ?? (options.repository ? noPayrollLocks : prismaLockedPayrollMonths);
  const today = options.today ?? dhakaToday;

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

  const branchEmployee = async (branchId: string, employeeId: string): Promise<SalaryEmployee> => {
    const employee = await repository.findEmployee(employeeId);
    if (!employee || employee.branchId !== branchId) throw employeeNotFound();
    return employee;
  };

  const currentOf = (
    assignment: AssignmentRow | null,
    payScales: readonly PayScale[],
    components: readonly SalaryComponent[],
    scaleValues: readonly SalaryValueRow[],
    date: Date,
  ): Readonly<{ current: CurrentSalary | null; breakdown: SalaryBreakdown | null }> => {
    if (!assignment) return { current: null, breakdown: null };
    const breakdown = employeeSalaryOn(assignment, components, scaleValues, date);
    return {
      breakdown,
      current: {
        assignmentId: assignment.id,
        payScaleId: assignment.structureId,
        payScaleName: payScales.find((entry) => entry.id === assignment.structureId)?.name ?? "—",
        effectiveFrom: isoDate(assignment.effectiveFrom),
        ownValueCount: assignment.items.length,
        totals: breakdown.totals,
      },
    };
  };

  // Every active employee of the branch (and inactive ones that have a
  // salary), with the salary in effect on the date.
  const overview = async (branchId: string, date: string | undefined): Promise<SalaryOverview> => {
    const on = date ? asDate(date) : today();
    const [employees, assignments, components, payScales, scaleValues] = await Promise.all([
      repository.listEmployees(branchId),
      repository.listAssignments({ branchId }),
      repository.listComponents(),
      repository.listPayScales(),
      repository.listScaleValues(),
    ]);
    const assigned = new Set(assignments.map((row) => row.employeeId));
    const rows: SalaryOverviewRow[] = employees
      .filter((employee) => employee.status === "ACTIVE" || assigned.has(employee.id))
      .sort(
        (left, right) =>
          Number(right.status === "ACTIVE") - Number(left.status === "ACTIVE") ||
          left.employeeNo.localeCompare(right.employeeNo, undefined, { numeric: true }),
      )
      .map((employee) => {
        const { current } = currentOf(
          assignmentOn(assignments, employee.id, on),
          payScales,
          components,
          scaleValues,
          on,
        );
        const later = assignments
          .filter(
            (row) => row.employeeId === employee.id && row.effectiveFrom.getTime() > on.getTime(),
          )
          .sort((left, right) => left.effectiveFrom.getTime() - right.effectiveFrom.getTime())[0];
        return {
          employee: toSummary(employee),
          current,
          nextFrom: later ? isoDate(later.effectiveFrom) : null,
        };
      });
    const withSalary = rows.filter((row) => row.current !== null).length;
    const totalNet = rows.reduce((sum, row) => sum + cents(row.current?.totals.net ?? 0), 0);
    return {
      date: isoDate(on),
      rows,
      summary: {
        employees: rows.length,
        withSalary,
        withoutSalary: rows.length - withSalary,
        totalNet: totalNet / 100,
      },
      payScales: [...payScales].sort((left, right) => left.name.localeCompare(right.name)),
    };
  };

  const employeeSalary = async (
    branchId: string,
    employeeId: string,
    date: string | undefined,
  ): Promise<EmployeeSalary> => {
    const on = date ? asDate(date) : today();
    const [employee, assignments, components, payScales, scaleValues] = await Promise.all([
      branchEmployee(branchId, employeeId),
      repository.listAssignments({ branchId, employeeId }),
      repository.listComponents(),
      repository.listPayScales(),
      repository.listScaleValues(),
    ]);
    const { current, breakdown } = currentOf(
      assignmentOn(assignments, employeeId, on),
      payScales,
      components,
      scaleValues,
      on,
    );
    const componentOf = new Map(components.map((component) => [component.id, component]));
    const history: AssignmentHistoryEntry[] = [...assignments]
      .sort((left, right) => right.effectiveFrom.getTime() - left.effectiveFrom.getTime())
      .map((row) => ({
        id: row.id,
        payScaleId: row.structureId,
        payScaleName: payScales.find((entry) => entry.id === row.structureId)?.name ?? "—",
        effectiveFrom: isoDate(row.effectiveFrom),
        note: row.note,
        ownValues: row.items.map((item) => {
          const component = componentOf.get(item.componentId);
          return {
            componentId: item.componentId,
            componentName: component?.name ?? "—",
            text: valueText(component, item.value),
          };
        }),
        createdByName: row.createdByName,
        createdAt: row.createdAt.toISOString(),
      }));
    return {
      employee: toSummary(employee),
      date: isoDate(on),
      current,
      lines: breakdown?.lines ?? [],
      history,
      payScales: [...payScales].sort((left, right) => left.name.localeCompare(right.name)),
      components: [...components],
    };
  };

  // Checks an assignment for one employee; returns its own values in cents
  // precision, or throws with the problems.
  const checkAssign = (
    employee: SalaryEmployee,
    input: AssignInput,
    payScales: readonly PayScale[],
    components: readonly SalaryComponent[],
  ): Readonly<{ payScale: PayScale; items: OwnValueInput[] }> => {
    const payScale = payScales.find((entry) => entry.id === input.structureId);
    if (!payScale) {
      throw error(404, "SALARY_PAY_SCALE_NOT_FOUND", "The pay scale was not found");
    }
    if (payScale.status !== "ACTIVE") {
      throw error(409, "SALARY_PAY_SCALE_INACTIVE", `The pay scale "${payScale.name}" is inactive`);
    }
    if (employee.status !== "ACTIVE") {
      throw error(
        409,
        "SALARY_EMPLOYEE_INACTIVE",
        `${employee.fullName} is not an active employee`,
      );
    }
    const from = asDate(input.effectiveFrom);
    if (employee.joiningDate && from.getTime() < employee.joiningDate.getTime()) {
      throw error(
        422,
        "SALARY_BEFORE_JOINING",
        `${employee.fullName} joined on ${isoDate(employee.joiningDate)}; the salary cannot start earlier`,
      );
    }
    const componentOf = new Map(components.map((component) => [component.id, component]));
    const problems: string[] = [];
    const seen = new Set<string>();
    const items: OwnValueInput[] = [];
    for (const entry of input.values) {
      const component = componentOf.get(entry.componentId);
      if (!component) {
        problems.push(`Unknown salary component ${entry.componentId}.`);
        continue;
      }
      if (component.status !== "ACTIVE") {
        problems.push(`${component.name} is inactive.`);
        continue;
      }
      if (seen.has(component.id)) {
        problems.push(`${component.name} is given twice.`);
        continue;
      }
      seen.add(component.id);
      if (component.calculation === "PERCENT_OF_BASIC" && entry.value > 100) {
        problems.push(`${component.name} is a percent of basic, so it cannot be more than 100.`);
        continue;
      }
      items.push({ componentId: component.id, value: cents(entry.value) / 100 });
    }
    if (problems.length > 0) {
      throw error(422, "SALARY_VALUES_INVALID", "Some salary values were not accepted", problems);
    }
    return { payScale, items };
  };

  // What the employee would get on the assignment's date, nothing saved.
  const preview = async (
    branchId: string,
    employeeId: string,
    input: AssignInput,
  ): Promise<SalaryPreview> => {
    const [employee, components, payScales, scaleValues] = await Promise.all([
      branchEmployee(branchId, employeeId),
      repository.listComponents(),
      repository.listPayScales(),
      repository.listScaleValues(),
    ]);
    const { payScale, items } = checkAssign(employee, input, payScales, components);
    const breakdown = employeeSalaryOn(
      { structureId: payScale.id, items },
      components,
      scaleValues,
      asDate(input.effectiveFrom),
    );
    return { date: input.effectiveFrom, payScaleName: payScale.name, ...breakdown };
  };

  const assign = async (
    branchId: string,
    employeeId: string,
    input: AssignInput,
    context: AuditContext,
  ): Promise<EmployeeSalary> => {
    const [employee, components, payScales, assignments] = await Promise.all([
      branchEmployee(branchId, employeeId),
      repository.listComponents(),
      repository.listPayScales(),
      repository.listAssignments({ branchId, employeeId }),
    ]);
    const { payScale, items } = checkAssign(employee, input, payScales, components);
    const from = asDate(input.effectiveFrom);
    const replaced = assignments.find((row) => row.effectiveFrom.getTime() === from.getTime());
    // A salary from this date changes every month from then on.
    await assertPayrollMonthsOpen(payrollLocks, branchId, from, null, "employee salaries");
    const note = input.note?.trim() || null;
    const id = await repository.saveAssignment(
      { employeeId, structureId: payScale.id, effectiveFrom: from, note, items },
      context.actorId,
    );
    const codeOf = new Map(components.map((component) => [component.id, component.code]));
    const ownAudit = (rows: readonly OwnValueInput[]) =>
      rows.map((item) => ({
        component: codeOf.get(item.componentId) ?? item.componentId,
        value: item.value,
      }));
    await audit("SALARY_ASSIGNED", context, branchId, "SalaryAssignment", id, {
      ...(replaced
        ? {
            before: {
              payScale: payScales.find((entry) => entry.id === replaced.structureId)?.name ?? null,
              note: replaced.note,
              ownValues: ownAudit(replaced.items),
            },
          }
        : {}),
      after: {
        employee: employee.employeeNo,
        payScale: payScale.name,
        effectiveFrom: input.effectiveFrom,
        note,
        ownValues: ownAudit(items),
      },
    });
    return employeeSalary(branchId, employeeId, input.effectiveFrom);
  };

  // One pay scale for several employees from one date, without own values.
  // Refused as a whole if any employee cannot take it.
  const assignMany = async (
    branchId: string,
    input: AssignManyInput,
    context: AuditContext,
  ): Promise<Readonly<{ saved: number; overview: SalaryOverview }>> => {
    const [employees, components, payScales, assignments] = await Promise.all([
      repository.listEmployees(branchId),
      repository.listComponents(),
      repository.listPayScales(),
      repository.listAssignments({ branchId }),
    ]);
    const from = asDate(input.effectiveFrom);
    const employeeOf = new Map(employees.map((employee) => [employee.id, employee]));
    const ids = [...new Set(input.employeeIds)];
    const problems: string[] = [];
    let payScale: PayScale | null = null;
    for (const id of ids) {
      const employee = employeeOf.get(id);
      if (!employee) {
        problems.push(`Employee ${id} is not in this branch.`);
        continue;
      }
      try {
        payScale = checkAssign(
          employee,
          {
            structureId: input.structureId,
            effectiveFrom: input.effectiveFrom,
            note: null,
            values: [],
          },
          payScales,
          components,
        ).payScale;
      } catch (caught) {
        if (caught instanceof AppError && caught.code === "SALARY_PAY_SCALE_NOT_FOUND")
          throw caught;
        if (caught instanceof AppError && caught.code === "SALARY_PAY_SCALE_INACTIVE") throw caught;
        problems.push(caught instanceof Error ? `${caught.message}.` : String(caught));
        continue;
      }
      if (
        assignments.some(
          (row) => row.employeeId === id && row.effectiveFrom.getTime() === from.getTime(),
        )
      ) {
        problems.push(
          `${employee.fullName} already has a salary from ${input.effectiveFrom}; change it on the employee's page.`,
        );
      }
    }
    if (problems.length > 0) {
      throw error(
        422,
        "SALARY_ASSIGN_INVALID",
        "The pay scale could not be given to everyone",
        problems,
      );
    }
    if (!payScale) throw error(422, "SALARY_ASSIGN_INVALID", "Choose at least one employee");
    await assertPayrollMonthsOpen(payrollLocks, branchId, from, null, "employee salaries");
    const note = input.note?.trim() || null;
    const chosen = payScale;
    await repository.createAssignments(
      ids.map((employeeId) => ({
        employeeId,
        structureId: chosen.id,
        effectiveFrom: from,
        note,
        items: [],
      })),
      context.actorId,
    );
    await audit("SALARY_ASSIGNED", context, branchId, "SalaryStructure", chosen.id, {
      after: {
        bulk: true,
        payScale: chosen.name,
        effectiveFrom: input.effectiveFrom,
        note,
        employees: ids.map((id) => employeeOf.get(id)?.employeeNo ?? id),
      },
    });
    return { saved: ids.length, overview: await overview(branchId, input.effectiveFrom) };
  };

  // A wrong assignment can be deleted. Step 4 will refuse it for a month that
  // already has a payroll.
  const deleteAssignment = async (
    branchId: string,
    assignmentId: string,
    context: AuditContext,
  ): Promise<void> => {
    const row = await repository.findAssignment(assignmentId);
    if (!row || row.branchId !== branchId) {
      throw error(404, "SALARY_ASSIGNMENT_NOT_FOUND", "The salary assignment was not found");
    }
    await assertPayrollMonthsOpen(
      payrollLocks,
      branchId,
      row.effectiveFrom,
      null,
      "employee salaries",
    );
    const [employee, components, payScales] = await Promise.all([
      repository.findEmployee(row.employeeId),
      repository.listComponents(),
      repository.listPayScales(),
    ]);
    const codeOf = new Map(components.map((component) => [component.id, component.code]));
    await repository.deleteAssignment(assignmentId);
    await audit("SALARY_ASSIGNMENT_DELETED", context, branchId, "SalaryAssignment", row.id, {
      before: {
        employee: employee?.employeeNo ?? row.employeeId,
        payScale: payScales.find((entry) => entry.id === row.structureId)?.name ?? row.structureId,
        effectiveFrom: isoDate(row.effectiveFrom),
        note: row.note,
        ownValues: row.items.map((item) => ({
          component: codeOf.get(item.componentId) ?? item.componentId,
          value: item.value,
        })),
      },
    });
  };

  return { assign, assignMany, deleteAssignment, employeeSalary, overview, preview };
};

const salaryAssignmentService = createSalaryAssignmentService();

export type { SalaryAssignmentServiceOptions };
export {
  assignmentOn,
  createSalaryAssignmentService,
  employeeSalaryOn,
  prismaSalaryAssignmentRepository,
  salaryAssignmentService,
};
