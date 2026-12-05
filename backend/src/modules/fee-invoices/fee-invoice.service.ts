import { randomUUID } from "node:crypto";
import type { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { reserveSequenceValues } from "../../utility/numberSequence";
import { discountAmount, discountFor } from "../fee-discounts/fee-discount.service";
import type { FeeHead, FeeRateRow } from "../fees/fee.interface";
import { classKeyOf, prismaFeeRepository, rateOn } from "../fees/fee.service";
import type {
  ApprovedDiscount,
  AuditContext,
  BillDetail,
  BillFilter,
  BillPlan,
  BillState,
  BillStudent,
  BillSummaryRow,
  BillView,
  BillYear,
  InvoiceRepository,
  LiveBill,
  NewBill,
  PlanRow,
} from "./fee-invoice.interface";

// Student bills (Phase 8 step 3). Client decisions (2026-11-25): monthly fees
// are due on the 10th; fees come from the fee list less approved discounts.
// Rules (docs/FEES.md):
// - Monthly bills: every active student of the branch's current academic year
//   (or of one class) gets one bill per month with the MONTHLY heads. The rate
//   and the discount are those in effect on the 1st of the month. A student
//   who joined during the month pays the full month.
// - One-time bills: chosen ONE_TIME heads (admission, session, exam fee) under
//   a title such as "Annual exam fee 2026", for a class or chosen students, at
//   the rates in effect on the day the bills are made.
// - A student has one live bill per month, and one per one-time title. Running
//   the same bills again only bills those left out; the database checks it too.
// - A bill of 0 taka (a 100% discount) is made as PAID, so it stays on record.
// - Only a bill with no payment can be cancelled, with a reason. Nothing is
//   deleted. OVERDUE is shown for an unpaid bill past its due date; there is no
//   automatic fine (the office adds a fine by hand in step 4).

const MONTHLY_DUE_DAY = 10;
const transactionOptions = { maxWait: 15_000, timeout: 120_000 } as const;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());

const summarySelect = {
  id: true,
  invoiceNo: true,
  kind: true,
  title: true,
  billingMonth: true,
  issueDate: true,
  dueDate: true,
  subtotal: true,
  discountTotal: true,
  fineTotal: true,
  total: true,
  paidTotal: true,
  balance: true,
  status: true,
  student: { select: { id: true, fullName: true, studentNumber: true } },
  class: { select: { name: true } },
  section: { select: { name: true } },
} as const;

type SummaryRecord = Prisma.FeeInvoiceGetPayload<{ select: typeof summarySelect }>;

const toSummary = (row: SummaryRecord): BillSummaryRow => ({
  id: row.id,
  invoiceNo: row.invoiceNo,
  kind: row.kind,
  title: row.title,
  billingMonth: row.billingMonth,
  student: {
    id: row.student.id,
    name: row.student.fullName,
    studentNumber: row.student.studentNumber,
  },
  className: row.class?.name ?? null,
  sectionName: row.section?.name ?? null,
  issueDate: row.issueDate,
  dueDate: row.dueDate,
  subtotal: toNumber(row.subtotal),
  discountTotal: toNumber(row.discountTotal),
  fineTotal: toNumber(row.fineTotal),
  total: toNumber(row.total),
  paidTotal: toNumber(row.paidTotal),
  balance: toNumber(row.balance),
  // DRAFT and OVERDUE are not stored by this module.
  status: row.status === "DRAFT" || row.status === "OVERDUE" ? "ISSUED" : row.status,
});

const detailSelect = {
  ...summarySelect,
  branchId: true,
  studentId: true,
  academicYearId: true,
  cancelledAt: true,
  cancelReason: true,
  createdBy: { select: { name: true } },
  cancelledBy: { select: { name: true } },
  fines: {
    select: {
      id: true,
      amount: true,
      reason: true,
      addedAt: true,
      waivedAt: true,
      waiveReason: true,
      addedBy: { select: { name: true } },
      waivedBy: { select: { name: true } },
    },
    orderBy: { addedAt: "asc" },
  },
  allocations: {
    select: {
      amount: true,
      payment: { select: { id: true, receiptNo: true, paidAt: true, method: true, status: true } },
    },
  },
  items: {
    select: {
      itemType: true,
      description: true,
      amount: true,
      discountAmount: true,
      feeCategory: { select: { name: true, displayOrder: true } },
    },
  },
} as const;

