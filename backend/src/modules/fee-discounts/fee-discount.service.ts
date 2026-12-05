import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { classKeyOf, prismaFeeRepository, rateOn } from "../fees/fee.service";
import type {
  AuditContext,
  DiscountFilter,
  DiscountInput,
  DiscountPreview,
  DiscountRepository,
  DiscountRow,
  DiscountStudent,
  DiscountView,
  PreviewLine,
} from "./fee-discount.interface";

// Student fee discounts and scholarships (Phase 8 step 2). Client decision
// (2026-11-25): a percentage or a fixed amount; the branch admin approves it
// with a reason that is kept on record. Rules (docs/FEES.md):
// - Someone with fees.create requests a discount (PENDING). Someone with
//   fees.approve approves or rejects it. The requester may not approve their
//   own request, unless they have access to all branches.
// - A percentage may cover one fee head or every head; a fixed amount (taka
//   off per month) covers one head. A full waiver is 100%.
// - One live (pending or approved) discount per student and head at a time; a
//   discount for every head overlaps any other. The database checks this too.
// - An approved discount is ended by giving it an end date, with a reason.
//   Nothing is deleted. Only approved discounts reduce bills (step 3).

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());

const userName = { select: { name: true } } as const;
const discountSelect = {
  id: true,
  branchId: true,
  feeCategoryId: true,
  kind: true,
  concessionType: true,
  concessionValue: true,
  validFrom: true,
  validTo: true,
  reason: true,
  status: true,
  requestedById: true,
  decidedAt: true,
  decisionNote: true,
  endedAt: true,
  endReason: true,
  createdAt: true,
  student: { select: { id: true, studentNumber: true, fullName: true } },
  requestedBy: userName,
  decidedBy: userName,
  endedBy: userName,
} as const;

type DiscountRecord = Prisma.StudentFeePolicyGetPayload<{ select: typeof discountSelect }>;

const toRow = (row: DiscountRecord): DiscountRow => ({
  id: row.id,
  branchId: row.branchId,
  student: {
    id: row.student.id,
    studentNumber: row.student.studentNumber,
    name: row.student.fullName,
  },
  feeCategoryId: row.feeCategoryId,
  kind: row.kind,
  type: row.concessionType === "FIXED_AMOUNT" ? "FIXED_AMOUNT" : "PERCENTAGE",
  value: toNumber(row.concessionValue),
  validFrom: row.validFrom,
  validTo: row.validTo,
  reason: row.reason,
  status: row.status,
  requestedById: row.requestedById,
  requestedByName: row.requestedBy?.name ?? null,
  decidedByName: row.decidedBy?.name ?? null,
  decidedAt: row.decidedAt,
  decisionNote: row.decisionNote,
  endedByName: row.endedBy?.name ?? null,
  endedAt: row.endedAt,
  endReason: row.endReason,
  createdAt: row.createdAt,
});

const studentSelect = {
  id: true,
  branchId: true,
  studentNumber: true,
  fullName: true,
  status: true,
  enrollments: {
    where: { status: "ACTIVE", academicYear: { isCurrent: true } },
    select: {
      branchId: true,
      rollNumber: true,
      class: { select: { name: true } },
      section: { select: { name: true } },
    },
  },
} as const;

type StudentRecord = Prisma.StudentGetPayload<{ select: typeof studentSelect }>;

const toStudent = (row: StudentRecord): DiscountStudent => {
  const enrollment = row.enrollments.find((entry) => entry.branchId === row.branchId) ?? null;
  return {
    id: row.id,
    branchId: row.branchId,
    studentNumber: row.studentNumber,
    name: row.fullName,
    status: row.status,
    className: enrollment?.class.name ?? null,
    sectionName: enrollment?.section?.name ?? null,
    rollNumber: enrollment?.rollNumber ?? null,
  };
};

const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

