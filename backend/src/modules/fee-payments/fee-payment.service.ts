import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { nextSequenceValue } from "../../utility/numberSequence";
import type {
  Allocation,
  AuditContext,
  DueBill,
  DueBillView,
  PaymentFilter,
  PaymentMethod,
  PaymentRepository,
  PaymentRow,
  PaymentView,
  Receipt,
  ReversalInput,
  StudentDues,
} from "./fee-payment.interface";
import type { SmsHooks } from "../sms/sms.interface";
import { noSmsHooks, smsHooks } from "../sms/sms.notify";

// Payments, receipts and fines (Phase 8 step 4). Client decisions
// (2026-11-25): the office records cash and bank receipts (online payment
// comes later); receipt numbers look like MUGDA-26-000001; there is no
// automatic late fine, the admin adds one by hand. Rules (docs/FEES.md):
// - A payment is for one student and one or more of their bills. The money
//   goes to the chosen bills oldest due date first; it cannot be more than
//   what they owe (no advance payment yet).
// - A payment other than cash needs a reference (bank slip, cheque or
//   transaction number). The payment date may be today or up to 90 days back.
// - Each form carries an idempotency key, so pressing Save twice records the
//   payment once.
// - The bills are locked while the payment is saved, so two counters cannot
//   take the same balance twice.
// - A fine (fees.approve) is added to a bill that is not cancelled; it raises
//   the total and the balance. A waived fine stays on record. A fine that the
//   money already covers cannot be waived (reverse the payment first, step 5).
// - Step 5: a whole receipt is reversed (a wrong entry) or refunded (money
//   given back), with a reason, by fees.approve. Nothing is deleted: the
//   payment is marked and each bill gets the money back as balance. The person
//   who took the money cannot undo it unless they have all-branch access.

const MAX_DAYS_BACK = 90;
const DHAKA_OFFSET = 6 * 60 * 60 * 1000;
const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());
const cents = (value: number): number => Math.round(value * 100);
const fromCents = (value: number): number => value / 100;
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

const billSelect = {
  id: true,
  branchId: true,
  studentId: true,
  invoiceNo: true,
  title: true,
  billingMonth: true,
  dueDate: true,
  total: true,
  fineTotal: true,
  paidTotal: true,
  balance: true,
  status: true,
} as const;

type BillRecord = Prisma.FeeInvoiceGetPayload<{ select: typeof billSelect }>;

const toBill = (row: BillRecord): DueBill => ({
  id: row.id,
  branchId: row.branchId,
  studentId: row.studentId,
  invoiceNo: row.invoiceNo,
  title: row.title,
  billingMonth: row.billingMonth,
  dueDate: row.dueDate,
  total: toNumber(row.total),
  fineTotal: toNumber(row.fineTotal),
  paidTotal: toNumber(row.paidTotal),
  balance: toNumber(row.balance),
  status:
    row.status === "PARTIALLY_PAID" || row.status === "PAID" || row.status === "CANCELLED"
      ? row.status
      : "ISSUED",
});

// The status a bill has after its amounts change.
const statusFor = (paid: number, balance: number) =>
  cents(balance) === 0
    ? ("PAID" as const)
    : cents(paid) > 0
      ? ("PARTIALLY_PAID" as const)
      : ("ISSUED" as const);

const paymentSelect = {
  id: true,
  branchId: true,
  receiptNo: true,
  amount: true,
  method: true,
  reference: true,
  status: true,
  paidAt: true,
  createdAt: true,
  notes: true,
  student: { select: { id: true, fullName: true, studentNumber: true } },
  receivedById: true,
  receivedBy: { select: { name: true } },
  reversedAt: true,
  reversalReason: true,
  reversedBy: { select: { name: true } },
  refundMethod: true,
  refundReference: true,
  refundedAt: true,
  allocations: {
    select: {
      amount: true,
      invoice: { select: { id: true, invoiceNo: true, title: true, balance: true } },
    },
  },
} as const;

type PaymentRecord = Prisma.FeePaymentGetPayload<{ select: typeof paymentSelect }>;

