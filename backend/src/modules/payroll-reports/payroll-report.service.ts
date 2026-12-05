import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import type { PayrollSnapshot } from "../payroll-runs/payroll-run.interface";
import type { AdvanceRow } from "../salary-advances/salary-advance.interface";
import { prismaSalaryAdvanceRepository } from "../salary-advances/salary-advance.service";
import type {
  Cell,
  PaymentMethod,
  PaymentRecord,
  PayrollReport,
  PayrollReportRepository,
  ReportBranch,
  ReportItem,
  ReportRun,
  ReportTable,
  RunStatus,
} from "./payroll-report.interface";

// Payroll, step 7 (Phase 10.7). Reports read approved payrolls (APPROVED,
// FINALIZED, PAID) and salary payments, never drafts; the advance report shows
// today's state, and the all-branch summary also shows the state of branches
// whose payroll is not approved. Each report is returned ready to show, save as
// CSV and print. See docs/PAYROLL.md.

const approvedStatuses: readonly RunStatus[] = ["APPROVED", "FINALIZED", "PAID"];

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

const prismaPayrollReportRepository: PayrollReportRepository = {
  async findBranch(branchId) {
    const row = await prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, name: true, organization: { select: { name: true } } },
    });
    return row ? { id: row.id, name: row.name, organizationName: row.organization.name } : null;
  },
  async listBranches() {
    const rows = await prisma.branch.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, name: true, organization: { select: { name: true } } },
      orderBy: { name: "asc" },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      organizationName: row.organization.name,
    }));
  },
  async approvedRuns(branchId, from, to) {
    const [fromYear, fromMonth] = from.split("-").map(Number) as [number, number];
    const [toYear, toMonth] = to.split("-").map(Number) as [number, number];
    const runs = await prisma.payrollRun.findMany({
      where: {
        branchId,
        status: { in: ["APPROVED", "FINALIZED", "PAID"] },
        AND: [
          {
            OR: [
              { periodYear: { gt: fromYear } },
              { periodYear: fromYear, periodMonth: { gte: fromMonth } },
            ],
          },
          {
            OR: [
              { periodYear: { lt: toYear } },
              { periodYear: toYear, periodMonth: { lte: toMonth } },
            ],
          },
        ],
      },
      select: {
        periodYear: true,
        periodMonth: true,
        status: true,
        items: {
          select: {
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
                componentName: true,
                amount: true,
                isAddition: true,
              },
            },
            payments: {
              where: { status: "COMPLETED" },
              select: { method: true, paidOn: true, reference: true },
            },
          },
        },
      },
    });
    return runs.map((run) => ({
      periodYear: run.periodYear,
      periodMonth: run.periodMonth,
      status: run.status,
      items: run.items.map((item) => {
        const snapshot = item.calculationSnapshot as unknown as PayrollSnapshot;
        const payment = item.payments[0];
        return {
          employeeId: item.employeeId,
          employeeNo: snapshot.employee.employeeNo,
          fullName: snapshot.employee.fullName,
          designationName: snapshot.employee.designationName,
          employedDays: snapshot.employed.days,
          absenceDays: snapshot.absence.days,
          basicSalary: toNumber(item.basicSalary),
          grossSalary: toNumber(item.grossSalary),
          totalDeduction: toNumber(item.totalDeduction),
          netSalary: toNumber(item.netSalary),
          lines: item.components.map((line) => ({ ...line, amount: toNumber(line.amount) })),
          payment: payment
            ? {
                method: payment.method,
                paidOn: payment.paidOn ? isoDate(payment.paidOn) : "",
                reference: payment.reference,
              }
            : null,
        };
      }),
    }));
  },
  async monthRuns(year, month) {
    const runs = await prisma.payrollRun.findMany({
      where: { periodYear: year, periodMonth: month },
      select: {
        branchId: true,
        status: true,
        employeeCount: true,
        totalGross: true,
        totalDeduction: true,
        totalNet: true,
        items: {
          select: { payments: { where: { status: "COMPLETED" }, select: { amount: true } } },
        },
      },
    });
    return runs.map((run) => ({
      branchId: run.branchId,
      status: run.status,
      employeeCount: run.employeeCount,
      totalGross: toNumber(run.totalGross),
      totalDeduction: toNumber(run.totalDeduction),
      totalNet: toNumber(run.totalNet),
      paidTotal:
        run.items
          .flatMap((item) => item.payments)
          .reduce((sum, payment) => sum + Math.round(toNumber(payment.amount) * 100), 0) / 100,
    }));
  },
  async payments(branchId, from, to) {
    const rows = await prisma.salaryPayment.findMany({
      where: {
        branchId,
        paidOn: { gte: from, lte: to },
        status: { in: ["COMPLETED", "REVERSED"] },
      },
      select: {
        paidOn: true,
        method: true,
        reference: true,
        amount: true,
        status: true,
        reversedAt: true,
        reverseReason: true,
        paidBy: { select: { name: true } },
        payrollItem: {
          select: {
            employee: { select: { employeeNo: true, fullName: true } },
            payrollRun: { select: { periodYear: true, periodMonth: true } },
          },
        },
      },
    });
    return rows.map((row) => ({
      paidOn: row.paidOn ? isoDate(row.paidOn) : "",
      month: monthKey(
        row.payrollItem.payrollRun.periodYear,
        row.payrollItem.payrollRun.periodMonth,
      ),
      employeeNo: row.payrollItem.employee.employeeNo,
      fullName: row.payrollItem.employee.fullName,
      method: row.method,
      reference: row.reference,
      amount: toNumber(row.amount),
      status: row.status === "REVERSED" ? ("REVERSED" as const) : ("COMPLETED" as const),
      paidByName: row.paidBy?.name ?? null,
      reversedOn: row.reversedAt ? isoDate(row.reversedAt) : null,
      reverseReason: row.reverseReason,
    }));
  },
  async findEmployee(employeeId) {
    const row = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        branchId: true,
        employeeNo: true,
        fullName: true,
        designation: { select: { name: true } },
      },
    });
    return row
      ? {
          id: row.id,
          branchId: row.branchId,
          employeeNo: row.employeeNo,
          fullName: row.fullName,
          designationName: row.designation?.name ?? null,
        }
      : null;
  },
  async componentName(componentId) {
    const row = await prisma.salaryComponent.findUnique({
      where: { id: componentId },
      select: { name: true },
    });
    return row?.name ?? null;
  },
  listAdvances: (branchId) => prismaSalaryAdvanceRepository.listAdvances({ branchId }),
};