const prismaInvoiceRepository: InvoiceRepository = {
  async findBranch(branchId) {
    const branch = await prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        id: true,
        code: true,
        name: true,
        address: true,
        phone: true,
        organization: { select: { name: true } },
      },
    });
    return branch
      ? {
          id: branch.id,
          code: branch.code,
          name: branch.name,
          address: branch.address,
          phone: branch.phone,
          organizationName: branch.organization.name,
        }
      : null;
  },
  async findCurrentYear(branchId) {
    return prisma.academicYear.findFirst({
      where: { branchId, isCurrent: true },
      select: { id: true, name: true, startDate: true, endDate: true },
    });
  },
  async findClasses(branchId) {
    return prisma.class.findMany({
      where: { branchId, status: "ACTIVE" },
      select: { id: true, name: true },
      orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
    });
  },
  async findStudents(yearId, classId, studentIds) {
    const rows = await prisma.enrollment.findMany({
      where: {
        academicYearId: yearId,
        status: "ACTIVE",
        student: { status: "ACTIVE" },
        ...(classId ? { classId } : {}),
        ...(studentIds ? { studentId: { in: [...studentIds] } } : {}),
      },
      select: {
        studentId: true,
        rollNumber: true,
        classId: true,
        sectionId: true,
        class: { select: { name: true } },
        section: { select: { name: true } },
        student: { select: { fullName: true, studentNumber: true } },
      },
    });
    return rows.map((row) => ({
      studentId: row.studentId,
      name: row.student.fullName,
      studentNumber: row.student.studentNumber,
      rollNumber: row.rollNumber,
      classId: row.classId,
      className: row.class.name,
      sectionId: row.sectionId,
      sectionName: row.section?.name ?? null,
    }));
  },
  async findLiveMonthly(studentIds, month) {
    if (studentIds.length === 0) return [];
    return prisma.feeInvoice.findMany({
      where: {
        studentId: { in: [...studentIds] },
        kind: "MONTHLY",
        billingMonth: month,
        status: { not: "CANCELLED" },
      },
      select: { studentId: true, invoiceNo: true },
    });
  },
  async findLiveOneTime(studentIds, title) {
    if (studentIds.length === 0) return [];
    return prisma.feeInvoice.findMany({
      where: {
        studentId: { in: [...studentIds] },
        kind: "ONE_TIME",
        title: { equals: title.trim(), mode: "insensitive" },
        status: { not: "CANCELLED" },
      },
      select: { studentId: true, invoiceNo: true },
    });
  },
  listHeads: () => prismaFeeRepository.listHeads(),
  listRates: () => prismaFeeRepository.listRates(),
  async findApprovedDiscounts(studentIds) {
    if (studentIds.length === 0) return [];
    const rows = await prisma.studentFeePolicy.findMany({
      where: { studentId: { in: [...studentIds] }, status: "APPROVED" },
      select: {
        id: true,
        studentId: true,
        status: true,
        feeCategoryId: true,
        validFrom: true,
        validTo: true,
        concessionType: true,
        concessionValue: true,
      },
    });
    return rows.map((row) => ({
      id: row.id,
      studentId: row.studentId,
      status: row.status,
      feeCategoryId: row.feeCategoryId,
      validFrom: row.validFrom,
      validTo: row.validTo,
      type: row.concessionType === "FIXED_AMOUNT" ? "FIXED_AMOUNT" : "PERCENTAGE",
      value: toNumber(row.concessionValue),
    }));
  },
  async createBills(branch, yearId, bills, actorId) {
    if (bills.length === 0) return { created: [], skipped: [] };
    return prisma.$transaction(async (tx) => {
      // One bill run per branch at a time.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`fee-bills:${branch.id}`}))`;
      const studentIds = bills.map((bill) => bill.studentId);
      const live = await tx.feeInvoice.findMany({
        where: { studentId: { in: studentIds }, status: { not: "CANCELLED" } },
        select: { studentId: true, kind: true, billingMonth: true, title: true },
      });
      const taken = new Set(
        live.map((row) =>
          row.kind === "MONTHLY"
            ? `M:${row.studentId}:${row.billingMonth?.toISOString()}`
            : `O:${row.studentId}:${row.title.trim().toLowerCase()}`,
        ),
      );
      const keyOf = (bill: NewBill) =>
        bill.kind === "MONTHLY"
          ? `M:${bill.studentId}:${bill.billingMonth?.toISOString()}`
          : `O:${bill.studentId}:${bill.title.trim().toLowerCase()}`;
      const fresh = bills.filter((bill) => !taken.has(keyOf(bill)));
      const skipped = bills.filter((bill) => taken.has(keyOf(bill))).map((bill) => bill.studentId);
      if (fresh.length === 0) return { created: [], skipped };

      const year = new Date().getUTCFullYear();
      const first = await reserveSequenceValues(
        tx,
        "FEE_INVOICE",
        branch.id,
        String(year),
        fresh.length,
      );
      const rows = fresh.map((bill, index) => ({
        id: randomUUID(),
        bill,
        invoiceNo: `${branch.code}-INV-${String(year % 100).padStart(2, "0")}-${String(first + index).padStart(6, "0")}`,
      }));
      await tx.feeInvoice.createMany({
        data: rows.map(({ id, bill, invoiceNo }) => ({
          id,
          branchId: branch.id,
          studentId: bill.studentId,
          academicYearId: yearId,
          classId: bill.classId,
          sectionId: bill.sectionId,
          kind: bill.kind,
          billingMonth: bill.billingMonth,
          title: bill.title,
          invoiceNo,
          dueDate: bill.dueDate,
          subtotal: bill.subtotal,
          discountTotal: bill.discountTotal,
          fineTotal: 0,
          total: bill.total,
          paidTotal: 0,
          balance: bill.total,
          status: bill.total === 0 ? "PAID" : "ISSUED",
          createdById: actorId,
        })),
      });
      await tx.feeInvoiceItem.createMany({
        data: rows.flatMap(({ id, bill }) =>
          bill.lines.map((line) => ({
            invoiceId: id,
            feeCategoryId: line.feeCategoryId,
            itemType: "FEE" as const,
            description: line.description,
            quantity: 1,
            unitAmount: line.amount,
            amount: line.amount,
            discountAmount: line.discountAmount,
            discountId: line.discountId,
          })),
        ),
      });
      return {
        created: rows.map(({ bill, invoiceNo }) => ({ studentId: bill.studentId, invoiceNo })),
        skipped,
      };
    }, transactionOptions);
  },
  async list(branchId, filter, today) {
    const unpaid = ["ISSUED", "PARTIALLY_PAID"] as const;
    const stateWhere: Prisma.FeeInvoiceWhereInput =
      filter.state === "OVERDUE"
        ? { status: { in: [...unpaid] }, dueDate: { lt: today } }
        : filter.state === "UNPAID"
          ? { status: "ISSUED", OR: [{ dueDate: null }, { dueDate: { gte: today } }] }
          : filter.state === "PARTIALLY_PAID"
            ? { status: "PARTIALLY_PAID", OR: [{ dueDate: null }, { dueDate: { gte: today } }] }
            : filter.state
              ? { status: filter.state }
              : {};
    const search = filter.search?.trim();
    const rows = await prisma.feeInvoice.findMany({
      where: {
        branchId,
        ...(filter.kind ? { kind: filter.kind } : {}),
        ...(filter.month ? { billingMonth: new Date(`${filter.month}-01T00:00:00.000Z`) } : {}),
        ...(filter.classId ? { classId: filter.classId } : {}),
        ...stateWhere,
        ...(search
          ? {
              AND: [
                {
                  OR: [
                    { invoiceNo: { contains: search, mode: "insensitive" } },
                    { student: { fullName: { contains: search, mode: "insensitive" } } },
                    { student: { studentNumber: { contains: search, mode: "insensitive" } } },
                  ],
                },
              ],
            }
          : {}),
      },
      select: summarySelect,
      orderBy: [{ createdAt: "desc" }, { invoiceNo: "asc" }],
      take: 1000,
    });
    return rows.map(toSummary);
  },
  async find(invoiceId) {
    const row = await prisma.feeInvoice.findUnique({
      where: { id: invoiceId },
      select: detailSelect,
    });
    if (!row) return null;
    const enrollment = row.academicYearId
      ? await prisma.enrollment.findFirst({
          where: { studentId: row.studentId, academicYearId: row.academicYearId },
          select: { rollNumber: true },
        })
      : null;
    return {
      ...toSummary(row),
      branchId: row.branchId,
      rollNumber: enrollment?.rollNumber ?? null,
      lines: [...row.items]
        .sort((left, right) => left.feeCategory.displayOrder - right.feeCategory.displayOrder)
        .map((item) => ({
          headName: item.feeCategory.name,
          itemType: item.itemType,
          description: item.description,
          amount: toNumber(item.amount),
          discountAmount: toNumber(item.discountAmount),
        })),
      createdByName: row.createdBy?.name ?? null,
      cancelledByName: row.cancelledBy?.name ?? null,
      cancelledAt: row.cancelledAt,
      cancelReason: row.cancelReason,
      fines: row.fines.map((fine) => ({
        id: fine.id,
        amount: toNumber(fine.amount),
        reason: fine.reason,
        addedByName: fine.addedBy?.name ?? null,
        addedAt: fine.addedAt,
        waivedByName: fine.waivedBy?.name ?? null,
        waivedAt: fine.waivedAt,
        waiveReason: fine.waiveReason,
      })),
      payments: row.allocations
        .map((entry) => ({
          paymentId: entry.payment.id,
          receiptNo: entry.payment.receiptNo,
          paidAt: entry.payment.paidAt,
          method: entry.payment.method,
          amount: toNumber(entry.amount),
          status: entry.payment.status,
        }))
        .sort((left, right) => left.paidAt.getTime() - right.paidAt.getTime()),
    };
  },
  async cancel(invoiceId, reason, actorId) {
    await prisma.feeInvoice.update({
      where: { id: invoiceId, paidTotal: 0, status: { not: "CANCELLED" } },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: actorId,
        cancelReason: reason,
      },
    });
  },
};