const toPayment = (row: PaymentRecord): PaymentRow => ({
  id: row.id,
  branchId: row.branchId,
  receiptNo: row.receiptNo,
  student: {
    id: row.student.id,
    name: row.student.fullName,
    studentNumber: row.student.studentNumber,
  },
  amount: toNumber(row.amount),
  method: row.method,
  reference: row.reference,
  status: row.status,
  paidAt: row.paidAt,
  createdAt: row.createdAt,
  notes: row.notes,
  receivedById: row.receivedById,
  receivedByName: row.receivedBy?.name ?? null,
  reversal:
    (row.status === "REVERSED" || row.status === "REFUNDED") && row.reversedAt
      ? {
          kind: row.status,
          at: row.reversedAt,
          byName: row.reversedBy?.name ?? null,
          reason: row.reversalReason ?? "",
          refundMethod: row.refundMethod,
          refundReference: row.refundReference,
          refundedAt: row.refundedAt,
        }
      : null,
  allocations: row.allocations.map((entry) => ({
    invoiceId: entry.invoice.id,
    invoiceNo: entry.invoice.invoiceNo,
    title: entry.invoice.title,
    amount: toNumber(entry.amount),
    balanceNow: toNumber(entry.invoice.balance),
  })),
});

const prismaPaymentRepository: PaymentRepository = {
  async findStudent(studentId) {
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
  async findDueBills(studentId) {
    const rows = await prisma.feeInvoice.findMany({
      where: { studentId, status: { in: ["ISSUED", "PARTIALLY_PAID"] }, balance: { gt: 0 } },
      select: billSelect,
      orderBy: [{ dueDate: "asc" }, { invoiceNo: "asc" }],
    });
    return rows.map(toBill);
  },
  async findByKey(branchId, idempotencyKey) {
    const row = await prisma.feePayment.findUnique({
      where: { branchId_idempotencyKey: { branchId, idempotencyKey } },
      select: { id: true },
    });
    return row?.id ?? null;
  },
  async createPayment(branchId, receiptPrefix, payment, invoiceIds, plan, actorId) {
    return prisma.$transaction(async (tx) => {
      // Lock the bills so another counter waits until this payment is saved.
      // Always in id order, so two transactions never wait on each other.
      await tx.$queryRaw`SELECT "id" FROM "FeeInvoice" WHERE "id"::text = ANY(${[...invoiceIds]}) ORDER BY "id" FOR UPDATE`;
      const locked = (
        await tx.feeInvoice.findMany({ where: { id: { in: [...invoiceIds] } }, select: billSelect })
      ).map(toBill);
      const allocations = plan(locked);
      const year = payment.paidAt.getUTCFullYear();
      const serial = await nextSequenceValue(tx, "FEE_RECEIPT", branchId, String(year));
      const receiptNo = `${receiptPrefix}-${String(year % 100).padStart(2, "0")}-${String(serial).padStart(6, "0")}`;
      const created = await tx.feePayment.create({
        data: {
          branchId,
          studentId: payment.studentId,
          receiptNo,
          idempotencyKey: payment.idempotencyKey,
          amount: payment.amount,
          method: payment.method,
          reference: payment.reference,
          status: "COMPLETED",
          paidAt: payment.paidAt,
          receivedById: actorId,
          notes: payment.notes,
        },
        select: { id: true },
      });
      await tx.feePaymentAllocation.createMany({
        data: allocations.map((entry) => ({
          branchId,
          paymentId: created.id,
          invoiceId: entry.invoiceId,
          amount: entry.amount,
        })),
      });
      for (const entry of allocations) {
        const bill = locked.find((row) => row.id === entry.invoiceId) as DueBill;
        const paid = fromCents(cents(bill.paidTotal) + cents(entry.amount));
        const balance = fromCents(cents(bill.balance) - cents(entry.amount));
        await tx.feeInvoice.update({
          where: { id: bill.id },
          data: { paidTotal: paid, balance, status: statusFor(paid, balance) },
        });
      }
      return created.id;
    }, transactionOptions);
  },
  async findBranch(branchId) {
    const row = await prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        name: true,
        code: true,
        address: true,
        phone: true,
        organization: { select: { name: true } },
      },
    });
    return row
      ? {
          name: row.name,
          code: row.code,
          address: row.address,
          phone: row.phone,
          organizationName: row.organization.name,
        }
      : null;
  },
  async list(branchId, filter) {
    const search = filter.search?.trim();
    const rows = await prisma.feePayment.findMany({
      where: {
        branchId,
        ...(filter.from || filter.to
          ? {
              paidAt: {
                // Days in Dhaka (UTC+6): a day starts at 18:00 UTC the day before.
                ...(filter.from
                  ? { gte: new Date(asDate(filter.from).getTime() - DHAKA_OFFSET) }
                  : {}),
                ...(filter.to
                  ? {
                      lt: new Date(
                        asDate(filter.to).getTime() + 24 * 60 * 60 * 1000 - DHAKA_OFFSET,
                      ),
                    }
                  : {}),
              },
            }
          : {}),
        ...(filter.method ? { method: filter.method } : {}),
        ...(filter.studentId ? { studentId: filter.studentId } : {}),
        ...(search
          ? {
              OR: [
                { receiptNo: { contains: search, mode: "insensitive" } },
                { reference: { contains: search, mode: "insensitive" } },
                { student: { fullName: { contains: search, mode: "insensitive" } } },
                { student: { studentNumber: { contains: search, mode: "insensitive" } } },
              ],
            }
          : {}),
      },
      select: paymentSelect,
      orderBy: [{ paidAt: "desc" }, { receiptNo: "desc" }],
      take: 1000,
    });
    return rows.map(toPayment);
  },
  async find(paymentId) {
    const row = await prisma.feePayment.findUnique({
      where: { id: paymentId },
      select: paymentSelect,
    });
    return row ? toPayment(row) : null;
  },
  async findBill(invoiceId) {
    const row = await prisma.feeInvoice.findUnique({
      where: { id: invoiceId },
      select: billSelect,
    });
    return row ? toBill(row) : null;
  },
  async findFine(fineId) {
    const row = await prisma.feeFine.findUnique({
      where: { id: fineId },
      select: { id: true, invoiceId: true, amount: true, reason: true, waivedAt: true },
    });
    return row ? { ...row, amount: toNumber(row.amount) } : null;
  },
  async addFine(bill, amount, reason, actorId) {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "FeeInvoice" WHERE "id"::text = ${bill.id} FOR UPDATE`;
      const now = toBill(
        await tx.feeInvoice.findUniqueOrThrow({ where: { id: bill.id }, select: billSelect }),
      );
      await tx.feeFine.create({
        data: { branchId: now.branchId, invoiceId: now.id, amount, reason, addedById: actorId },
      });
      const fine = fromCents(cents(now.fineTotal) + cents(amount));
      const total = fromCents(cents(now.total) + cents(amount));
      const balance = fromCents(cents(now.balance) + cents(amount));
      await tx.feeInvoice.update({
        where: { id: now.id },
        data: { fineTotal: fine, total, balance, status: statusFor(now.paidTotal, balance) },
      });
    }, transactionOptions);
  },
  async waiveFine(fine, reason, actorId) {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "FeeInvoice" WHERE "id"::text = ${fine.invoiceId} FOR UPDATE`;
      const now = toBill(
        await tx.feeInvoice.findUniqueOrThrow({
          where: { id: fine.invoiceId },
          select: billSelect,
        }),
      );
      if (cents(now.balance) < cents(fine.amount)) {
        throw new AppError(
          409,
          "The money received already covers this fine. Reverse the payment first.",
          {
            code: "FEE_FINE_PAID",
          },
        );
      }
      await tx.feeFine.update({
        where: { id: fine.id, waivedAt: null },
        data: { waivedAt: new Date(), waivedById: actorId, waiveReason: reason },
      });
      const fineTotal = fromCents(cents(now.fineTotal) - cents(fine.amount));
      const total = fromCents(cents(now.total) - cents(fine.amount));
      const balance = fromCents(cents(now.balance) - cents(fine.amount));
      await tx.feeInvoice.update({
        where: { id: now.id },
        data: { fineTotal, total, balance, status: statusFor(now.paidTotal, balance) },
      });
    }, transactionOptions);
  },
  async reversePayment(paymentId, input, check, actorId) {
    await prisma.$transaction(async (tx) => {
      // The payment first, then its bills in id order (the same order a new
      // payment locks them), so a second reversal of the same receipt waits
      // and then finds it reversed already.
      await tx.$queryRaw`SELECT "id" FROM "FeePayment" WHERE "id"::text = ${paymentId} FOR UPDATE`;
      const payment = await tx.feePayment.findUniqueOrThrow({
        where: { id: paymentId },
        select: {
          status: true,
          paidAt: true,
          allocations: { select: { invoiceId: true, amount: true } },
        },
      });
      check(payment);
      const invoiceIds = [...new Set(payment.allocations.map((entry) => entry.invoiceId))];
      await tx.$queryRaw`SELECT "id" FROM "FeeInvoice" WHERE "id"::text = ANY(${invoiceIds}) ORDER BY "id" FOR UPDATE`;
      const bills = (
        await tx.feeInvoice.findMany({ where: { id: { in: invoiceIds } }, select: billSelect })
      ).map(toBill);
      await tx.feePayment.update({
        where: { id: paymentId, status: "COMPLETED" },
        data: {
          status: input.kind,
          reversedAt: new Date(),
          reversedById: actorId,
          reversalReason: input.reason,
          refundMethod: input.refundMethod,
          refundReference: input.refundReference,
          refundedAt: input.refundedAt,
        },
      });
      for (const bill of bills) {
        const back = payment.allocations
          .filter((entry) => entry.invoiceId === bill.id)
          .reduce((sum, entry) => sum + cents(toNumber(entry.amount)), 0);
        const paid = fromCents(cents(bill.paidTotal) - back);
        const balance = fromCents(cents(bill.balance) + back);
        await tx.feeInvoice.update({
          where: { id: bill.id },
          data: { paidTotal: paid, balance, status: statusFor(paid, balance) },
        });
      }
    }, transactionOptions);
  },
};

