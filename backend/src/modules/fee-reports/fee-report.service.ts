import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import type {
  AgeAmounts,
  AgeBucket,
  AgingReport,
  AgingRow,
  CollectionPaymentRow,
  CollectionReport,
  DueBillRow,
  DuesReport,
  DuesRow,
  DueStudentRow,
  FeeReportRepository,
  Ledger,
  LedgerBillRow,
  LedgerEntry,
  LedgerKind,
  LedgerPaymentRow,
  MethodAmounts,
  MonthlyBillRow,
  MonthlyFigures,
  MonthlySummary,
  PaymentMethod,
  ReportBranch,
  ReportScope,
} from "./fee-report.interface";

// Fee reports (Phase 8 step 6). Rules (docs/FEES.md):
// - Every day is a day in Dhaka (UTC+6, no daylight saving).
// - Dues list: live bills with money due, one line per student, with the
//   student's class this year and the first guardian's phone. "Overdue" is
//   money on bills whose due date is before today. An optional month keeps
//   only bills of that month or earlier (the billing month, or the due month
//   of a one-time bill).
// - Collection: money received on receipts that were not reversed, by the day
//   it came in; refunds by the day the money went back. Net = received -
//   refunded. A reversed receipt (a wrong entry) is not counted anywhere.
// - Ledger: bills (after discount), fines, waived fines, payments, refunds and
//   cancelled bills by date, with a running balance. A reversed payment is
//   shown but not counted. The closing balance is what the live bills owe.
// - Monthly summary: monthly bills of the month and one-time bills due in it,
//   by class (by class name across branches), by branch and by fee head.

const MAX_RANGE_DAYS = 366;
const DAY = 24 * 60 * 60 * 1000;
const DHAKA_OFFSET = 6 * 60 * 60 * 1000;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());
const cents = (value: number): number => Math.round(value * 100);
const fromCents = (value: number): number => value / 100;

// The calendar day of a moment in Dhaka, as YYYY-MM-DD.
const dhakaDay = (value: Date): string =>
  new Date(value.getTime() + DHAKA_OFFSET).toISOString().slice(0, 10);
// The moment a Dhaka day starts.
const dhakaStart = (day: string): Date =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) - DHAKA_OFFSET);
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const monthStart = (month: string): Date => new Date(`${month}-01T00:00:00.000Z`);
const nextMonth = (month: string): Date => {
  const start = monthStart(month);
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
};

const error = (status: number, code: string, message: string) =>
  new AppError(status, message, { code });

const sumCents = (values: readonly number[]): number =>
  fromCents(values.reduce((sum, value) => sum + cents(value), 0));

const naturalCompare = (left: string | null, right: string | null): number =>
  (left ?? "￿").localeCompare(right ?? "￿", "en", { numeric: true });

// ------------------------------------------------------------ prisma access

const branchSelect = {
  id: true,
  name: true,
  code: true,
  organization: { select: { name: true } },
} as const;

const toBranch = (row: {
  id: string;
  name: string;
  code: string;
  organization: { name: string };
}): ReportBranch => ({
  id: row.id,
  name: row.name,
  code: row.code,
  organizationName: row.organization.name,
});

const branchFilter = (branchIds: readonly string[] | null) =>
  branchIds ? { branchId: { in: [...branchIds] } } : {};