const prismaDiscountRepository: DiscountRepository = {
  async findStudent(studentId) {
    const row = await prisma.student.findUnique({
      where: { id: studentId },
      select: studentSelect,
    });
    return row ? toStudent(row) : null;
  },
  async searchStudents(branchId, search) {
    const term = search.trim();
    const rows = await prisma.student.findMany({
      where: {
        branchId,
        status: "ACTIVE",
        OR: [
          { fullName: { contains: term, mode: "insensitive" } },
          { studentNumber: { contains: term, mode: "insensitive" } },
          { admissionNo: { contains: term, mode: "insensitive" } },
        ],
      },
      select: studentSelect,
      orderBy: { fullName: "asc" },
      take: 20,
    });
    return rows.map(toStudent);
  },
  async list(branchId, filter) {
    const rows = await prisma.studentFeePolicy.findMany({
      where: {
        branchId,
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.studentId ? { studentId: filter.studentId } : {}),
      },
      select: discountSelect,
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    return rows.map(toRow);
  },
  async find(discountId) {
    const row = await prisma.studentFeePolicy.findUnique({
      where: { id: discountId },
      select: discountSelect,
    });
    return row ? toRow(row) : null;
  },
  async findLive(studentId) {
    const rows = await prisma.studentFeePolicy.findMany({
      where: { studentId, status: { in: ["PENDING", "APPROVED"] } },
      select: discountSelect,
    });
    return rows.map(toRow);
  },
  async create(branchId, input, requestedById) {
    const row = await prisma.studentFeePolicy.create({
      data: {
        branchId,
        studentId: input.studentId,
        feeCategoryId: input.feeCategoryId,
        kind: input.kind,
        concessionType: input.type,
        concessionValue: input.value,
        validFrom: asDate(input.validFrom),
        validTo: input.validTo ? asDate(input.validTo) : null,
        reason: input.reason,
        requestedById,
      },
      select: { id: true },
    });
    return row.id;
  },
  async decide(discountId, decision, actorId) {
    await prisma.studentFeePolicy.update({
      where: { id: discountId, status: "PENDING" },
      data: {
        status: decision.status,
        decidedById: actorId,
        decidedAt: new Date(),
        decisionNote: decision.note,
      },
    });
  },
  async end(discountId, endDate, reason, actorId) {
    await prisma.studentFeePolicy.update({
      where: { id: discountId, status: "APPROVED" },
      data: { validTo: endDate, endedById: actorId, endedAt: new Date(), endReason: reason },
    });
  },
  listHeads: () => prismaFeeRepository.listHeads(),
  listRates: (classKey) => prismaFeeRepository.listRates(classKey),
};

// ------------------------------------------------------------ pure helpers

const cents = (value: number): number => Math.round(value * 100);
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const endOf = (row: Pick<DiscountRow, "validTo">): number =>
  row.validTo ? row.validTo.getTime() : Number.POSITIVE_INFINITY;

// Whether two discounts would both apply to some fee of some day.
const overlaps = (
  left: Pick<DiscountRow, "feeCategoryId" | "validFrom" | "validTo">,
  right: Pick<DiscountRow, "feeCategoryId" | "validFrom" | "validTo">,
): boolean => {
  const sameHead =
    left.feeCategoryId === null ||
    right.feeCategoryId === null ||
    left.feeCategoryId === right.feeCategoryId;
  return (
    sameHead && left.validFrom.getTime() <= endOf(right) && right.validFrom.getTime() <= endOf(left)
  );
};

const inEffect = (row: Pick<DiscountRow, "validFrom" | "validTo">, date: Date): boolean =>
  row.validFrom.getTime() <= date.getTime() && date.getTime() <= endOf(row);

// The taka a discount takes off one fee amount. Step 3 (bills) uses this.
const discountAmount = (amount: number, discount: Pick<DiscountRow, "type" | "value">): number => {
  if (discount.type === "PERCENTAGE") {
    return Math.min(cents(amount), Math.round((cents(amount) * discount.value) / 100)) / 100;
  }
  return Math.min(cents(amount), cents(discount.value)) / 100;
};

// The approved discount for one fee head on a date: one for that head first,
// else one for every head.
type DiscountLike = Pick<
  DiscountRow,
  "id" | "status" | "feeCategoryId" | "validFrom" | "validTo" | "type" | "value"
>;

const discountFor = <T extends DiscountLike>(
  discounts: readonly T[],
  headId: string,
  date: Date,
): T | null => {
  const live = discounts.filter((row) => row.status === "APPROVED" && inEffect(row, date));
  return (
    live.find((row) => row.feeCategoryId === headId) ??
    live.find((row) => row.feeCategoryId === null) ??
    null
  );
};

const timingOf = (row: DiscountRow, today: Date): DiscountView["timing"] => {
  if (row.status !== "APPROVED") return null;
  if (row.validFrom.getTime() > today.getTime()) return "UPCOMING";
  if (endOf(row) < today.getTime()) return "OVER";
  return "CURRENT";
};

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const notFound = () => error(404, "FEE_DISCOUNT_NOT_FOUND", "The fee discount was not found");

const isOverlapError = (value: unknown): boolean =>
  value instanceof Prisma.PrismaClientKnownRequestError &&
  /overlaps another live discount/.test(value.message);

// ---------------------------------------------------------------- service

type DiscountServiceOptions = Readonly<{
  repository?: DiscountRepository;
  audit?: AuditServiceOptions;
  today?: () => Date;
}>;

const dhakaToday = (): Date =>
  asDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));

