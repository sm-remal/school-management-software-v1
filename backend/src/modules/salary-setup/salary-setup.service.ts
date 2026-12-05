import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import {
  type AuditContext,
  BASIC_CODE,
  type ComponentChanges,
  type ComponentInput,
  type PayScale,
  type PayScaleChanges,
  type PayScaleDetail,
  type PayScaleInput,
  type SalaryBreakdown,
  type SalaryComponent,
  type SalaryLine,
  type SalarySetupRepository,
  type SalaryValueRow,
  type ValueChange,
  type ValueEntryInput,
} from "./salary-setup.interface";

// Payroll, step 1 (Phase 10.1). Client decision 19 (2026-11-25): salaries are
// built from components per post or employee, and changes carry a date.
// - Components (basic, house rent, PF, ...) and pay scales are
//   organization-wide, so changes need organization-wide branch access.
// - A pay scale value applies from its date until the next value of the same
//   scale and component. A percent of basic is rounded to whole taka.
// - BASIC is made by the migration; absence deductions (step 4) use it.
// See docs/PAYROLL.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;
const orgScope = { branchId: null } as const;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());

const componentSelect = {
  id: true,
  code: true,
  name: true,
  isAddition: true,
  isProvidentFund: true,
  calculation: true,
  displayOrder: true,
  status: true,
  _count: { select: { structures: true, assignmentItems: true, payrollComponents: true } },
} as const;

type ComponentRecord = Prisma.SalaryComponentGetPayload<{ select: typeof componentSelect }>;

const toComponent = (row: ComponentRecord): SalaryComponent => ({
  id: row.id,
  code: row.code,
  name: row.name,
  isAddition: row.isAddition,
  isProvidentFund: row.isProvidentFund,
  calculation: row.calculation,
  displayOrder: row.displayOrder,
  status: row.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
  valueCount: row._count.structures + row._count.assignmentItems,
  payrollCount: row._count.payrollComponents,
});

const payScaleSelect = {
  id: true,
  name: true,
  description: true,
  status: true,
  _count: { select: { items: true, assignments: true } },
} as const;

type PayScaleRecord = Prisma.SalaryStructureGetPayload<{ select: typeof payScaleSelect }>;

const toPayScale = (row: PayScaleRecord): PayScale => ({
  id: row.id,
  name: row.name,
  description: row.description,
  status: row.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
  valueCount: row._count.items,
  assignmentCount: row._count.assignments,
});

const valueSelect = {
  id: true,
  structureId: true,
  componentId: true,
  value: true,
  effectiveFrom: true,
  updatedAt: true,
  createdBy: { select: { name: true } },
} as const;

type ValueRecord = Prisma.SalaryStructureItemGetPayload<{ select: typeof valueSelect }>;

const toValue = (row: ValueRecord): SalaryValueRow => ({
  id: row.id,
  structureId: row.structureId,
  componentId: row.componentId,
  value: toNumber(row.value),
  effectiveFrom: row.effectiveFrom,
  createdByName: row.createdBy?.name ?? null,
  updatedAt: row.updatedAt,
});

const definedOnly = <T extends Record<string, unknown>>(data: T) =>
  Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));

const prismaSalarySetupRepository: SalarySetupRepository = {
  async listComponents() {
    const rows = await prisma.salaryComponent.findMany({
      where: orgScope,
      select: componentSelect,
    });
    return rows.map(toComponent);
  },
  async createComponent(data) {
    return toComponent(
      await prisma.salaryComponent.create({
        data: { ...orgScope, ...data },
        select: componentSelect,
      }),
    );
  },
  async updateComponent(componentId, data) {
    return toComponent(
      await prisma.salaryComponent.update({
        where: { id: componentId },
        data: definedOnly(data),
        select: componentSelect,
      }),
    );
  },
  async deleteComponent(componentId) {
    await prisma.salaryComponent.delete({ where: { id: componentId } });
  },
  async listPayScales() {
    const rows = await prisma.salaryStructure.findMany({
      where: orgScope,
      select: payScaleSelect,
    });
    return rows.map(toPayScale);
  },
  async createPayScale(data) {
    return toPayScale(
      await prisma.salaryStructure.create({
        data: { ...orgScope, ...data },
        select: payScaleSelect,
      }),
    );
  },
  async updatePayScale(structureId, data) {
    return toPayScale(
      await prisma.salaryStructure.update({
        where: { id: structureId },
        data: definedOnly(data),
        select: payScaleSelect,
      }),
    );
  },
  async deletePayScale(structureId) {
    await prisma.salaryStructure.delete({ where: { id: structureId } });
  },
  async listValues(structureId) {
    const rows = await prisma.salaryStructureItem.findMany({
      where: { structureId },
      select: valueSelect,
    });
    return rows.map(toValue);
  },
  async findValue(valueId) {
    const row = await prisma.salaryStructureItem.findUnique({
      where: { id: valueId },
      select: valueSelect,
    });
    return row ? toValue(row) : null;
  },
  async saveValues(changes, actorId) {
    if (changes.length === 0) return;
    await prisma.$transaction(async (tx) => {
      for (const change of changes) {
        await tx.salaryStructureItem.upsert({
          where: {
            structureId_componentId_effectiveFrom: {
              structureId: change.structureId,
              componentId: change.componentId,
              effectiveFrom: change.effectiveFrom,
            },
          },
          create: { ...change, createdById: actorId },
          update: { value: change.value, createdById: actorId },
        });
      }
    }, transactionOptions);
  },
  async deleteValue(valueId) {
    await prisma.salaryStructureItem.delete({ where: { id: valueId } });
  },
};