const prismaFeeReportRepository: FeeReportRepository = {
  async findBranch(branchId) {
    const row = await prisma.branch.findUnique({ where: { id: branchId }, select: branchSelect });
    return row ? toBranch(row) : null;
  },
  async findBranches() {
    const rows = await prisma.branch.findMany({
      where: { status: "ACTIVE" },
      select: branchSelect,
      orderBy: { name: "asc" },
    });
    return rows.map(toBranch);
  },
  async findDueBills(branchId) {
    const rows = await prisma.feeInvoice.findMany({
      where: { branchId, status: { in: ["ISSUED", "PARTIALLY_PAID"] }, balance: { gt: 0 } },
      select: {
        id: true,
        studentId: true,
        kind: true,
        billingMonth: true,
        dueDate: true,
        issueDate: true,
        balance: true,
      },
    });
    return rows.map((row) => ({ ...row, balance: toNumber(row.balance) }));
  },
  async findDueStudents(_branchId, studentIds) {
    const rows = await prisma.student.findMany({
      where: { id: { in: [...studentIds] } },
      select: {
        id: true,
        fullName: true,
        studentNumber: true,
        enrollments: {
          where: { academicYear: { isCurrent: true } },
          orderBy: { startDate: "desc" },
          take: 1,
          select: {
            rollNumber: true,
            class: { select: { id: true, name: true, displayOrder: true } },
            section: { select: { id: true, name: true } },
          },
        },
        guardians: {
          orderBy: [{ isPrimary: "desc" }, { id: "asc" }],
          take: 1,
          select: { guardian: { select: { name: true, phone: true } } },
        },
      },
    });
    return rows.map((row): DueStudentRow => {
      const enrollment = row.enrollments[0];
      const guardian = row.guardians[0]?.guardian;
      return {
        id: row.id,
        name: row.fullName,
        studentNumber: row.studentNumber,
        classId: enrollment?.class.id ?? null,
        className: enrollment?.class.name ?? null,
        classOrder: enrollment?.class.displayOrder ?? null,
        sectionId: enrollment?.section?.id ?? null,
        sectionName: enrollment?.section?.name ?? null,
        rollNumber: enrollment?.rollNumber ?? null,
        guardianName: guardian?.name ?? null,
        guardianPhone: guardian?.phone ?? null,
      };
    });
  },
  async findCollection(branchIds, from, to) {
    const rows = await prisma.feePayment.findMany({
      where: {
        ...branchFilter(branchIds),
        OR: [
          { status: { in: ["COMPLETED", "REFUNDED"] }, paidAt: { gte: from, lt: to } },
          { status: "REFUNDED", refundedAt: { gte: from, lt: to } },
        ],
      },
      select: {
        id: true,
        branchId: true,
        receiptNo: true,
        amount: true,
        method: true,
        status: true,
        paidAt: true,
        refundedAt: true,
        refundMethod: true,
        receivedBy: { select: { name: true } },
        allocations: {
          select: { amount: true, invoice: { select: { class: { select: { name: true } } } } },
        },
      },
    });
    return rows.map(
      (row): CollectionPaymentRow => ({
        id: row.id,
        branchId: row.branchId,
        receiptNo: row.receiptNo,
        amount: toNumber(row.amount),
        method: row.method,
        status: row.status === "REFUNDED" ? "REFUNDED" : "COMPLETED",
        paidAt: row.paidAt,
        refundedAt: row.refundedAt,
        refundMethod: row.refundMethod,
        receivedByName: row.receivedBy?.name ?? null,
        allocations: row.allocations.map((entry) => ({
          amount: toNumber(entry.amount),
          className: entry.invoice.class?.name ?? null,
        })),
      }),
    );
  },
  async findLedgerStudent(studentId) {
    const row = await prisma.student.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        branchId: true,
        fullName: true,
        studentNumber: true,
        enrollments: {
          where: { academicYear: { isCurrent: true } },
          orderBy: { startDate: "desc" },
          take: 1,
          select: {
            rollNumber: true,
            class: { select: { name: true } },
            section: { select: { name: true } },
          },
        },
      },
    });
    if (!row) return null;
    const enrollment = row.enrollments[0];
    return {
      id: row.id,
      branchId: row.branchId,
      name: row.fullName,
      studentNumber: row.studentNumber,
      className: enrollment?.class.name ?? null,
      sectionName: enrollment?.section?.name ?? null,
      rollNumber: enrollment?.rollNumber ?? null,
    };
  },
  async findLedgerBills(branchId, studentId) {
    const rows = await prisma.feeInvoice.findMany({
      where: { branchId, studentId },
      select: {
        id: true,
        invoiceNo: true,
        title: true,
        kind: true,
        billingMonth: true,
        issueDate: true,
        subtotal: true,
        discountTotal: true,
        total: true,
        balance: true,
        status: true,
        cancelledAt: true,
        cancelReason: true,
        fines: {
          select: {
            id: true,
            amount: true,
            reason: true,
            addedAt: true,
            waivedAt: true,
            waiveReason: true,
          },
        },
      },
    });
    return rows.map(
      (row): LedgerBillRow => ({
        ...row,
        subtotal: toNumber(row.subtotal),
        discountTotal: toNumber(row.discountTotal),
        total: toNumber(row.total),
        balance: toNumber(row.balance),
        fines: row.fines.map((fine) => ({ ...fine, amount: toNumber(fine.amount) })),
      }),
    );
  },
  async findLedgerPayments(branchId, studentId) {
    const rows = await prisma.feePayment.findMany({
      where: { branchId, studentId },
      select: {
        id: true,
        receiptNo: true,
        amount: true,
        method: true,
        reference: true,
        status: true,
        paidAt: true,
        reversedAt: true,
        reversalReason: true,
        refundedAt: true,
        refundMethod: true,
        refundReference: true,
        allocations: { select: { invoice: { select: { invoiceNo: true } } } },
      },
    });
    return rows.map(
      (row): LedgerPaymentRow => ({
        id: row.id,
        receiptNo: row.receiptNo,
        amount: toNumber(row.amount),
        method: row.method,
        reference: row.reference,
        status: row.status,
        paidAt: row.paidAt,
        reversedAt: row.reversedAt,
        reversalReason: row.reversalReason,
        refundedAt: row.refundedAt,
        refundMethod: row.refundMethod,
        refundReference: row.refundReference,
        invoiceNos: row.allocations.map((entry) => entry.invoice.invoiceNo),
      }),
    );
  },
  async findYears(branchId) {
    return prisma.academicYear.findMany({
      where: { branchId },
      select: { id: true, name: true, startDate: true, endDate: true, isCurrent: true },
      orderBy: { startDate: "desc" },
    });
  },
  async findMonthBills(branchIds, start, next) {
    const rows = await prisma.feeInvoice.findMany({
      where: {
        ...branchFilter(branchIds),
        OR: [
          { kind: "MONTHLY", billingMonth: start },
          { kind: "ONE_TIME", dueDate: { gte: start, lt: next } },
        ],
      },
      select: {
        branchId: true,
        status: true,
        subtotal: true,
        discountTotal: true,
        fineTotal: true,
        total: true,
        paidTotal: true,
        balance: true,
        class: { select: { name: true, displayOrder: true } },
        items: {
          select: {
            amount: true,
            discountAmount: true,
            feeCategory: { select: { name: true, displayOrder: true } },
          },
        },
      },
    });
    return rows.map(
      (row): MonthlyBillRow => ({
        branchId: row.branchId,
        className: row.class?.name ?? null,
        classOrder: row.class?.displayOrder ?? null,
        status: row.status,
        subtotal: toNumber(row.subtotal),
        discountTotal: toNumber(row.discountTotal),
        fineTotal: toNumber(row.fineTotal),
        total: toNumber(row.total),
        paidTotal: toNumber(row.paidTotal),
        balance: toNumber(row.balance),
        items: row.items.map((item) => ({
          headName: item.feeCategory.name,
          headOrder: item.feeCategory.displayOrder,
          amount: toNumber(item.amount),
          discountAmount: toNumber(item.discountAmount),
        })),
      }),
    );
  },
};