// ------------------------------------------------------------ pure helpers

const cents = (value: number): number => Math.round(value * 100);
const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + cents(value), 0) / 100;
const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const byEmployeeNo = (left: { employeeNo: string }, right: { employeeNo: string }) =>
  left.employeeNo.localeCompare(right.employeeNo, undefined, { numeric: true });

const methodLabels: Readonly<Record<PaymentMethod, string>> = {
  CASH: "Cash",
  BANK: "Bank deposit",
  CHEQUE: "Cheque",
  BKASH: "bKash",
  NAGAD: "Nagad",
  ROCKET: "Rocket",
  CARD: "Card",
  OTHER: "Other",
};

const statusLabels: Readonly<Record<RunStatus, string>> = {
  DRAFT: "Draft",
  CALCULATED: "Calculated",
  SUBMITTED: "Submitted",
  APPROVED: "Approved",
  FINALIZED: "Being paid",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};

const signatures = ["Prepared by", "Accounts", "Head of institution"] as const;

// Deductions of an item by kind.
const deductionsOf = (item: ReportItem) => ({
  components: sum(
    item.lines
      .filter((line) => !line.isAddition && line.lineType === "COMPONENT")
      .map((line) => line.amount),
  ),
  absence: sum(item.lines.filter((line) => line.lineType === "ABSENCE").map((line) => line.amount)),
  advance: sum(item.lines.filter((line) => line.lineType === "ADVANCE").map((line) => line.amount)),
});