// ------------------------------------------------------------ pure helpers

const cents = (value: number): number => Math.round(value * 100);
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const monthStart = (month: string): Date => asDate(`${month}-01`);
const monthEnd = (start: Date): Date =>
  new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
const monthLabel = (start: Date): string =>
  start.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

const byHeadOrder = (left: FeeHead, right: FeeHead): number =>
  left.displayOrder - right.displayOrder || left.name.localeCompare(right.name);

// The lines of one student's bill: each head's rate for the class on the
// date, less the approved discount in effect on the date.
const billLines = (
  student: BillStudent,
  heads: readonly FeeHead[],
  rates: readonly FeeRateRow[],
  discounts: readonly ApprovedDiscount[],
  on: Date,
) => {
  const key = classKeyOf(student.className);
  const mine = discounts.filter((entry) => entry.studentId === student.studentId);
  return heads.flatMap((head) => {
    const rate = rateOn(rates, head.id, key, on);
    if (!rate) return [];
    const discount = discountFor(mine, head.id, on);
    const off = discount ? discountAmount(rate.amount, discount) : 0;
    return [
      {
        feeCategoryId: head.id,
        headName: head.name,
        amount: rate.amount,
        discountAmount: off,
        discountId: discount && off > 0 ? discount.id : null,
      },
    ];
  });
};