// ------------------------------------------------------------ pure reports

const NO_CLASS = "No class";

// The month a bill belongs to: its billing month, or for a one-time bill the
// month it is due (or was issued).
const billMonth = (bill: DueBillRow): string =>
  (bill.billingMonth ? isoDate(bill.billingMonth) : isoDate(bill.dueDate ?? bill.issueDate)).slice(
    0,
    7,
  );

type DuesFilter = Readonly<{
  classId?: string | undefined;
  sectionId?: string | undefined;
  upToMonth?: string | undefined;
  overdueOnly?: boolean | undefined;
  minDue?: number | undefined;
}>;

const buildDues = (
  branch: ReportBranch,
  bills: readonly DueBillRow[],
  students: readonly DueStudentRow[],
  filter: DuesFilter,
  today: string,
): DuesReport => {
  const todayStart = Date.parse(`${today}T00:00:00.000Z`);
  const byStudent = new Map<string, DueBillRow[]>();
  for (const bill of bills) {
    if (filter.upToMonth && billMonth(bill) > filter.upToMonth) continue;
    const list = byStudent.get(bill.studentId) ?? [];
    list.push(bill);
    byStudent.set(bill.studentId, list);
  }
  const studentById = new Map(students.map((student) => [student.id, student]));
  const rows: (DuesRow & { classOrder: number | null })[] = [];
  for (const [studentId, list] of byStudent) {
    const student = studentById.get(studentId);
    if (!student) continue;
    if (filter.classId && student.classId !== filter.classId) continue;
    if (filter.sectionId && student.sectionId !== filter.sectionId) continue;
    const due = sumCents(list.map((bill) => bill.balance));
    const overdue = sumCents(
      list
        .filter((bill) => bill.dueDate !== null && bill.dueDate.getTime() < todayStart)
        .map((bill) => bill.balance),
    );
    if (filter.overdueOnly && cents(overdue) === 0) continue;
    if (filter.minDue !== undefined && cents(due) < cents(filter.minDue)) continue;
    rows.push({
      studentId,
      name: student.name,
      studentNumber: student.studentNumber,
      className: student.className,
      classOrder: student.classOrder,
      sectionName: student.sectionName,
      rollNumber: student.rollNumber,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      bills: list.length,
      oldestMonth: list.map(billMonth).sort()[0] ?? null,
      due,
      overdue,
    });
  }
  rows.sort(
    (left, right) =>
      (left.classOrder ?? Number.MAX_SAFE_INTEGER) -
        (right.classOrder ?? Number.MAX_SAFE_INTEGER) ||
      naturalCompare(left.className, right.className) ||
      naturalCompare(left.sectionName, right.sectionName) ||
      naturalCompare(left.rollNumber, right.rollNumber) ||
      left.name.localeCompare(right.name),
  );
  const classes = new Map<
    string,
    { className: string; students: number; due: number; overdue: number }
  >();
  for (const row of rows) {
    const name = row.className ?? NO_CLASS;
    const entry = classes.get(name) ?? { className: name, students: 0, due: 0, overdue: 0 };
    entry.students += 1;
    entry.due = fromCents(cents(entry.due) + cents(row.due));
    entry.overdue = fromCents(cents(entry.overdue) + cents(row.overdue));
    classes.set(name, entry);
  }
  return {
    branch,
    today,
    upToMonth: filter.upToMonth ?? null,
    rows: rows.map(({ classOrder: _order, ...row }) => row),
    byClass: [...classes.values()],
    totals: {
      students: rows.length,
      bills: rows.reduce((sum, row) => sum + row.bills, 0),
      due: sumCents(rows.map((row) => row.due)),
      overdue: sumCents(rows.map((row) => row.overdue)),
    },
  };
};