// One branch's month: earnings and deductions by component, and payments.
const monthlySummary = (
  branch: ReportBranch,
  month: string,
  run: ReportRun | null,
): PayrollReport => {
  const heading = [branch.organizationName, branch.name, `Payroll summary — ${month}`];
  const fileName = `payroll-summary-${branch.name}-${month}.csv`.replace(/[\s/\\]+/g, "_");
  if (!run) {
    return {
      heading,
      summary: `There is no approved payroll for ${month}.`,
      tables: [],
      fileName,
      signatures,
    };
  }
  // Group lines by kind and name.
  const groups = new Map<
    string,
    { kind: string; name: string; employees: number; amount: number; order: number }
  >();
  for (const item of run.items) {
    for (const line of item.lines) {
      const kind = line.isAddition
        ? "Earning"
        : line.lineType === "COMPONENT"
          ? "Deduction"
          : line.lineType === "ABSENCE"
            ? "Absence"
            : "Advance";
      const name =
        line.lineType === "COMPONENT"
          ? line.componentName
          : kind === "Absence"
            ? "Absence deduction"
            : "Advance instalments";
      const key = `${kind}:${line.componentId ?? name}`;
      const group = groups.get(key) ?? {
        kind,
        name,
        employees: 0,
        amount: 0,
        order: kind === "Earning" ? 0 : kind === "Deduction" ? 1 : kind === "Absence" ? 2 : 3,
      };
      group.employees += 1;
      group.amount = (cents(group.amount) + cents(line.amount)) / 100;
      groups.set(key, group);
    }
  }
  const gross = sum(run.items.map((item) => item.grossSalary));
  const deductions = sum(run.items.map((item) => item.totalDeduction));
  const net = sum(run.items.map((item) => item.netSalary));
  const ordered = [...groups.values()].sort(
    (left, right) => left.order - right.order || left.name.localeCompare(right.name),
  );
  const paid = run.items.filter((item) => item.payment);
  const unpaid = run.items.filter((item) => !item.payment && item.netSalary > 0);
  const byMethod = new Map<PaymentMethod, { count: number; amount: number }>();
  for (const item of paid) {
    const method = item.payment?.method as PaymentMethod;
    const entry = byMethod.get(method) ?? { count: 0, amount: 0 };
    entry.count += 1;
    entry.amount = (cents(entry.amount) + cents(item.netSalary)) / 100;
    byMethod.set(method, entry);
  }
  const lines: ReportTable = {
    title: "Earnings and deductions",
    columns: ["Kind", "Item", "Employees", "Taka"],
    rows: [
      ...ordered.map((group) => [group.kind, group.name, group.employees, group.amount]),
      ["", "Gross", run.items.length, gross],
      ["", "Total deductions", "", deductions],
      ["", "Net salary", run.items.length, net],
    ],
  };
  const payments: ReportTable = {
    title: "Payments",
    columns: ["Paid by", "Employees", "Taka"],
    rows: [
      ...[...byMethod].map(([method, entry]) => [methodLabels[method], entry.count, entry.amount]),
      ["Not paid yet", unpaid.length, sum(unpaid.map((item) => item.netSalary))],
    ],
  };
  return {
    heading,
    summary: `${statusLabels[run.status]}: ${run.items.length} employee(s), gross ${gross}, deductions ${deductions}, net ${net}; paid ${paid.length}, not paid ${unpaid.length}.`,
    tables: [lines, payments],
    fileName,
    signatures,
  };
};

// Employee × month table of one amount from the year's payrolls.
const yearGrid = (
  runs: readonly ReportRun[],
  title: string,
  pick: (item: ReportItem) => number | null,
): ReportTable => {
  const employees = new Map<
    string,
    {
      employeeNo: string;
      fullName: string;
      designationName: string | null;
      months: (number | null)[];
    }
  >();
  for (const run of runs) {
    for (const item of run.items) {
      const value = pick(item);
      if (value === null) continue;
      const row = employees.get(item.employeeId) ?? {
        employeeNo: item.employeeNo,
        fullName: item.fullName,
        designationName: item.designationName,
        months: Array.from({ length: 12 }, () => null),
      };
      row.months[run.periodMonth - 1] = value;
      employees.set(item.employeeId, row);
    }
  }
  const rows = [...employees.values()].sort(byEmployeeNo);
  const monthTotal = (index: number) => sum(rows.map((row) => row.months[index] ?? 0));
  return {
    title,
    columns: ["No.", "Employee", "Post", ...monthNames, "Total"],
    rows:
      rows.length === 0
        ? []
        : [
            ...rows.map((row): Cell[] => [
              row.employeeNo,
              row.fullName,
              row.designationName ?? "",
              ...row.months,
              sum(row.months.map((value) => value ?? 0)),
            ]),
            [
              "",
              "Total",
              "",
              ...monthNames.map((_, index) => monthTotal(index)),
              sum(monthNames.map((_, index) => monthTotal(index))),
            ],
          ],
  };
};