// ------------------------------------------------------------ pure helpers

const dueOrder = (left: DueBill, right: DueBill): number => {
  const leftDue = left.dueDate?.getTime() ?? Number.POSITIVE_INFINITY;
  const rightDue = right.dueDate?.getTime() ?? Number.POSITIVE_INFINITY;
  return leftDue - rightDue || left.invoiceNo.localeCompare(right.invoiceNo);
};

// Spreads the money over the bills, oldest due date first.
const allocateOldestFirst = (bills: readonly DueBill[], amount: number): Allocation[] => {
  let left = cents(amount);
  const allocations: Allocation[] = [];
  for (const bill of [...bills].sort(dueOrder)) {
    if (left <= 0) break;
    const take = Math.min(left, cents(bill.balance));
    if (take <= 0) continue;
    allocations.push({ invoiceId: bill.id, amount: fromCents(take) });
    left -= take;
  }
  return allocations;
};

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const isUniqueConflict = (value: unknown): boolean =>
  value instanceof Prisma.PrismaClientKnownRequestError && value.code === "P2002";

// ---------------------------------------------------------------- service

type PaymentServiceOptions = Readonly<{
  repository?: PaymentRepository;
  sms?: SmsHooks;
  audit?: AuditServiceOptions;
  today?: () => Date;
  now?: () => Date;
}>;