// ------------------------------------------------------------ dues by age

const AGE_BUCKETS: readonly AgeBucket[] = [
  "notDue",
  "days1to30",
  "days31to60",
  "days61to90",
  "over90",
];

const bucketOf = (days: number): AgeBucket =>
  days <= 0
    ? "notDue"
    : days <= 30
      ? "days1to30"
      : days <= 60
        ? "days31to60"
        : days <= 90
          ? "days61to90"
          : "over90";

const zeroAmounts = (): Record<AgeBucket, number> => ({
  notDue: 0,
  days1to30: 0,
  days31to60: 0,
  days61to90: 0,
  over90: 0,
});

// Adds amounts bucket by bucket, in cents.
const addAmounts = (target: Record<AgeBucket, number>, add: AgeAmounts) => {
  for (const bucket of AGE_BUCKETS) {
    target[bucket] = fromCents(cents(target[bucket]) + cents(add[bucket]));
  }
};

// Days past the bill's due date, or past its issue day (Dhaka) without one.
// Zero or less means it is not due yet.
const daysPastDue = (bill: DueBillRow, todayStart: number): number => {
  const start = bill.dueDate
    ? bill.dueDate.getTime()
    : Date.parse(`${dhakaDay(bill.issueDate)}T00:00:00.000Z`);
  return Math.floor((todayStart - start) / DAY);
};

type AgingFilter = Readonly<{
  classId?: string | undefined;
  sectionId?: string | undefined;
  overdueOnly?: boolean | undefined;
  minDue?: number | undefined;
  sort?: "oldest" | "class" | undefined;
}>;

const buildAging = (
  branch: ReportBranch,
  bills: readonly DueBillRow[],
  students: readonly DueStudentRow[],
  filter: AgingFilter,
  today: string,
): AgingReport => {
  const todayStart = Date.parse(`${today}T00:00:00.000Z`);
  const sort = filter.sort ?? "oldest";
  const studentById = new Map(students.map((student) => [student.id, student]));
  const byStudent = new Map<string, DueBillRow[]>();
  for (const bill of bills) {
    byStudent.set(bill.studentId, [...(byStudent.get(bill.studentId) ?? []), bill]);
  }
  const rows: (AgingRow & { classOrder: number | null })[] = [];
  for (const [studentId, list] of byStudent) {
    const student = studentById.get(studentId);
    if (!student) continue;
    if (filter.classId && student.classId !== filter.classId) continue;
    if (filter.sectionId && student.sectionId !== filter.sectionId) continue;
    const amounts = zeroAmounts();
    let oldestDays: number | null = null;
    for (const bill of list) {
      const days = daysPastDue(bill, todayStart);
      const bucket = bucketOf(days);
      amounts[bucket] = fromCents(cents(amounts[bucket]) + cents(bill.balance));
      if (days > 0) oldestDays = Math.max(oldestDays ?? 0, days);
    }
    const total = sumCents(list.map((bill) => bill.balance));
    if (filter.overdueOnly && oldestDays === null) continue;
    if (filter.minDue !== undefined && cents(total) < cents(filter.minDue)) continue;
    rows.push({
      studentId,
      name: student.name,
      studentNumber: student.studentNumber,
      className: student.className,
      classOrder: student.classOrder,
      sectionName: student.sectionName,
      rollNumber: student.rollNumber,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      amounts,
      total,
      oldestDays,
    });
  }
  const byClassOrder = (left: (typeof rows)[number], right: (typeof rows)[number]) =>
    (left.classOrder ?? Number.MAX_SAFE_INTEGER) - (right.classOrder ?? Number.MAX_SAFE_INTEGER) ||
    naturalCompare(left.className, right.className) ||
    naturalCompare(left.sectionName, right.sectionName) ||
    naturalCompare(left.rollNumber, right.rollNumber) ||
    left.name.localeCompare(right.name);
  rows.sort(
    sort === "oldest"
      ? (left, right) =>
          (right.oldestDays ?? -1) - (left.oldestDays ?? -1) ||
          cents(right.total) - cents(left.total) ||
          byClassOrder(left, right)
      : byClassOrder,
  );
  // Classes in class order, whatever the row order.
  const classes = new Map<
    string,
    {
      className: string;
      order: number;
      students: number;
      amounts: Record<AgeBucket, number>;
      total: number;
    }
  >();
  for (const row of rows) {
    const name = row.className ?? NO_CLASS;
    const entry = classes.get(name) ?? {
      className: name,
      order: row.classOrder ?? Number.MAX_SAFE_INTEGER,
      students: 0,
      amounts: zeroAmounts(),
      total: 0,
    };
    entry.students += 1;
    addAmounts(entry.amounts, row.amounts);
    entry.total = fromCents(cents(entry.total) + cents(row.total));
    classes.set(name, entry);
  }
  const totals = zeroAmounts();
  for (const row of rows) addAmounts(totals, row.amounts);
  return {
    branch,
    today,
    sort,
    rows: rows.map(({ classOrder: _order, ...row }) => row),
    byClass: [...classes.values()]
      .sort(
        (left, right) =>
          left.order - right.order || naturalCompare(left.className, right.className),
      )
      .map(({ order: _order, ...entry }) => entry),
    totals: {
      students: rows.length,
      amounts: totals,
      total: sumCents(rows.map((row) => row.total)),
    },
  };
};