const yearRegister = (
  branch: ReportBranch,
  year: number,
  runs: readonly ReportRun[],
): PayrollReport => {
  const table = yearGrid(runs, `Net salary by month — ${year}`, (item) => item.netSalary);
  return {
    heading: [branch.organizationName, branch.name, `Salary register — ${year}`],
    summary:
      runs.length === 0
        ? `There is no approved payroll in ${year}.`
        : `${runs.length} approved month(s); ${table.rows.length - 1} employee(s).`,
    tables: runs.length === 0 ? [] : [table],
    fileName: `salary-register-${branch.name}-${year}.csv`.replace(/[\s/\\]+/g, "_"),
    signatures,
  };
};

// A component's (or the absence's, or advances') amounts by employee and month.
const componentRegister = (
  branch: ReportBranch,
  year: number,
  component: Readonly<{ key: string; name: string }>,
  runs: readonly ReportRun[],
): PayrollReport => {
  const matches = (item: ReportItem) => {
    const lines = item.lines.filter((line) =>
      component.key === "ABSENCE"
        ? line.lineType === "ABSENCE"
        : component.key === "ADVANCE"
          ? line.lineType === "ADVANCE"
          : line.componentId === component.key,
    );
    return lines.length === 0 ? null : sum(lines.map((line) => line.amount));
  };
  const table = yearGrid(runs, `${component.name} by month — ${year}`, matches);
  return {
    heading: [branch.organizationName, branch.name, `${component.name} register — ${year}`],
    summary:
      table.rows.length === 0
        ? `No approved payroll in ${year} has ${component.name}.`
        : `${table.rows.length - 1} employee(s); total ${table.rows.at(-1)?.at(-1)}.`,
    tables: table.rows.length === 0 ? [] : [table],
    fileName: `${component.name}-register-${branch.name}-${year}.csv`.replace(/[\s/\\]+/g, "_"),
    signatures,
  };
};

// One employee's year, month by month.
const employeeStatement = (
  branch: ReportBranch,
  employee: Readonly<{
    id: string;
    employeeNo: string;
    fullName: string;
    designationName: string | null;
  }>,
  year: number,
  runs: readonly ReportRun[],
): PayrollReport => {
  const rows = runs
    .flatMap((run) => {
      const item = run.items.find((entry) => entry.employeeId === employee.id);
      return item ? [{ run, item }] : [];
    })
    .sort((left, right) => left.run.periodMonth - right.run.periodMonth);
  const table: ReportTable = {
    title: `Salary statement — ${year}`,
    columns: [
      "Month",
      "Days",
      "Gross",
      "PF & other",
      "Absence",
      "Advance",
      "Net",
      "Paid on",
      "Paid by",
      "Reference",
    ],
    rows:
      rows.length === 0
        ? []
        : [
            ...rows.map(({ run, item }): Cell[] => {
              const deductions = deductionsOf(item);
              return [
                monthKey(run.periodYear, run.periodMonth),
                item.employedDays,
                item.grossSalary,
                deductions.components,
                deductions.absence,
                deductions.advance,
                item.netSalary,
                item.payment?.paidOn ?? "Not paid",
                item.payment ? methodLabels[item.payment.method] : "",
                item.payment?.reference ?? "",
              ];
            }),
            [
              "Total",
              "",
              sum(rows.map(({ item }) => item.grossSalary)),
              sum(rows.map(({ item }) => deductionsOf(item).components)),
              sum(rows.map(({ item }) => deductionsOf(item).absence)),
              sum(rows.map(({ item }) => deductionsOf(item).advance)),
              sum(rows.map(({ item }) => item.netSalary)),
              "",
              "",
              "",
            ],
          ],
  };
  return {
    heading: [
      branch.organizationName,
      branch.name,
      `Salary statement — ${employee.fullName} (${employee.employeeNo})${employee.designationName ? `, ${employee.designationName}` : ""} — ${year}`,
    ],
    summary:
      rows.length === 0
        ? `${employee.fullName} has no approved payroll in ${year}.`
        : `${rows.length} month(s); net ${table.rows.at(-1)?.[6]}.`,
    tables: rows.length === 0 ? [] : [table],
    fileName: `salary-statement-${employee.employeeNo}-${year}.csv`.replace(/[\s/\\]+/g, "_"),
    signatures,
  };
};