const planRow = (
  student: BillStudent,
  lines: ReturnType<typeof billLines>,
  existing: LiveBill | undefined,
): PlanRow => {
  const subtotal = lines.reduce((sum, line) => sum + cents(line.amount), 0);
  const discountTotal = lines.reduce((sum, line) => sum + cents(line.discountAmount), 0);
  return {
    student,
    status: existing ? "ALREADY_BILLED" : lines.length === 0 ? "NO_FEES" : "NEW",
    existingInvoiceNo: existing?.invoiceNo ?? null,
    lines: lines.map((line) => ({
      headName: line.headName,
      amount: line.amount,
      discountAmount: line.discountAmount,
      net: (cents(line.amount) - cents(line.discountAmount)) / 100,
    })),
    subtotal: subtotal / 100,
    discountTotal: discountTotal / 100,
    total: (subtotal - discountTotal) / 100,
  };
};

const byClassAndRoll = (left: PlanRow, right: PlanRow): number => {
  const roll = (value: string | null) =>
    value && /^\d+$/.test(value) ? Number(value) : Number.MAX_SAFE_INTEGER;
  return (
    left.student.className.localeCompare(right.student.className) ||
    (left.student.sectionName ?? "").localeCompare(right.student.sectionName ?? "") ||
    roll(left.student.rollNumber) - roll(right.student.rollNumber) ||
    left.student.name.localeCompare(right.student.name)
  );
};