// Adds cents to a method bucket.
const addTo = (bucket: Map<PaymentMethod, number>, method: PaymentMethod, amount: number) =>
  bucket.set(method, (bucket.get(method) ?? 0) + cents(amount));
const methodAmounts = (bucket: Map<PaymentMethod, number>): MethodAmounts =>
  Object.fromEntries([...bucket].map(([method, value]) => [method, fromCents(value)]));

const buildCollection = (
  branches: readonly ReportBranch[],
  allBranches: boolean,
  payments: readonly CollectionPaymentRow[],
  from: string,
  to: string,
): CollectionReport => {
  const inRange = (moment: Date | null) => {
    if (!moment) return false;
    const day = dhakaDay(moment);
    return day >= from && day <= to;
  };
  const receivedByMethod = new Map<PaymentMethod, number>();
  const refundedByMethod = new Map<PaymentMethod, number>();
  let received = 0;
  let receivedCount = 0;
  let refunded = 0;
  let refundedCount = 0;
  const days = new Map<
    string,
    { byMethod: Map<PaymentMethod, number>; received: number; refunded: number }
  >();
  const dayOf = (day: string) => {
    const entry = days.get(day) ?? { byMethod: new Map(), received: 0, refunded: 0 };
    days.set(day, entry);
    return entry;
  };
  const classes = new Map<string, { received: number; refunded: number }>();
  const classOf = (name: string | null) => {
    const key = name ?? NO_CLASS;
    const entry = classes.get(key) ?? { received: 0, refunded: 0 };
    classes.set(key, entry);
    return entry;
  };
  const collectors = new Map<string, { count: number; received: number }>();
  const branchTotals = new Map<string, { received: number; refunded: number }>();
  const branchOf = (id: string) => {
    const entry = branchTotals.get(id) ?? { received: 0, refunded: 0 };
    branchTotals.set(id, entry);
    return entry;
  };

  for (const payment of payments) {
    const amount = cents(payment.amount);
    if (inRange(payment.paidAt)) {
      received += amount;
      receivedCount += 1;
      addTo(receivedByMethod, payment.method, payment.amount);
      const day = dayOf(dhakaDay(payment.paidAt));
      day.received += amount;
      addTo(day.byMethod, payment.method, payment.amount);
      for (const entry of payment.allocations)
        classOf(entry.className).received += cents(entry.amount);
      const name = payment.receivedByName ?? "Unknown";
      const collector = collectors.get(name) ?? { count: 0, received: 0 };
      collector.count += 1;
      collector.received += amount;
      collectors.set(name, collector);
      branchOf(payment.branchId).received += amount;
    }
    if (payment.status === "REFUNDED" && inRange(payment.refundedAt) && payment.refundedAt) {
      refunded += amount;
      refundedCount += 1;
      addTo(refundedByMethod, payment.refundMethod ?? payment.method, payment.amount);
      dayOf(dhakaDay(payment.refundedAt)).refunded += amount;
      for (const entry of payment.allocations)
        classOf(entry.className).refunded += cents(entry.amount);
      branchOf(payment.branchId).refunded += amount;
    }
  }

  const branchName = new Map(branches.map((branch) => [branch.id, branch.name]));
  return {
    branches,
    allBranches,
    from,
    to,
    totals: {
      received: { count: receivedCount, amount: fromCents(received) },
      refunded: { count: refundedCount, amount: fromCents(refunded) },
      net: fromCents(received - refunded),
      receivedByMethod: methodAmounts(receivedByMethod),
      refundedByMethod: methodAmounts(refundedByMethod),
    },
    days: [...days]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, entry]) => ({
        date,
        receivedByMethod: methodAmounts(entry.byMethod),
        received: fromCents(entry.received),
        refunded: fromCents(entry.refunded),
        net: fromCents(entry.received - entry.refunded),
      })),
    byClass: [...classes]
      .sort(([left], [right]) => naturalCompare(left, right))
      .map(([className, entry]) => ({
        className,
        received: fromCents(entry.received),
        refunded: fromCents(entry.refunded),
        net: fromCents(entry.received - entry.refunded),
      })),
    byCollector: [...collectors]
      .sort(([, left], [, right]) => right.received - left.received)
      .map(([name, entry]) => ({ name, count: entry.count, received: fromCents(entry.received) })),
    byBranch: branches
      .filter((branch) => allBranches || branchTotals.has(branch.id))
      .map((branch) => {
        const entry = branchTotals.get(branch.id) ?? { received: 0, refunded: 0 };
        return {
          branchId: branch.id,
          branchName: branchName.get(branch.id) ?? branch.id,
          received: fromCents(entry.received),
          refunded: fromCents(entry.refunded),
          net: fromCents(entry.received - entry.refunded),
        };
      }),
  };
};