const createFeeDiscountService = (options: DiscountServiceOptions = {}) => {
  const repository = options.repository ?? prismaDiscountRepository;
  const today = options.today ?? dhakaToday;

  const viewsOf = async (rows: readonly DiscountRow[]): Promise<DiscountView[]> => {
    const heads = new Map((await repository.listHeads()).map((head) => [head.id, head]));
    const now = today();
    return rows.map((row) => {
      const head = row.feeCategoryId ? heads.get(row.feeCategoryId) : undefined;
      return {
        id: row.id,
        student: row.student,
        head: row.feeCategoryId ? { id: row.feeCategoryId, name: head?.name ?? "—" } : null,
        kind: row.kind,
        type: row.type,
        value: row.value,
        validFrom: isoDate(row.validFrom),
        validTo: row.validTo ? isoDate(row.validTo) : null,
        reason: row.reason,
        status: row.status,
        timing: timingOf(row, now),
        requestedByName: row.requestedByName,
        decidedByName: row.decidedByName,
        decidedAt: row.decidedAt?.toISOString() ?? null,
        decisionNote: row.decisionNote,
        endedByName: row.endedByName,
        endedAt: row.endedAt?.toISOString() ?? null,
        endReason: row.endReason,
        createdAt: row.createdAt.toISOString(),
      };
    });
  };

  const auditData = (row: Pick<DiscountRow, "type" | "value" | "validFrom" | "validTo">) => ({
    type: row.type,
    value: row.value,
    validFrom: isoDate(row.validFrom),
    validTo: row.validTo ? isoDate(row.validTo) : null,
  });

  const audit = (
    action: string,
    branchId: string,
    discountId: string,
    context: AuditContext,
    after: Record<string, unknown>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "fees",
        branchId,
        entityType: "StudentFeePolicy",
        entityId: discountId,
        afterData: after,
      },
      options.audit,
    );

  const findInBranch = async (branchId: string, discountId: string): Promise<DiscountRow> => {
    const row = await repository.find(discountId);
    if (!row || row.branchId !== branchId) throw notFound();
    return row;
  };

  const studentInBranch = async (branchId: string, studentId: string) => {
    const student = await repository.findStudent(studentId);
    if (!student || student.branchId !== branchId) {
      throw error(
        404,
        "FEE_DISCOUNT_STUDENT_NOT_FOUND",
        "The student was not found in this branch",
      );
    }
    return student;
  };

  const overlapError = (other: DiscountRow) =>
    error(
      409,
      "FEE_DISCOUNT_OVERLAP",
      `The student already has a ${other.status.toLowerCase()} discount for these dates (from ${isoDate(other.validFrom)}${other.validTo ? ` to ${isoDate(other.validTo)}` : ""}). End or cancel it first.`,
      { discountId: other.id },
    );

  const list = async (branchId: string, filter: DiscountFilter) =>
    viewsOf(await repository.list(branchId, filter));

  const searchStudents = (branchId: string, search: string) =>
    repository.searchStudents(branchId, search);

  const create = async (
    branchId: string,
    input: DiscountInput,
    context: AuditContext,
  ): Promise<DiscountView> => {
    const student = await studentInBranch(branchId, input.studentId);
    if (student.status !== "ACTIVE") {
      throw error(422, "FEE_DISCOUNT_INVALID", "Discounts are only for active students");
    }
    const problems: string[] = [];
    if (input.feeCategoryId) {
      const head = (await repository.listHeads()).find((entry) => entry.id === input.feeCategoryId);
      if (!head) problems.push("The fee head was not found.");
      else if (head.status !== "ACTIVE") problems.push(`${head.name} is inactive.`);
    }
    if (input.type === "FIXED_AMOUNT" && !input.feeCategoryId) {
      problems.push("A fixed amount needs one fee head.");
    }
    if (input.type === "PERCENTAGE" && input.value > 100) {
      problems.push("A percentage cannot be more than 100.");
    }
    if (input.validTo && input.validTo < input.validFrom) {
      problems.push("The end date is before the start date.");
    }
    if (problems.length > 0) {
      throw error(422, "FEE_DISCOUNT_INVALID", "The discount was not accepted", problems);
    }
    const candidate = {
      feeCategoryId: input.feeCategoryId,
      validFrom: asDate(input.validFrom),
      validTo: input.validTo ? asDate(input.validTo) : null,
    };
    const clash = (await repository.findLive(input.studentId)).find((row) =>
      overlaps(row, candidate),
    );
    if (clash) throw overlapError(clash);
    let id: string;
    try {
      id = await repository.create(
        branchId,
        { ...input, reason: input.reason.trim() },
        context.actorId,
      );
    } catch (caught) {
      if (isOverlapError(caught)) {
        throw error(
          409,
          "FEE_DISCOUNT_OVERLAP",
          "The student already has a discount for these dates",
        );
      }
      throw caught;
    }
    await audit("FEE_DISCOUNT_REQUESTED", branchId, id, context, {
      studentNumber: student.studentNumber,
      feeCategoryId: input.feeCategoryId,
      kind: input.kind,
      ...auditData({ ...candidate, type: input.type, value: input.value }),
      reason: input.reason.trim(),
    });
    const created = await repository.find(id);
    if (!created) throw notFound();
    return (await viewsOf([created]))[0] as DiscountView;
  };

  const pendingInBranch = async (branchId: string, discountId: string) => {
    const row = await findInBranch(branchId, discountId);
    if (row.status !== "PENDING") {
      throw error(409, "FEE_DISCOUNT_NOT_PENDING", "Only a pending discount can be decided");
    }
    return row;
  };

  const reload = async (discountId: string): Promise<DiscountView> => {
    const row = await repository.find(discountId);
    if (!row) throw notFound();
    return (await viewsOf([row]))[0] as DiscountView;
  };

  // canSelfApprove: the approver has access to all branches.
  const approve = async (
    branchId: string,
    discountId: string,
    note: string | null,
    canSelfApprove: boolean,
    context: AuditContext,
  ): Promise<DiscountView> => {
    const row = await pendingInBranch(branchId, discountId);
    if (row.requestedById && row.requestedById === context.actorId && !canSelfApprove) {
      throw error(
        403,
        "FEE_DISCOUNT_SELF_APPROVAL",
        "You requested this discount, so another approver must approve it",
      );
    }
    await repository.decide(discountId, { status: "APPROVED", note }, context.actorId);
    await audit("FEE_DISCOUNT_APPROVED", branchId, discountId, context, {
      studentNumber: row.student.studentNumber,
      ...auditData(row),
      note,
    });
    return reload(discountId);
  };

  const reject = async (
    branchId: string,
    discountId: string,
    note: string,
    context: AuditContext,
  ): Promise<DiscountView> => {
    const row = await pendingInBranch(branchId, discountId);
    await repository.decide(discountId, { status: "REJECTED", note }, context.actorId);
    await audit("FEE_DISCOUNT_REJECTED", branchId, discountId, context, {
      studentNumber: row.student.studentNumber,
      ...auditData(row),
      note,
    });
    return reload(discountId);
  };

  const cancel = async (
    branchId: string,
    discountId: string,
    note: string,
    context: AuditContext,
  ): Promise<DiscountView> => {
    const row = await pendingInBranch(branchId, discountId);
    await repository.decide(discountId, { status: "CANCELLED", note }, context.actorId);
    await audit("FEE_DISCOUNT_CANCELLED", branchId, discountId, context, {
      studentNumber: row.student.studentNumber,
      note,
    });
    return reload(discountId);
  };

  // Ends an approved discount on endDate (the last day it applies). It may be
  // moved earlier again later, never past its own end.
  const end = async (
    branchId: string,
    discountId: string,
    endDate: string,
    reason: string,
    context: AuditContext,
  ): Promise<DiscountView> => {
    const row = await findInBranch(branchId, discountId);
    if (row.status !== "APPROVED") {
      throw error(409, "FEE_DISCOUNT_NOT_APPROVED", "Only an approved discount can be ended");
    }
    const date = asDate(endDate);
    if (date.getTime() < row.validFrom.getTime() || date.getTime() > endOf(row)) {
      throw error(
        422,
        "FEE_DISCOUNT_INVALID",
        `The end date must be from ${isoDate(row.validFrom)}${row.validTo ? ` to ${isoDate(row.validTo)}` : ""}`,
      );
    }
    await repository.end(discountId, date, reason.trim(), context.actorId);
    await audit("FEE_DISCOUNT_ENDED", branchId, discountId, context, {
      studentNumber: row.student.studentNumber,
      before: row.validTo ? isoDate(row.validTo) : null,
      validTo: endDate,
      reason: reason.trim(),
    });
    return reload(discountId);
  };

  // What one month costs the student on a date: the monthly heads of their
  // class, less approved discounts.
  const preview = async (
    branchId: string,
    studentId: string,
    date: string | undefined,
  ): Promise<DiscountPreview> => {
    const student = await studentInBranch(branchId, studentId);
    const on = date ? asDate(date) : today();
    const [heads, rates, discounts] = await Promise.all([
      repository.listHeads(),
      student.className ? repository.listRates(classKeyOf(student.className)) : Promise.resolve([]),
      repository.findLive(studentId),
    ]);
    const lines: PreviewLine[] = [];
    for (const head of [...heads].sort(
      (left, right) =>
        left.displayOrder - right.displayOrder || left.name.localeCompare(right.name),
    )) {
      if (head.frequency !== "MONTHLY" || head.status !== "ACTIVE" || !student.className) continue;
      const rate = rateOn(rates, head.id, classKeyOf(student.className), on);
      if (!rate) continue;
      const discount = discountFor(discounts, head.id, on);
      const off = discount ? discountAmount(rate.amount, discount) : 0;
      lines.push({
        headId: head.id,
        headName: head.name,
        amount: rate.amount,
        discount: off,
        net: (cents(rate.amount) - cents(off)) / 100,
        discountId: discount?.id ?? null,
      });
    }
    const sum = (pick: (line: PreviewLine) => number) =>
      lines.reduce((total, line) => total + cents(pick(line)), 0) / 100;
    return {
      date: isoDate(on),
      student,
      lines,
      total: sum((line) => line.amount),
      discountTotal: sum((line) => line.discount),
      net: sum((line) => line.net),
      pending: await viewsOf(discounts.filter((row) => row.status === "PENDING")),
    };
  };

  return { approve, cancel, create, end, list, preview, reject, searchStudents };
};

const feeDiscountService = createFeeDiscountService();

export type { DiscountLike, DiscountServiceOptions };
export {
  createFeeDiscountService,
  discountAmount,
  discountFor,
  feeDiscountService,
  overlaps,
  prismaDiscountRepository,
};