// ------------------------------------------------------------ pure helpers

const cents = (value: number): number => Math.round(value * 100);
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

// Basic first, then additions, then deductions, each by display order.
const byComponentOrder = (left: SalaryComponent, right: SalaryComponent): number =>
  Number(right.code === BASIC_CODE) - Number(left.code === BASIC_CODE) ||
  Number(right.isAddition) - Number(left.isAddition) ||
  left.displayOrder - right.displayOrder ||
  left.name.localeCompare(right.name);

// The value of a component in effect on a date: the latest one that starts
// on or before it. The monthly payroll (step 4) uses this.
const valueOn = (
  values: readonly SalaryValueRow[],
  componentId: string,
  date: Date,
): SalaryValueRow | null => {
  let found: SalaryValueRow | null = null;
  for (const row of values) {
    if (row.componentId !== componentId) continue;
    if (row.effectiveFrom.getTime() > date.getTime()) continue;
    if (!found || row.effectiveFrom.getTime() > found.effectiveFrom.getTime()) found = row;
  }
  return found;
};

// A percent of basic in taka, rounded to whole taka.
const percentOf = (basic: number, percent: number): number =>
  Math.round((cents(basic) * cents(percent)) / 1_000_000);

// One pay scale's salary on a date. Inactive components are listed only when
// they have a value, and are not counted. `own` holds an employee's own values
// (step 2), which replace the pay scale's values for those components; a
// percent component then uses the employee's own basic.
const salaryOn = (
  components: readonly SalaryComponent[],
  values: readonly SalaryValueRow[],
  date: Date,
  own: ReadonlyMap<string, number> = new Map(),
): SalaryBreakdown => {
  const ordered = [...components].sort(byComponentOrder);
  const basicComponent = ordered.find((component) => component.code === BASIC_CODE);
  const basicValue = basicComponent ? valueOn(values, basicComponent.id, date) : null;
  const basic = (basicComponent ? own.get(basicComponent.id) : undefined) ?? basicValue?.value ?? 0;
  let additions = 0;
  let deductions = 0;
  const lines: SalaryLine[] = [];
  for (const component of ordered) {
    const row = valueOn(values, component.id, date);
    const ownValue = own.get(component.id);
    if (!row && ownValue === undefined && component.status !== "ACTIVE") continue;
    const effective = ownValue ?? row?.value;
    const amount =
      component.status !== "ACTIVE" || effective === undefined
        ? 0
        : component.calculation === "PERCENT_OF_BASIC"
          ? percentOf(basic, effective)
          : effective;
    if (component.isAddition) additions += cents(amount);
    else deductions += cents(amount);
    lines.push({
      component,
      cell: row
        ? { valueId: row.id, value: row.value, effectiveFrom: isoDate(row.effectiveFrom) }
        : null,
      ownValue: ownValue ?? null,
      amount,
    });
  }
  return {
    lines,
    totals: {
      basic,
      additions: additions / 100,
      deductions: deductions / 100,
      net: (additions - deductions) / 100,
    },
  };
};

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const componentNotFound = () =>
  error(404, "SALARY_COMPONENT_NOT_FOUND", "The salary component was not found");