const methodWords: Readonly<Record<PaymentMethod, string>> = {
  CASH: "cash",
  BANK: "bank deposit",
  CHEQUE: "cheque",
  BKASH: "bKash",
  NAGAD: "Nagad",
  ROCKET: "Rocket",
  CARD: "card",
  OTHER: "other",
};

// Same moment: bills first, then fines, waivers, payments, refunds, cancels.
const kindOrder: Readonly<Record<LedgerKind, number>> = {
  BILL: 0,
  FINE: 1,
  FINE_WAIVED: 2,
  PAYMENT: 3,
  PAYMENT_REVERSED: 3,
  REFUND: 4,
  BILL_CANCELLED: 5,
};

type RawEntry = Readonly<{
  at: Date;
  kind: LedgerKind;
  reference: string;
  description: string;
  debit: number;
  credit: number;
}>;

const ledgerEntries = (
  bills: readonly LedgerBillRow[],
  payments: readonly LedgerPaymentRow[],
): RawEntry[] => {
  const entries: RawEntry[] = [];
  for (const bill of bills) {
    const month = bill.billingMonth ? ` (${isoDate(bill.billingMonth).slice(0, 7)})` : "";
    const discount =
      cents(bill.discountTotal) > 0
        ? `; fee ${bill.subtotal} less discount ${bill.discountTotal}`
        : "";
    entries.push({
      at: bill.issueDate,
      kind: "BILL",
      reference: bill.invoiceNo,
      description: `${bill.title}${month}${discount}`,
      debit: fromCents(cents(bill.subtotal) - cents(bill.discountTotal)),
      credit: 0,
    });
    for (const fine of bill.fines) {
      entries.push({
        at: fine.addedAt,
        kind: "FINE",
        reference: bill.invoiceNo,
        description: `Fine: ${fine.reason}`,
        debit: fine.amount,
        credit: 0,
      });
      if (fine.waivedAt) {
        entries.push({
          at: fine.waivedAt,
          kind: "FINE_WAIVED",
          reference: bill.invoiceNo,
          description: `Fine waived: ${fine.waiveReason ?? ""}`,
          debit: 0,
          credit: fine.amount,
        });
      }
    }
    if (bill.status === "CANCELLED" && bill.cancelledAt) {
      entries.push({
        at: bill.cancelledAt,
        kind: "BILL_CANCELLED",
        reference: bill.invoiceNo,
        description: `Bill cancelled: ${bill.cancelReason ?? ""}`,
        debit: 0,
        credit: bill.total,
      });
    }
  }
  for (const payment of payments) {
    const how = `${methodWords[payment.method]}${payment.reference ? ` ${payment.reference}` : ""}`;
    const forBills = payment.invoiceNos.length > 0 ? ` for ${payment.invoiceNos.join(", ")}` : "";
    if (payment.status === "REVERSED") {
      entries.push({
        at: payment.paidAt,
        kind: "PAYMENT_REVERSED",
        reference: payment.receiptNo,
        description: `Payment by ${how}${forBills}, reversed on ${payment.reversedAt ? dhakaDay(payment.reversedAt) : "—"}: ${payment.reversalReason ?? ""}`,
        debit: 0,
        credit: payment.amount,
      });
      continue;
    }
    entries.push({
      at: payment.paidAt,
      kind: "PAYMENT",
      reference: payment.receiptNo,
      description: `Payment by ${how}${forBills}`,
      debit: 0,
      credit: payment.amount,
    });
    if (payment.status === "REFUNDED" && payment.refundedAt) {
      const back = payment.refundMethod ? methodWords[payment.refundMethod] : "—";
      entries.push({
        at: payment.refundedAt,
        kind: "REFUND",
        reference: payment.receiptNo,
        description: `Refund by ${back}${payment.refundReference ? ` ${payment.refundReference}` : ""}: ${payment.reversalReason ?? ""}`,
        debit: payment.amount,
        credit: 0,
      });
    }
  }
  return entries.sort(
    (left, right) =>
      left.at.getTime() - right.at.getTime() ||
      kindOrder[left.kind] - kindOrder[right.kind] ||
      left.reference.localeCompare(right.reference),
  );
};