type CollectInput = Readonly<{
  studentId: string;
  invoiceIds: readonly string[];
  amount: number;
  method: PaymentMethod;
  reference?: string | null | undefined;
  paidOn?: string | undefined;
  notes?: string | null | undefined;
  idempotencyKey: string;
}>;

type RefundInput = Readonly<{
  reason: string;
  method: PaymentMethod;
  reference?: string | null | undefined;
  refundedOn?: string | undefined;
}>;

const dhakaFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" });
// The calendar day of a moment in Dhaka, as YYYY-MM-DD.
const dhakaDay = (value: Date): string => dhakaFormat.format(value);
const dhakaToday = (): Date => asDate(dhakaDay(new Date()));

const createFeePaymentService = (options: PaymentServiceOptions = {}) => {
  const repository = options.repository ?? prismaPaymentRepository;
  // Automatic SMS (docs/SMS.md); none when a test repository is injected.
  const sms = options.sms ?? (options.repository ? noSmsHooks : smsHooks);
  const today = options.today ?? dhakaToday;
  const now = options.now ?? (() => new Date());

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

  const studentInBranch = async (branchId: string, studentId: string) => {
    const student = await repository.findStudent(studentId);
    if (!student || student.branchId !== branchId) {
      throw error(404, "FEE_PAYMENT_STUDENT_NOT_FOUND", "The student was not found in this branch");
    }
    return student;
  };

  const dueView = (bill: DueBill, on: Date): DueBillView => ({
    id: bill.id,
    invoiceNo: bill.invoiceNo,
    title: bill.title,
    month: bill.billingMonth ? isoDate(bill.billingMonth).slice(0, 7) : null,
    dueDate: bill.dueDate ? isoDate(bill.dueDate) : null,
    overdue: bill.dueDate !== null && bill.dueDate.getTime() < on.getTime(),
    total: bill.total,
    fineTotal: bill.fineTotal,
    paidTotal: bill.paidTotal,
    balance: bill.balance,
  });

  const dues = async (branchId: string, studentId: string): Promise<StudentDues> => {
    const student = await studentInBranch(branchId, studentId);
    const bills = (await repository.findDueBills(studentId))
      .filter((bill) => bill.branchId === branchId)
      .sort(dueOrder);
    const on = today();
    return {
      student,
      bills: bills.map((bill) => dueView(bill, on)),
      totalDue: fromCents(bills.reduce((sum, bill) => sum + cents(bill.balance), 0)),
    };
  };

  const viewOf = (row: PaymentRow): PaymentView => ({
    id: row.id,
    receiptNo: row.receiptNo,
    student: row.student,
    amount: row.amount,
    method: row.method,
    reference: row.reference,
    status: row.status,
    paidOn: dhakaDay(row.paidAt),
    enteredAt: row.createdAt.toISOString(),
    notes: row.notes,
    receivedByName: row.receivedByName,
    reversal: row.reversal
      ? {
          kind: row.reversal.kind,
          at: row.reversal.at.toISOString(),
          byName: row.reversal.byName,
          reason: row.reversal.reason,
          refundMethod: row.reversal.refundMethod,
          refundReference: row.reversal.refundReference,
          refundedOn: row.reversal.refundedAt ? dhakaDay(row.reversal.refundedAt) : null,
        }
      : null,
    allocations: row.allocations,
  });

  const receipt = async (branchId: string, paymentId: string): Promise<Receipt> => {
    const row = await repository.find(paymentId);
    if (!row || row.branchId !== branchId) {
      throw error(404, "FEE_PAYMENT_NOT_FOUND", "The payment was not found");
    }
    const [branch, student] = await Promise.all([
      repository.findBranch(branchId),
      repository.findStudent(row.student.id),
    ]);
    if (!branch || !student) throw error(404, "FEE_PAYMENT_NOT_FOUND", "The payment was not found");
    return { ...viewOf(row), branch, studentInfo: student };
  };

  // The day money came in (or went back): today (stored with the time now) or
  // a day up to 90 days back (stored at noon in Dhaka).
  const dayTimeOf = (
    value: string | undefined,
    what: string,
    code = "FEE_PAYMENT_INVALID",
  ): Date => {
    const day = value ? asDate(value) : today();
    const todayTime = today().getTime();
    if (day.getTime() > todayTime) {
      throw error(422, code, `The ${what} cannot be in the future`);
    }
    if (day.getTime() < todayTime - MAX_DAYS_BACK * 24 * 60 * 60 * 1000) {
      throw error(422, code, `The ${what} can be at most ${MAX_DAYS_BACK} days back`);
    }
    return day.getTime() === todayTime ? now() : new Date(day.getTime() + 6 * 60 * 60 * 1000);
  };
  const paidAtOf = (paidOn: string | undefined): Date => dayTimeOf(paidOn, "payment date");

  const collect = async (
    branchId: string,
    input: CollectInput,
    context: AuditContext,
  ): Promise<Receipt & Readonly<{ duplicate: boolean }>> => {
    const earlier = await repository.findByKey(branchId, input.idempotencyKey);
    if (earlier) return { ...(await receipt(branchId, earlier)), duplicate: true };

    const student = await studentInBranch(branchId, input.studentId);
    const reference = input.reference?.trim() || null;
    if (input.method !== "CASH" && !reference) {
      throw error(422, "FEE_PAYMENT_INVALID", "Enter the bank slip, cheque or transaction number");
    }
    if (new Set(input.invoiceIds).size !== input.invoiceIds.length) {
      throw error(422, "FEE_PAYMENT_INVALID", "A bill is chosen twice");
    }
    const paidAt = paidAtOf(input.paidOn);
    const branch = await repository.findBranch(branchId);
    if (!branch) throw error(404, "FEE_PAYMENT_NOT_FOUND", "The branch was not found");

    const plan = (locked: readonly DueBill[]): Allocation[] => {
      const problems: string[] = [];
      for (const id of input.invoiceIds) {
        const bill = locked.find((row) => row.id === id);
        if (!bill || bill.branchId !== branchId || bill.studentId !== input.studentId) {
          problems.push(`Bill ${id} is not a bill of this student in this branch.`);
        } else if (bill.status === "CANCELLED") {
          problems.push(`${bill.invoiceNo} is cancelled.`);
        } else if (cents(bill.balance) <= 0) {
          problems.push(`${bill.invoiceNo} is paid already.`);
        }
      }
      if (problems.length > 0) {
        throw error(422, "FEE_PAYMENT_INVALID", "The payment was not accepted", problems);
      }
      const due = locked.reduce((sum, bill) => sum + cents(bill.balance), 0);
      if (cents(input.amount) > due) {
        throw error(
          422,
          "FEE_PAYMENT_TOO_MUCH",
          `The amount is more than the ${fromCents(due)} taka due on the chosen bills`,
        );
      }
      return allocateOldestFirst(locked, input.amount);
    };

    let paymentId: string;
    try {
      paymentId = await repository.createPayment(
        branchId,
        branch.code,
        {
          studentId: input.studentId,
          amount: fromCents(cents(input.amount)),
          method: input.method,
          reference,
          paidAt,
          notes: input.notes?.trim() || null,
          idempotencyKey: input.idempotencyKey,
        },
        input.invoiceIds,
        plan,
        context.actorId,
      );
    } catch (caught) {
      // The same form was saved at the same moment: give back that payment.
      if (isUniqueConflict(caught)) {
        const same = await repository.findByKey(branchId, input.idempotencyKey);
        if (same) return { ...(await receipt(branchId, same)), duplicate: true };
      }
      throw caught;
    }
    const saved = await receipt(branchId, paymentId);
    await audit("FEE_PAYMENT_RECEIVED", branchId, "FeePayment", paymentId, context, {
      receiptNo: saved.receiptNo,
      studentNumber: student.studentNumber,
      amount: saved.amount,
      method: saved.method,
      reference: saved.reference,
      paidOn: saved.paidOn,
      bills: saved.allocations.map((entry) => ({
        invoiceNo: entry.invoiceNo,
        amount: entry.amount,
      })),
    });
    sms.feeReceipt(paymentId, context.actorId);
    return { ...saved, duplicate: false };
  };

  const list = async (branchId: string, filter: PaymentFilter) =>
    (await repository.list(branchId, filter)).map(viewOf);

  const billInBranch = async (branchId: string, invoiceId: string) => {
    const bill = await repository.findBill(invoiceId);
    if (!bill || bill.branchId !== branchId) {
      throw error(404, "FEE_PAYMENT_BILL_NOT_FOUND", "The bill was not found");
    }
    return bill;
  };

  const addFine = async (
    branchId: string,
    invoiceId: string,
    amount: number,
    reason: string,
    context: AuditContext,
  ) => {
    const bill = await billInBranch(branchId, invoiceId);
    if (bill.status === "CANCELLED") {
      throw error(409, "FEE_FINE_INVALID", "A fine cannot be added to a cancelled bill");
    }
    await repository.addFine(bill, fromCents(cents(amount)), reason.trim(), context.actorId);
    await audit("FEE_FINE_ADDED", branchId, "FeeInvoice", invoiceId, context, {
      invoiceNo: bill.invoiceNo,
      amount,
      reason: reason.trim(),
    });
    return dueView((await repository.findBill(invoiceId)) as DueBill, today());
  };

  const waiveFine = async (
    branchId: string,
    fineId: string,
    reason: string,
    context: AuditContext,
  ) => {
    const fine = await repository.findFine(fineId);
    if (!fine) throw error(404, "FEE_FINE_NOT_FOUND", "The fine was not found");
    const bill = await billInBranch(branchId, fine.invoiceId);
    if (fine.waivedAt) throw error(409, "FEE_FINE_INVALID", "The fine is waived already");
    if (bill.status === "CANCELLED") throw error(409, "FEE_FINE_INVALID", "The bill is cancelled");
    if (cents(bill.balance) < cents(fine.amount)) {
      throw error(
        409,
        "FEE_FINE_PAID",
        "The money received already covers this fine. Reverse the payment first.",
      );
    }
    await repository.waiveFine(fine, reason.trim(), context.actorId);
    await audit("FEE_FINE_WAIVED", branchId, "FeeInvoice", bill.id, context, {
      invoiceNo: bill.invoiceNo,
      amount: fine.amount,
      fineReason: fine.reason,
      reason: reason.trim(),
    });
    return dueView((await repository.findBill(bill.id)) as DueBill, today());
  };

  // Reverses (a wrong entry) or refunds (money given back) a whole receipt.
  // The payment and its allocations stay on record; each bill gets its money
  // back as balance. The person who took the money cannot undo it themselves
  // unless they have access to all branches.
  const undo = async (
    branchId: string,
    paymentId: string,
    input: ReversalInput,
    canUndoOwn: boolean,
    context: AuditContext,
  ): Promise<Receipt> => {
    const row = await repository.find(paymentId);
    if (!row || row.branchId !== branchId) {
      throw error(404, "FEE_PAYMENT_NOT_FOUND", "The payment was not found");
    }
    if (row.receivedById && row.receivedById === context.actorId && !canUndoOwn) {
      throw error(
        403,
        "FEE_PAYMENT_SELF_REVERSAL",
        `You took this payment, so another approver must ${input.kind === "REFUNDED" ? "refund" : "reverse"} it`,
      );
    }
    const check = (now: Readonly<{ status: string; paidAt: Date }>) => {
      if (now.status !== "COMPLETED") {
        throw error(
          409,
          "FEE_PAYMENT_NOT_REVERSIBLE",
          `The payment is ${now.status.toLowerCase()} already`,
        );
      }
      if (input.refundedAt && dhakaDay(input.refundedAt) < dhakaDay(now.paidAt)) {
        throw error(
          422,
          "FEE_PAYMENT_REVERSAL_INVALID",
          "The money cannot go back before the day it was paid",
        );
      }
    };
    await repository.reversePayment(paymentId, input, check, context.actorId);
    const saved = await receipt(branchId, paymentId);
    await audit(
      input.kind === "REFUNDED" ? "FEE_PAYMENT_REFUNDED" : "FEE_PAYMENT_REVERSED",
      branchId,
      "FeePayment",
      paymentId,
      context,
      {
        receiptNo: saved.receiptNo,
        studentNumber: saved.student.studentNumber,
        amount: saved.amount,
        method: saved.method,
        paidOn: saved.paidOn,
        reason: input.reason,
        ...(input.kind === "REFUNDED"
          ? {
              refundMethod: input.refundMethod,
              refundReference: input.refundReference,
              refundedOn: saved.reversal?.refundedOn ?? null,
            }
          : {}),
        bills: saved.allocations.map((entry) => ({
          invoiceNo: entry.invoiceNo,
          amountBack: entry.amount,
          balanceNow: entry.balanceNow,
        })),
      },
    );
    return saved;
  };

  const reverse = (
    branchId: string,
    paymentId: string,
    reason: string,
    canUndoOwn: boolean,
    context: AuditContext,
  ) =>
    undo(
      branchId,
      paymentId,
      {
        kind: "REVERSED",
        reason: reason.trim(),
        refundMethod: null,
        refundReference: null,
        refundedAt: null,
      },
      canUndoOwn,
      context,
    );

  const refund = async (
    branchId: string,
    paymentId: string,
    input: RefundInput,
    canUndoOwn: boolean,
    context: AuditContext,
  ) => {
    const reference = input.reference?.trim() || null;
    if (input.method !== "CASH" && !reference) {
      throw error(
        422,
        "FEE_PAYMENT_REVERSAL_INVALID",
        "Enter the bank slip, cheque or transaction number of the refund",
      );
    }
    const refundedAt = dayTimeOf(input.refundedOn, "refund date", "FEE_PAYMENT_REVERSAL_INVALID");
    return undo(
      branchId,
      paymentId,
      {
        kind: "REFUNDED",
        reason: input.reason.trim(),
        refundMethod: input.method,
        refundReference: reference,
        refundedAt,
      },
      canUndoOwn,
      context,
    );
  };

  return { addFine, collect, dues, list, receipt, refund, reverse, waiveFine };
};

const feePaymentService = createFeePaymentService();

export type { CollectInput, PaymentServiceOptions, RefundInput };
export { allocateOldestFirst, createFeePaymentService, feePaymentService, prismaPaymentRepository };