const payScaleNotFound = () =>
  error(404, "SALARY_PAY_SCALE_NOT_FOUND", "The pay scale was not found");

const isUniqueConflict = (value: unknown): boolean =>
  value instanceof Prisma.PrismaClientKnownRequestError && value.code === "P2002";

const sameName = (left: string, right: string): boolean =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

// ---------------------------------------------------------------- service

type SalarySetupServiceOptions = Readonly<{
  repository?: SalarySetupRepository;
  audit?: AuditServiceOptions;
  today?: () => Date;
}>;

const dhakaToday = (): Date =>
  asDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));

const createSalarySetupService = (options: SalarySetupServiceOptions = {}) => {
  const repository = options.repository ?? prismaSalarySetupRepository;
  const today = options.today ?? dhakaToday;

  const audit = (
    action: string,
    context: AuditContext,
    entityType: string,
    entityId: string,
    data: Readonly<{ before?: Record<string, unknown>; after?: Record<string, unknown> }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "payroll",
        branchId: null,
        entityType,
        entityId,
        ...(data.before ? { beforeData: data.before } : {}),
        ...(data.after ? { afterData: data.after } : {}),
      },
      options.audit,
    );

  // ---- components

  const listComponents = async (): Promise<readonly SalaryComponent[]> =>
    [...(await repository.listComponents())].sort(byComponentOrder);

  const findComponent = async (componentId: string): Promise<SalaryComponent> => {
    const component = (await repository.listComponents()).find((entry) => entry.id === componentId);
    if (!component) throw componentNotFound();
    return component;
  };

  const componentAudit = (component: SalaryComponent) => ({
    code: component.code,
    name: component.name,
    isAddition: component.isAddition,
    isProvidentFund: component.isProvidentFund,
    calculation: component.calculation,
    displayOrder: component.displayOrder,
    status: component.status,
  });

  const codeTaken = (code: string) =>
    error(
      409,
      "SALARY_COMPONENT_CODE_TAKEN",
      `A salary component with code ${code} already exists`,
    );

  const createComponent = async (
    input: ComponentInput,
    context: AuditContext,
  ): Promise<SalaryComponent> => {
    const code = input.code.trim().toUpperCase();
    if (input.isProvidentFund && input.isAddition) {
      throw error(422, "SALARY_COMPONENT_INVALID", "A provident fund component is a deduction");
    }
    if ((await repository.listComponents()).some((entry) => entry.code === code)) {
      throw codeTaken(code);
    }
    let component: SalaryComponent;
    try {
      component = await repository.createComponent({ ...input, code, name: input.name.trim() });
    } catch (caught) {
      if (isUniqueConflict(caught)) throw codeTaken(code);
      throw caught;
    }
    await audit("SALARY_COMPONENT_CREATED", context, "SalaryComponent", component.id, {
      after: componentAudit(component),
    });
    return component;
  };

  const updateComponent = async (
    componentId: string,
    changes: ComponentChanges,
    context: AuditContext,
  ): Promise<SalaryComponent> => {
    const before = await findComponent(componentId);
    const kindChanges =
      (changes.isAddition !== undefined && changes.isAddition !== before.isAddition) ||
      (changes.calculation !== undefined && changes.calculation !== before.calculation);
    if (before.code === BASIC_CODE) {
      const locked =
        kindChanges ||
        (changes.isProvidentFund !== undefined && changes.isProvidentFund) ||
        (changes.status !== undefined && changes.status !== "ACTIVE");
      if (locked) {
        throw error(
          409,
          "SALARY_BASIC_LOCKED",
          "The basic salary stays an active, fixed addition. Only its name and order can change.",
        );
      }
    }
    if (kindChanges && before.valueCount > 0) {
      throw error(
        409,
        "SALARY_COMPONENT_IN_USE",
        "Pay scales or employees have values for this component, so it cannot change between addition and deduction, or between taka and percent.",
      );
    }
    const isAddition = changes.isAddition ?? before.isAddition;
    const isProvidentFund = changes.isProvidentFund ?? before.isProvidentFund;
    if (isAddition && isProvidentFund) {
      throw error(422, "SALARY_COMPONENT_INVALID", "A provident fund component is a deduction");
    }
    const component = await repository.updateComponent(componentId, {
      ...changes,
      ...(changes.name === undefined ? {} : { name: changes.name.trim() }),
    });
    await audit("SALARY_COMPONENT_UPDATED", context, "SalaryComponent", component.id, {
      before: componentAudit(before),
      after: componentAudit(component),
    });
    return component;
  };

  // Only a component nothing uses can be deleted; otherwise make it inactive.
  const deleteComponent = async (componentId: string, context: AuditContext): Promise<void> => {
    const component = await findComponent(componentId);
    if (component.code === BASIC_CODE) {
      throw error(409, "SALARY_BASIC_LOCKED", "The basic salary component cannot be deleted");
    }
    if (component.valueCount + component.payrollCount > 0) {
      throw error(
        409,
        "SALARY_COMPONENT_IN_USE",
        "This component has pay scale or employee values, or payroll lines. Make it inactive instead of deleting it.",
      );
    }
    await repository.deleteComponent(componentId);
    await audit("SALARY_COMPONENT_DELETED", context, "SalaryComponent", component.id, {
      before: componentAudit(component),
    });
  };

  // ---- pay scales

  const listPayScales = async (): Promise<readonly PayScale[]> =>
    [...(await repository.listPayScales())].sort((left, right) =>
      left.name.localeCompare(right.name),
    );

  const findPayScale = async (structureId: string): Promise<PayScale> => {
    const payScale = (await repository.listPayScales()).find((entry) => entry.id === structureId);
    if (!payScale) throw payScaleNotFound();
    return payScale;
  };

  const payScaleAudit = (payScale: PayScale) => ({
    name: payScale.name,
    description: payScale.description,
    status: payScale.status,
  });

  const nameTaken = (name: string) =>
    error(409, "SALARY_PAY_SCALE_NAME_TAKEN", `A pay scale named "${name}" already exists`);

  const createPayScale = async (input: PayScaleInput, context: AuditContext): Promise<PayScale> => {
    const name = input.name.trim().replace(/\s+/g, " ");
    if ((await repository.listPayScales()).some((entry) => sameName(entry.name, name))) {
      throw nameTaken(name);
    }
    let payScale: PayScale;
    try {
      payScale = await repository.createPayScale({ name, description: input.description });
    } catch (caught) {
      if (isUniqueConflict(caught)) throw nameTaken(name);
      throw caught;
    }
    await audit("SALARY_PAY_SCALE_CREATED", context, "SalaryStructure", payScale.id, {
      after: payScaleAudit(payScale),
    });
    return payScale;
  };

  const updatePayScale = async (
    structureId: string,
    changes: PayScaleChanges,
    context: AuditContext,
  ): Promise<PayScale> => {
    const before = await findPayScale(structureId);
    const name = changes.name === undefined ? undefined : changes.name.trim().replace(/\s+/g, " ");
    if (
      name !== undefined &&
      (await repository.listPayScales()).some(
        (entry) => entry.id !== structureId && sameName(entry.name, name),
      )
    ) {
      throw nameTaken(name);
    }
    let payScale: PayScale;
    try {
      payScale = await repository.updatePayScale(structureId, { ...changes, name });
    } catch (caught) {
      if (isUniqueConflict(caught) && name !== undefined) throw nameTaken(name);
      throw caught;
    }
    await audit("SALARY_PAY_SCALE_UPDATED", context, "SalaryStructure", payScale.id, {
      before: payScaleAudit(before),
      after: payScaleAudit(payScale),
    });
    return payScale;
  };

  // A pay scale given to an employee cannot be deleted; make it inactive.
  // Its own values go with it, and are kept in the audit record.
  const deletePayScale = async (structureId: string, context: AuditContext): Promise<void> => {
    const payScale = await findPayScale(structureId);
    if (payScale.assignmentCount > 0) {
      throw error(
        409,
        "SALARY_PAY_SCALE_IN_USE",
        "Employees have this pay scale. Make it inactive instead of deleting it.",
      );
    }
    const [components, values] = await Promise.all([
      repository.listComponents(),
      repository.listValues(structureId),
    ]);
    const codeOf = new Map(components.map((component) => [component.id, component.code]));
    await repository.deletePayScale(structureId);
    await audit("SALARY_PAY_SCALE_DELETED", context, "SalaryStructure", payScale.id, {
      before: {
        ...payScaleAudit(payScale),
        values: values.map((row) => ({
          component: codeOf.get(row.componentId) ?? row.componentId,
          value: row.value,
          effectiveFrom: isoDate(row.effectiveFrom),
        })),
      },
    });
  };

  const getPayScale = async (
    structureId: string,
    date: string | undefined,
  ): Promise<PayScaleDetail> => {
    const [payScale, components, values] = await Promise.all([
      findPayScale(structureId),
      repository.listComponents(),
      repository.listValues(structureId),
    ]);
    const on = date ? asDate(date) : today();
    const componentOf = new Map(components.map((component) => [component.id, component]));
    const breakdown = salaryOn(components, values, on);
    const history = [...values]
      .sort(
        (left, right) =>
          right.effectiveFrom.getTime() - left.effectiveFrom.getTime() ||
          (componentOf.get(left.componentId)?.name ?? "").localeCompare(
            componentOf.get(right.componentId)?.name ?? "",
          ),
      )
      .map((row) => ({
        id: row.id,
        componentId: row.componentId,
        componentName: componentOf.get(row.componentId)?.name ?? "—",
        calculation: componentOf.get(row.componentId)?.calculation ?? "FIXED",
        value: row.value,
        effectiveFrom: isoDate(row.effectiveFrom),
        createdByName: row.createdByName,
        updatedAt: row.updatedAt.toISOString(),
      }));
    return { payScale, date: isoDate(on), ...breakdown, history };
  };

  // Sets a pay scale's values from a date. An entry that matches the value
  // already in effect on that date is skipped.
  const setValues = async (
    structureId: string,
    effectiveFrom: string,
    entries: readonly ValueEntryInput[],
    context: AuditContext,
  ): Promise<Readonly<{ saved: number; skipped: number; detail: PayScaleDetail }>> => {
    const from = asDate(effectiveFrom);
    const [payScale, components, values] = await Promise.all([
      findPayScale(structureId),
      repository.listComponents(),
      repository.listValues(structureId),
    ]);
    if (payScale.status !== "ACTIVE") {
      throw error(
        409,
        "SALARY_PAY_SCALE_INACTIVE",
        "This pay scale is inactive. Make it active to set values.",
      );
    }
    const componentOf = new Map(components.map((component) => [component.id, component]));
    const problems: string[] = [];
    const seen = new Set<string>();
    const changes: ValueChange[] = [];
    const audited: Record<string, unknown>[] = [];
    for (const entry of entries) {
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
      const current = valueOn(values, component.id, from);
      if (current && cents(current.value) === cents(entry.value)) continue;
      changes.push({
        structureId,
        componentId: component.id,
        value: cents(entry.value) / 100,
        effectiveFrom: from,
      });
      audited.push({
        component: component.code,
        calculation: component.calculation,
        before: current ? current.value : null,
        after: cents(entry.value) / 100,
      });
    }
    if (problems.length > 0) {
      throw error(422, "SALARY_VALUES_INVALID", "Some salary values were not accepted", problems);
    }
    await repository.saveValues(changes, context.actorId);
    if (changes.length > 0) {
      await audit("SALARY_VALUES_SET", context, "SalaryStructure", structureId, {
        after: { payScale: payScale.name, effectiveFrom, changes: audited },
      });
    }
    return {
      saved: changes.length,
      skipped: entries.length - changes.length,
      detail: await getPayScale(structureId, effectiveFrom),
    };
  };

  const deleteValue = async (valueId: string, context: AuditContext): Promise<void> => {
    const row = await repository.findValue(valueId);
    if (!row) throw error(404, "SALARY_VALUE_NOT_FOUND", "The salary value was not found");
    const [components, payScales] = await Promise.all([
      repository.listComponents(),
      repository.listPayScales(),
    ]);
    await repository.deleteValue(valueId);
    await audit("SALARY_VALUE_DELETED", context, "SalaryStructureItem", row.id, {
      before: {
        payScale: payScales.find((entry) => entry.id === row.structureId)?.name ?? row.structureId,
        component:
          components.find((entry) => entry.id === row.componentId)?.code ?? row.componentId,
        value: row.value,
        effectiveFrom: isoDate(row.effectiveFrom),
      },
    });
  };

  return {
    createComponent,
    createPayScale,
    deleteComponent,
    deletePayScale,
    deleteValue,
    getPayScale,
    listComponents,
    listPayScales,
    setValues,
    updateComponent,
    updatePayScale,
  };
};

const salarySetupService = createSalarySetupService();

export type { SalarySetupServiceOptions };
export {
  byComponentOrder,
  createSalarySetupService,
  percentOf,
  prismaSalarySetupRepository,
  salaryOn,
  salarySetupService,
  valueOn,
};