const counts = (entry: RawEntry): number =>
  entry.kind === "PAYMENT_REVERSED" ? 0 : cents(entry.debit) - cents(entry.credit);

const buildLedger = (
  base: Omit<Ledger, "opening" | "entries" | "totals" | "closing">,
  raw: readonly RawEntry[],
  window: Readonly<{ from: Date; to: Date }> | null,
): Ledger => {
  let balance = 0;
  let debit = 0;
  let credit = 0;
  let opening = 0;
  const entries: LedgerEntry[] = [];
  for (const entry of raw) {
    if (window && entry.at.getTime() < window.from.getTime()) {
      opening += counts(entry);
      balance += counts(entry);
      continue;
    }
    if (window && entry.at.getTime() >= window.to.getTime()) continue;
    const counted = entry.kind !== "PAYMENT_REVERSED";
    balance += counts(entry);
    if (counted) {
      debit += cents(entry.debit);
      credit += cents(entry.credit);
    }
    entries.push({
      date: dhakaDay(entry.at),
      at: entry.at.toISOString(),
      kind: entry.kind,
      reference: entry.reference,
      description: entry.description,
      debit: entry.debit,
      credit: entry.credit,
      balance: counted ? fromCents(balance) : null,
    });
  }
  return {
    ...base,
    opening: fromCents(opening),
    entries,
    totals: { debit: fromCents(debit), credit: fromCents(credit) },
    closing: fromCents(balance),
  };
};

type Figures = {
  bills: number;
  cancelled: number;
  fee: number;
  discount: number;
  fine: number;
  net: number;
  paid: number;
  due: number;
};
const emptyFigures = (): Figures => ({
  bills: 0,
  cancelled: 0,
  fee: 0,
  discount: 0,
  fine: 0,
  net: 0,
  paid: 0,
  due: 0,
});
const addBill = (figures: Figures, bill: MonthlyBillRow) => {
  if (bill.status === "CANCELLED") {
    figures.cancelled += 1;
    return;
  }
  figures.bills += 1;
  figures.fee += cents(bill.subtotal);
  figures.discount += cents(bill.discountTotal);
  figures.fine += cents(bill.fineTotal);
  figures.net += cents(bill.total);
  figures.paid += cents(bill.paidTotal);
  figures.due += cents(bill.balance);
};
const finish = (figures: Figures): MonthlyFigures => ({
  bills: figures.bills,
  cancelled: figures.cancelled,
  fee: fromCents(figures.fee),
  discount: fromCents(figures.discount),
  fine: fromCents(figures.fine),
  net: fromCents(figures.net),
  paid: fromCents(figures.paid),
  due: fromCents(figures.due),
  rate: figures.net > 0 ? Math.round((figures.paid / figures.net) * 1000) / 10 : null,
});

const buildMonthly = (
  branches: readonly ReportBranch[],
  allBranches: boolean,
  month: string,
  bills: readonly MonthlyBillRow[],
): MonthlySummary => {
  const totals = emptyFigures();
  // Classes are per branch, so across branches they are joined by name.
  const classes = new Map<string, { name: string; order: number; figures: Figures }>();
  const byBranch = new Map<string, Figures>();
  const heads = new Map<
    string,
    { head: string; order: number; amount: number; discount: number }
  >();
  for (const bill of bills) {
    addBill(totals, bill);
    const name = bill.className ?? NO_CLASS;
    const key = name.trim().toLowerCase();
    const entry = classes.get(key) ?? {
      name,
      order: bill.classOrder ?? Number.MAX_SAFE_INTEGER,
      figures: emptyFigures(),
    };
    addBill(entry.figures, bill);
    classes.set(key, entry);
    const branch = byBranch.get(bill.branchId) ?? emptyFigures();
    addBill(branch, bill);
    byBranch.set(bill.branchId, branch);
    if (bill.status === "CANCELLED") continue;
    for (const item of bill.items) {
      const head = heads.get(item.headName) ?? {
        head: item.headName,
        order: item.headOrder,
        amount: 0,
        discount: 0,
      };
      head.amount += cents(item.amount);
      head.discount += cents(item.discountAmount);
      heads.set(item.headName, head);
    }
  }
  return {
    branches,
    allBranches,
    month,
    byClass: [...classes.values()]
      .sort((left, right) => left.order - right.order || naturalCompare(left.name, right.name))
      .map((entry) => ({ className: entry.name, ...finish(entry.figures) })),
    byBranch: branches
      .filter((branch) => allBranches || byBranch.has(branch.id))
      .map((branch) => ({
        branchId: branch.id,
        branchName: branch.name,
        ...finish(byBranch.get(branch.id) ?? emptyFigures()),
      })),
    byHead: [...heads.values()]
      .sort((left, right) => left.order - right.order || left.head.localeCompare(right.head))
      .map((head) => ({
        head: head.head,
        amount: fromCents(head.amount),
        discount: fromCents(head.discount),
        net: fromCents(head.amount - head.discount),
      })),
    totals: finish(totals),
  };
};