// Salaries paid between two dates, by method, and reversed records.
const paymentRegister = (
  branch: ReportBranch,
  from: string,
  to: string,
  records: readonly PaymentRecord[],
): PayrollReport => {
  const paid = records
    .filter((record) => record.status === "COMPLETED")
    .sort((left, right) => left.paidOn.localeCompare(right.paidOn) || byEmployeeNo(left, right));
  const reversed = records
    .filter((record) => record.status === "REVERSED")
    .sort((left, right) => left.paidOn.localeCompare(right.paidOn));
  const byMethod = new Map<PaymentMethod, { count: number; amount: number }>();
  for (const record of paid) {
    const entry = byMethod.get(record.method) ?? { count: 0, amount: 0 };
    entry.count += 1;
    entry.amount = (cents(entry.amount) + cents(record.amount)) / 100;
    byMethod.set(record.method, entry);
  }
  const total = sum(paid.map((record) => record.amount));
  return {
    heading: [branch.organizationName, branch.name, `Salary payments — ${from} to ${to}`],
    summary: `${paid.length} salary payment(s), ${total} taka; ${reversed.length} reversed.`,
    tables: [
      {
        title: "Salaries paid",
        columns: [
          "Paid on",
          "Month",
          "No.",
          "Employee",
          "Paid by",
          "Reference",
          "Taka",
          "Recorded by",
        ],
        rows:
          paid.length === 0
            ? []
            : [
                ...paid.map((record): Cell[] => [
                  record.paidOn,
                  record.month,
                  record.employeeNo,
                  record.fullName,
                  methodLabels[record.method],
                  record.reference ?? "",
                  record.amount,
                  record.paidByName ?? "",
                ]),
                ["", "", "", "Total", "", "", total, ""],
              ],
      },
      {
        title: "By how paid",
        columns: ["Paid by", "Payments", "Taka"],
        rows: [...byMethod].map(([method, entry]) => [
          methodLabels[method],
          entry.count,
          entry.amount,
        ]),
      },
      {
        title: "Reversed records",
        columns: ["Paid on", "Month", "No.", "Employee", "Taka", "Reversed on", "Reason"],
        rows: reversed.map((record) => [
          record.paidOn,
          record.month,
          record.employeeNo,
          record.fullName,
          record.amount,
          record.reversedOn ?? "",
          record.reverseReason ?? "",
        ]),
        note: "Reversed records are wrong entries; they are not counted in the totals.",
      },
    ],
    fileName: `salary-payments-${branch.name}-${from}-${to}.csv`.replace(/[\s/\\]+/g, "_"),
    signatures,
  };
};