const stateOf = (
  row: Pick<BillSummaryRow, "status" | "dueDate" | "balance">,
  today: Date,
): BillState => {
  if (row.status === "CANCELLED") return "CANCELLED";
  if (row.status === "PAID") return "PAID";
  if (row.dueDate && row.dueDate.getTime() < today.getTime() && row.balance > 0) return "OVERDUE";
  return row.status === "PARTIALLY_PAID" ? "PARTIALLY_PAID" : "UNPAID";
};

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

// ---------------------------------------------------------------- service

type InvoiceServiceOptions = Readonly<{
  repository?: InvoiceRepository;
  audit?: AuditServiceOptions;
  today?: () => Date;
}>;

const dhakaToday = (): Date =>
  asDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));

type MonthlyInput = Readonly<{ month: string; classId?: string | undefined }>;
type OneTimeInput = Readonly<{
  title: string;
  headIds: readonly string[];
  dueDate: string;
  classId?: string | undefined;
  studentIds?: readonly string[] | undefined;
}>;

const createFeeInvoiceService = (options: InvoiceServiceOptions = {}) => {
  const repository = options.repository ?? prismaInvoiceRepository;
  const today = options.today ?? dhakaToday;

  const context = async (branchId: string) => {
    const [branch, year] = await Promise.all([
      repository.findBranch(branchId),
      repository.findCurrentYear(branchId),
    ]);
    if (!branch) throw error(404, "FEE_BILL_BRANCH_NOT_FOUND", "The branch was not found");
    if (!year) {
      throw error(422, "FEE_BILL_NO_YEAR", "The branch has no current academic year");
    }
    return { branch, year };
  };

  const summaryOf = (rows: readonly PlanRow[]) => ({
    students: rows.length,
    toBill: rows.filter((row) => row.status === "NEW").length,
    alreadyBilled: rows.filter((row) => row.status === "ALREADY_BILLED").length,
    noFees: rows.filter((row) => row.status === "NO_FEES").length,
    total:
      rows.filter((row) => row.status === "NEW").reduce((sum, row) => sum + cents(row.total), 0) /
      100,
  });

  const checkMonth = (month: string, year: BillYear): Date => {
    const start = monthStart(month);
    if (
      monthEnd(start).getTime() < year.startDate.getTime() ||
      start.getTime() > year.endDate.getTime()
    ) {
      throw error(
        422,
        "FEE_BILL_INVALID",
        `${monthLabel(start)} is outside the academic year ${year.name} (${isoDate(year.startDate)} to ${isoDate(year.endDate)})`,
      );
    }
    return start;
  };

  const loadMonthly = async (branchId: string, input: MonthlyInput) => {
    const { branch, year } = await context(branchId);
    const start = checkMonth(input.month, year);
    const students = await repository.findStudents(year.id, input.classId ?? null, null);
    const ids = students.map((student) => student.studentId);
    const [heads, rates, discounts, live] = await Promise.all([
      repository.listHeads(),
      repository.listRates(),
      repository.findApprovedDiscounts(ids),
      repository.findLiveMonthly(ids, start),
    ]);
    const monthly = heads
      .filter((head) => head.frequency === "MONTHLY" && head.status === "ACTIVE")
      .sort(byHeadOrder);
    const existing = new Map(live.map((bill) => [bill.studentId, bill]));
    const dueDate = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), MONTHLY_DUE_DAY),
    );
    const title = `Monthly fee — ${monthLabel(start)}`;
    const linesOf = new Map(
      students.map((student) => [
        student.studentId,
        billLines(student, monthly, rates, discounts, start),
      ]),
    );
    const rows = students
      .map((student) =>
        planRow(student, linesOf.get(student.studentId) ?? [], existing.get(student.studentId)),
      )
      .sort(byClassAndRoll);
    const plan: BillPlan = {
      kind: "MONTHLY",
      title,
      month: input.month,
      dueDate: isoDate(dueDate),
      academicYear: { id: year.id, name: year.name },
      rows,
      summary: summaryOf(rows),
    };
    const bills: NewBill[] = rows
      .filter((row) => row.status === "NEW")
      .map((row) => {
        const lines = linesOf.get(row.student.studentId) ?? [];
        return {
          studentId: row.student.studentId,
          classId: row.student.classId,
          sectionId: row.student.sectionId,
          kind: "MONTHLY",
          billingMonth: start,
          title,
          dueDate,
          lines: lines.map((line) => ({
            feeCategoryId: line.feeCategoryId,
            description: `${line.headName} — ${monthLabel(start)}`,
            amount: line.amount,
            discountAmount: line.discountAmount,
            discountId: line.discountId,
          })),
          subtotal: row.subtotal,
          discountTotal: row.discountTotal,
          total: row.total,
        };
      });
    return { branch, year, plan, bills };
  };

  const loadOneTime = async (branchId: string, input: OneTimeInput) => {
    const { branch, year } = await context(branchId);
    if (!input.classId && (!input.studentIds || input.studentIds.length === 0)) {
      throw error(422, "FEE_BILL_INVALID", "Choose a class or the students");
    }
    const heads = await repository.listHeads();
    const chosen = input.headIds.map((id) => heads.find((head) => head.id === id));
    const problems = chosen.flatMap((head, index) => {
      if (!head) return [`Unknown fee head ${input.headIds[index]}.`];
      if (head.status !== "ACTIVE") return [`${head.name} is inactive.`];
      if (head.frequency !== "ONE_TIME")
        return [`${head.name} is billed every month, not one time.`];
      return [];
    });
    if (new Set(input.headIds).size !== input.headIds.length)
      problems.push("A fee head is chosen twice.");
    if (problems.length > 0) {
      throw error(422, "FEE_BILL_INVALID", "The one-time bill was not accepted", problems);
    }
    const on = today();
    const students = await repository.findStudents(
      year.id,
      input.classId ?? null,
      input.studentIds && input.studentIds.length > 0 ? input.studentIds : null,
    );
    const ids = students.map((student) => student.studentId);
    const [rates, discounts, live] = await Promise.all([
      repository.listRates(),
      repository.findApprovedDiscounts(ids),
      repository.findLiveOneTime(ids, input.title),
    ]);
    const heads1 = (chosen as FeeHead[]).sort(byHeadOrder);
    const existing = new Map(live.map((bill) => [bill.studentId, bill]));
    const linesOf = new Map(
      students.map((student) => [
        student.studentId,
        billLines(student, heads1, rates, discounts, on),
      ]),
    );
    const title = input.title.trim();
    const dueDate = asDate(input.dueDate);
    const rows = students
      .map((student) =>
        planRow(student, linesOf.get(student.studentId) ?? [], existing.get(student.studentId)),
      )
      .sort(byClassAndRoll);
    const plan: BillPlan = {
      kind: "ONE_TIME",
      title,
      month: null,
      dueDate: input.dueDate,
      academicYear: { id: year.id, name: year.name },
      rows,
      summary: summaryOf(rows),
    };
    const bills: NewBill[] = rows
      .filter((row) => row.status === "NEW")
      .map((row) => ({
        studentId: row.student.studentId,
        classId: row.student.classId,
        sectionId: row.student.sectionId,
        kind: "ONE_TIME",
        billingMonth: null,
        title,
        dueDate,
        lines: (linesOf.get(row.student.studentId) ?? []).map((line) => ({
          feeCategoryId: line.feeCategoryId,
          description: `${line.headName} — ${title}`,
          amount: line.amount,
          discountAmount: line.discountAmount,
          discountId: line.discountId,
        })),
        subtotal: row.subtotal,
        discountTotal: row.discountTotal,
        total: row.total,
      }));
    return { branch, year, plan, bills };
  };

  const audit = (
    action: string,
    branchId: string,
    entityType: string,
    entityId: string,
    context: AuditContext,
    after: Record<string, unknown>,
  ) =>
    recordAuditEvent(
      { ...context, action, module: "fees", branchId, entityType, entityId, afterData: after },
      options.audit,
    );

  const create = async (
    loaded: Awaited<ReturnType<typeof loadMonthly>>,
    action: string,
    context: AuditContext,
  ) => {
    const { branch, year, plan, bills } = loaded;
    if (bills.length === 0) {
      throw error(
        409,
        "FEE_BILL_NOTHING_TO_BILL",
        "There is no student left to bill",
        plan.summary,
      );
    }
    const result = await repository.createBills(branch, year.id, bills, context.actorId);
    const total =
      bills
        .filter((bill) => !result.skipped.includes(bill.studentId))
        .reduce((sum, bill) => sum + cents(bill.total), 0) / 100;
    await audit(action, branch.id, "FeeInvoice", plan.month ?? plan.title, context, {
      title: plan.title,
      academicYear: year.name,
      created: result.created.length,
      skipped: result.skipped.length,
      total,
      first: result.created[0]?.invoiceNo ?? null,
      last: result.created.at(-1)?.invoiceNo ?? null,
    });
    return {
      created: result.created.length,
      skipped: result.skipped.length,
      total,
      first: result.created[0]?.invoiceNo ?? null,
      last: result.created.at(-1)?.invoiceNo ?? null,
    };
  };

  const previewMonthly = async (branchId: string, input: MonthlyInput) =>
    (await loadMonthly(branchId, input)).plan;
  const createMonthly = async (branchId: string, input: MonthlyInput, context: AuditContext) =>
    create(await loadMonthly(branchId, input), "FEE_BILLS_CREATED", context);
  const previewOneTime = async (branchId: string, input: OneTimeInput) =>
    (await loadOneTime(branchId, input)).plan;
  const createOneTime = async (branchId: string, input: OneTimeInput, context: AuditContext) =>
    create(await loadOneTime(branchId, input), "FEE_ONE_TIME_BILLS_CREATED", context);

  const setup = async (branchId: string) => {
    const { year } = await context(branchId);
    const [classes, heads] = await Promise.all([
      repository.findClasses(branchId),
      repository.listHeads(),
    ]);
    return {
      academicYear: {
        id: year.id,
        name: year.name,
        startDate: isoDate(year.startDate),
        endDate: isoDate(year.endDate),
      },
      classes,
      oneTimeHeads: heads
        .filter((head) => head.frequency === "ONE_TIME" && head.status === "ACTIVE")
        .sort(byHeadOrder)
        .map((head) => ({ id: head.id, name: head.name })),
    };
  };

  const viewOf = (row: BillSummaryRow, now: Date): BillView => ({
    id: row.id,
    invoiceNo: row.invoiceNo,
    kind: row.kind,
    title: row.title,
    month: row.billingMonth ? isoDate(row.billingMonth).slice(0, 7) : null,
    student: row.student,
    className: row.className,
    sectionName: row.sectionName,
    issueDate: row.issueDate.toISOString(),
    dueDate: row.dueDate ? isoDate(row.dueDate) : null,
    subtotal: row.subtotal,
    discountTotal: row.discountTotal,
    fineTotal: row.fineTotal,
    total: row.total,
    paidTotal: row.paidTotal,
    balance: row.balance,
    status: row.status,
    state: stateOf(row, now),
  });

  const list = async (branchId: string, filter: BillFilter): Promise<readonly BillView[]> => {
    const now = today();
    return (await repository.list(branchId, filter, now)).map((row) => viewOf(row, now));
  };

  const findInBranch = async (branchId: string, invoiceId: string) => {
    const row = await repository.find(invoiceId);
    if (!row || row.branchId !== branchId) {
      throw error(404, "FEE_BILL_NOT_FOUND", "The bill was not found");
    }
    return row;
  };

  const detail = async (branchId: string, invoiceId: string): Promise<BillDetail> => {
    const [row, branch] = await Promise.all([
      findInBranch(branchId, invoiceId),
      repository.findBranch(branchId),
    ]);
    if (!branch) throw error(404, "FEE_BILL_BRANCH_NOT_FOUND", "The branch was not found");
    return {
      ...viewOf(row, today()),
      branch,
      rollNumber: row.rollNumber,
      lines: row.lines,
      createdByName: row.createdByName,
      cancelledByName: row.cancelledByName,
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
      cancelReason: row.cancelReason,
      fines: row.fines.map((fine) => ({
        ...fine,
        addedAt: fine.addedAt.toISOString(),
        waivedAt: fine.waivedAt?.toISOString() ?? null,
      })),
      payments: row.payments.map(({ paidAt, ...payment }) => ({
        ...payment,
        // The day in Dhaka (UTC+6) the money came in.
        paidOn: isoDate(new Date(paidAt.getTime() + 6 * 60 * 60 * 1000)),
      })),
    };
  };

  const cancel = async (
    branchId: string,
    invoiceId: string,
    reason: string,
    context: AuditContext,
  ): Promise<BillDetail> => {
    const row = await findInBranch(branchId, invoiceId);
    if (row.status === "CANCELLED") {
      throw error(409, "FEE_BILL_CANCELLED", "The bill is cancelled already");
    }
    if (row.paidTotal > 0) {
      throw error(
        409,
        "FEE_BILL_HAS_PAYMENTS",
        "Money was received against this bill. Reverse the payment first.",
      );
    }
    await repository.cancel(invoiceId, reason.trim(), context.actorId);
    await audit("FEE_BILL_CANCELLED", branchId, "FeeInvoice", invoiceId, context, {
      invoiceNo: row.invoiceNo,
      studentNumber: row.student.studentNumber,
      title: row.title,
      total: row.total,
      reason: reason.trim(),
    });
    return detail(branchId, invoiceId);
  };

  return {
    cancel,
    createMonthly,
    createOneTime,
    detail,
    list,
    previewMonthly,
    previewOneTime,
    setup,
  };
};

const feeInvoiceService = createFeeInvoiceService();

export type { InvoiceServiceOptions, MonthlyInput, OneTimeInput };
export { billLines, createFeeInvoiceService, feeInvoiceService, prismaInvoiceRepository, stateOf };