// ---------------------------------------------------------------- service

type FeeReportServiceOptions = Readonly<{
  repository?: FeeReportRepository;
  today?: () => string;
}>;

type CollectionQuery = Readonly<{ from: string; to: string }>;

const createFeeReportService = (options: FeeReportServiceOptions = {}) => {
  const repository = options.repository ?? prismaFeeReportRepository;
  const today = options.today ?? (() => dhakaDay(new Date()));

  const branchOf = async (branchId: string) => {
    const branch = await repository.findBranch(branchId);
    if (!branch) throw error(404, "FEE_REPORT_BRANCH_NOT_FOUND", "The branch was not found");
    return branch;
  };

  const scopeBranches = async (scope: ReportScope) =>
    scope.kind === "all" ? repository.findBranches() : [await branchOf(scope.branchId)];

  const dues = async (branchId: string, filter: DuesFilter): Promise<DuesReport> => {
    const branch = await branchOf(branchId);
    const bills = await repository.findDueBills(branchId);
    const studentIds = [...new Set(bills.map((bill) => bill.studentId))];
    const students =
      studentIds.length > 0 ? await repository.findDueStudents(branchId, studentIds) : [];
    return buildDues(branch, bills, students, filter, today());
  };

  // The same live bills as the dues list, grouped by how long they are overdue.
  const aging = async (branchId: string, filter: AgingFilter): Promise<AgingReport> => {
    const branch = await branchOf(branchId);
    const bills = await repository.findDueBills(branchId);
    const studentIds = [...new Set(bills.map((bill) => bill.studentId))];
    const students =
      studentIds.length > 0 ? await repository.findDueStudents(branchId, studentIds) : [];
    return buildAging(branch, bills, students, filter, today());
  };

  const collection = async (
    scope: ReportScope,
    query: CollectionQuery,
  ): Promise<CollectionReport> => {
    if (query.from > query.to) {
      throw error(422, "FEE_REPORT_INVALID", "The start date is after the end date");
    }
    const days = (Date.parse(query.to) - Date.parse(query.from)) / DAY + 1;
    if (days > MAX_RANGE_DAYS) {
      throw error(422, "FEE_REPORT_INVALID", `Choose at most ${MAX_RANGE_DAYS} days`);
    }
    const branches = await scopeBranches(scope);
    const payments = await repository.findCollection(
      scope.kind === "all" ? null : [scope.branchId],
      dhakaStart(query.from),
      new Date(dhakaStart(query.to).getTime() + DAY),
    );
    return buildCollection(branches, scope.kind === "all", payments, query.from, query.to);
  };

  const ledger = async (
    branchId: string,
    studentId: string,
    academicYearId: string | undefined,
  ): Promise<Ledger> => {
    const [branch, student] = await Promise.all([
      branchOf(branchId),
      repository.findLedgerStudent(studentId),
    ]);
    if (!student || student.branchId !== branchId) {
      throw error(404, "FEE_REPORT_STUDENT_NOT_FOUND", "The student was not found in this branch");
    }
    const [bills, payments, years] = await Promise.all([
      repository.findLedgerBills(branchId, studentId),
      repository.findLedgerPayments(branchId, studentId),
      repository.findYears(branchId),
    ]);
    let period: Ledger["period"] = null;
    let window: { from: Date; to: Date } | null = null;
    if (academicYearId) {
      const year = years.find((entry) => entry.id === academicYearId);
      if (!year) throw error(404, "FEE_REPORT_YEAR_NOT_FOUND", "The academic year was not found");
      const from = isoDate(year.startDate);
      const to = isoDate(year.endDate);
      period = { academicYearId: year.id, name: year.name, from, to };
      window = { from: dhakaStart(from), to: new Date(dhakaStart(to).getTime() + DAY) };
    }
    return buildLedger(
      {
        branch,
        student,
        years: years.map((year) => ({ id: year.id, name: year.name, isCurrent: year.isCurrent })),
        period,
      },
      ledgerEntries(bills, payments),
      window,
    );
  };

  const monthly = async (scope: ReportScope, month: string): Promise<MonthlySummary> => {
    const branches = await scopeBranches(scope);
    const bills = await repository.findMonthBills(
      scope.kind === "all" ? null : [scope.branchId],
      monthStart(month),
      nextMonth(month),
    );
    return buildMonthly(branches, scope.kind === "all", month, bills);
  };

  return { aging, collection, dues, ledger, monthly };
};

const feeReportService = createFeeReportService();

export type { AgingFilter, CollectionQuery, DuesFilter, FeeReportServiceOptions };
export {
  billMonth,
  bucketOf,
  buildAging,
  buildCollection,
  buildDues,
  buildLedger,
  buildMonthly,
  createFeeReportService,
  dhakaDay,
  dhakaStart,
  feeReportService,
  ledgerEntries,
  prismaFeeReportRepository,
};