// Advances today: running ones, and every advance given in a year.
const advanceReport = (
  branch: ReportBranch,
  year: number,
  advances: readonly AdvanceRow[],
  today: string,
): PayrollReport => {
  const recovered = (advance: AdvanceRow) =>
    sum(
      advance.instalments
        .filter((instalment) => instalment.status !== "PENDING")
        .map((instalment) => instalment.amount),
    );
  const left = (advance: AdvanceRow) =>
    advance.status === "CANCELLED" ? 0 : (cents(advance.amount) - cents(recovered(advance))) / 100;
  const next = (advance: AdvanceRow) => {
    const instalment = [...advance.instalments]
      .filter((entry) => entry.status === "PENDING")
      .sort((leftEntry, rightEntry) => leftEntry.month.getTime() - rightEntry.month.getTime())[0];
    return instalment ? `${instalment.month.toISOString().slice(0, 7)}: ${instalment.amount}` : "";
  };
  const running = advances
    .filter((advance) => advance.status === "ACTIVE")
    .sort((leftAdvance, rightAdvance) => byEmployeeNo(leftAdvance, rightAdvance));
  const given = advances
    .filter((advance) => advance.givenOn.getUTCFullYear() === year)
    .sort(
      (leftAdvance, rightAdvance) => leftAdvance.givenOn.getTime() - rightAdvance.givenOn.getTime(),
    );
  const statusText = { ACTIVE: "Running", CLOSED: "Paid back", CANCELLED: "Cancelled" } as const;
  return {
    heading: [branch.organizationName, branch.name, `Salary advances — ${today}`],
    summary: `${running.length} running advance(s), ${sum(running.map(left))} taka still to recover; ${given.length} given in ${year}.`,
    tables: [
      {
        title: `Running advances on ${today}`,
        columns: [
          "Advance",
          "Given on",
          "No.",
          "Employee",
          "Amount",
          "Recovered",
          "Left",
          "Next instalment",
        ],
        rows:
          running.length === 0
            ? []
            : [
                ...running.map((advance): Cell[] => [
                  advance.advanceNo,
                  isoDate(advance.givenOn),
                  advance.employeeNo,
                  advance.employeeName,
                  advance.amount,
                  recovered(advance),
                  left(advance),
                  next(advance),
                ]),
                [
                  "",
                  "",
                  "",
                  "Total",
                  sum(running.map((advance) => advance.amount)),
                  sum(running.map(recovered)),
                  sum(running.map(left)),
                  "",
                ],
              ],
      },
      {
        title: `Advances given in ${year}`,
        columns: ["Advance", "Given on", "No.", "Employee", "Amount", "State", "Recovered", "Left"],
        rows: given.map((advance) => [
          advance.advanceNo,
          isoDate(advance.givenOn),
          advance.employeeNo,
          advance.employeeName,
          advance.amount,
          statusText[advance.status],
          recovered(advance),
          left(advance),
        ]),
      },
    ],
    fileName: `salary-advances-${branch.name}-${today}.csv`.replace(/[\s/\\]+/g, "_"),
    signatures,
  };
};

// Every branch's payroll of a month (Head Office).
const allBranches = (
  month: string,
  branches: readonly ReportBranch[],
  runs: readonly {
    branchId: string;
    status: RunStatus;
    employeeCount: number;
    totalGross: number;
    totalDeduction: number;
    totalNet: number;
    paidTotal: number;
  }[],
): PayrollReport => {
  const runOf = new Map(runs.map((run) => [run.branchId, run]));
  const approved = runs.filter((run) => approvedStatuses.includes(run.status));
  const rows = branches.map((branch): Cell[] => {
    const run = runOf.get(branch.id);
    if (!run) return [branch.name, "Not made", null, null, null, null, null, null];
    const counted = approvedStatuses.includes(run.status);
    return [
      branch.name,
      statusLabels[run.status],
      run.employeeCount,
      counted ? run.totalGross : null,
      counted ? run.totalDeduction : null,
      counted ? run.totalNet : null,
      counted ? run.paidTotal : null,
      counted ? (cents(run.totalNet) - cents(run.paidTotal)) / 100 : null,
    ];
  });
  const total = (pick: (run: (typeof runs)[number]) => number) => sum(approved.map(pick));
  return {
    heading: [branches[0]?.organizationName ?? "", "All branches", `Payroll summary — ${month}`],
    summary: `${approved.length} of ${branches.length} branch(es) approved; ${branches.length - runs.length} not made yet.`,
    tables: [
      {
        title: `Branches — ${month}`,
        columns: [
          "Branch",
          "Payroll",
          "Employees",
          "Gross",
          "Deductions",
          "Net",
          "Paid",
          "Still to pay",
        ],
        rows: [
          ...rows,
          [
            "Total (approved)",
            "",
            total((run) => run.employeeCount),
            total((run) => run.totalGross),
            total((run) => run.totalDeduction),
            total((run) => run.totalNet),
            total((run) => run.paidTotal),
            (cents(total((run) => run.totalNet)) - cents(total((run) => run.paidTotal))) / 100,
          ],
        ],
        note: "Amounts count approved payrolls only; a draft or submitted payroll shows its state.",
      },
    ],
    fileName: `payroll-all-branches-${month}.csv`,
    signatures,
  };
};

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string) =>
  new AppError(status, message, { code });

// ---------------------------------------------------------------- service

type PayrollReportServiceOptions = Readonly<{
  repository?: PayrollReportRepository;
  today?: () => string;
}>;

const createPayrollReportService = (options: PayrollReportServiceOptions = {}) => {
  const repository = options.repository ?? prismaPayrollReportRepository;
  const today =
    options.today ??
    (() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));

  const branchOf = async (branchId: string) => {
    const branch = await repository.findBranch(branchId);
    if (!branch) throw error(404, "BRANCH_NOT_FOUND", "The branch was not found");
    return branch;
  };

  const monthly = async (branchId: string, month: string) => {
    const branch = await branchOf(branchId);
    const runs = await repository.approvedRuns(branchId, month, month);
    return monthlySummary(branch, month, runs[0] ?? null);
  };

  const yearly = async (branchId: string, year: number) => {
    const branch = await branchOf(branchId);
    return yearRegister(
      branch,
      year,
      await repository.approvedRuns(branchId, `${year}-01`, `${year}-12`),
    );
  };

  const component = async (branchId: string, year: number, key: string) => {
    const branch = await branchOf(branchId);
    const name =
      key === "ABSENCE"
        ? "Absence deduction"
        : key === "ADVANCE"
          ? "Advance instalments"
          : await repository.componentName(key);
    if (!name) throw error(404, "SALARY_COMPONENT_NOT_FOUND", "The salary component was not found");
    return componentRegister(
      branch,
      year,
      { key, name },
      await repository.approvedRuns(branchId, `${year}-01`, `${year}-12`),
    );
  };

  const employee = async (branchId: string, employeeId: string, year: number) => {
    const branch = await branchOf(branchId);
    const found = await repository.findEmployee(employeeId);
    if (!found || found.branchId !== branchId) {
      throw error(404, "SALARY_EMPLOYEE_NOT_FOUND", "The employee was not found in this branch");
    }
    return employeeStatement(
      branch,
      found,
      year,
      await repository.approvedRuns(branchId, `${year}-01`, `${year}-12`),
    );
  };

  const payments = async (branchId: string, from: string, to: string) => {
    const branch = await branchOf(branchId);
    const start = new Date(`${from}T00:00:00.000Z`);
    const end = new Date(`${to}T00:00:00.000Z`);
    if (end.getTime() < start.getTime()) {
      throw error(422, "PAYROLL_REPORT_RANGE_INVALID", "The end date is before the start date");
    }
    if ((end.getTime() - start.getTime()) / 86_400_000 > 366) {
      throw error(422, "PAYROLL_REPORT_RANGE_INVALID", "Choose at most 366 days");
    }
    return paymentRegister(branch, from, to, await repository.payments(branchId, start, end));
  };

  const advances = async (branchId: string, year: number | undefined) => {
    const branch = await branchOf(branchId);
    const day = today();
    return advanceReport(
      branch,
      year ?? Number(day.slice(0, 4)),
      await repository.listAdvances(branchId),
      day,
    );
  };

  const all = async (month: string) => {
    const [year, number] = month.split("-").map(Number) as [number, number];
    const [branches, runs] = await Promise.all([
      repository.listBranches(),
      repository.monthRuns(year, number),
    ]);
    return allBranches(month, branches, runs);
  };

  return { advances, all, component, employee, monthly, payments, yearly };
};

const payrollReportService = createPayrollReportService();

export type { PayrollReportServiceOptions };
export { createPayrollReportService, payrollReportService, prismaPayrollReportRepository };
