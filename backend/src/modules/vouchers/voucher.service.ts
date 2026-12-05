import type { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { nextSequenceValue } from "../../utility/numberSequence";
import type { Account, FiscalYear } from "../accounting/accounting.interface";
import { prismaAccountingRepository } from "../accounting/accounting.service";
import type {
  AuditContext,
  LineInput,
  NewVoucher,
  VoucherInput,
  VoucherListFilters,
  VoucherRecord,
  VoucherRepository,
  VoucherSummary,
  VoucherType,
} from "./voucher.interface";

// General accounting, step 9b: vouchers, per branch. See
// docs/ACCOUNTING.md#vouchers.
// - Draft → posted → reversed; a draft can also be cancelled. Numbers such as
//   PV-2026-0001 are given when the draft is made, per branch, type and
//   fiscal year, and a cancelled draft keeps its number.
// - Lines balance, use active ledgers of the branch, and follow the type:
//   payment credits cash or bank, receipt debits it, contra uses only cash and
//   bank, journal never touches them, and an expense voucher pays expense
//   ledgers from cash or bank.
// - The date is never in the future and falls in an open fiscal year.
// - A reversal mirrors the lines on a new posted voucher of the same type;
//   the database refuses any other change to a posted voucher.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const prefixes: Readonly<Record<VoucherType, string>> = {
  PAYMENT: "PV",
  RECEIVE: "RV",
  JOURNAL: "JV",
  CONTRA: "CV",
  EXPENSE: "EV",
};

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());
const cents = (value: number): number => Math.round(value * 100);
const isoDay = (value: Date): string => value.toISOString().slice(0, 10);

const dhakaToday = (): Date =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}T00:00:00.000Z`,
  );

const voucherNumber = (type: VoucherType, fiscalYearName: string, serial: number): string =>
  `${prefixes[type]}-${fiscalYearName}-${String(serial).padStart(4, "0")}`;

const fail = (status: number, code: string, message: string): AppError =>
  new AppError(status, message, { code });

// ------------------------------------------------------------------- rules

const isCashOrBank = (account: Account): boolean =>
  account.accountType === "CASH" || account.accountType === "BANK";

// Every problem with the lines of a voucher of this type, in plain words.
const lineProblems = (
  type: VoucherType,
  lines: readonly LineInput[],
  accounts: ReadonlyMap<string, Account>,
): string[] => {
  const problems: string[] = [];
  const found: { account: Account; line: LineInput }[] = [];
  for (const [index, line] of lines.entries()) {
    const account = accounts.get(line.accountId);
    const where = `Line ${index + 1}`;
    if (!account) {
      problems.push(`${where}: the account is not in this branch.`);
      continue;
    }
    if (account.isGroup)
      problems.push(`${where}: ${account.code} ${account.name} is a group; use a ledger.`);
    else if (!account.isActive)
      problems.push(`${where}: ${account.code} ${account.name} is inactive.`);
    if (line.debit > 0 === line.credit > 0)
      problems.push(`${where}: enter either a debit or a credit.`);
    found.push({ account, line });
  }
  const debit = lines.reduce((sum, line) => sum + cents(line.debit), 0);
  const credit = lines.reduce((sum, line) => sum + cents(line.credit), 0);
  if (debit !== credit) {
    problems.push(
      `The debit total ${(debit / 100).toFixed(2)} and credit total ${(credit / 100).toFixed(2)} differ.`,
    );
  }
  if (problems.length > 0) return problems;

  const debits = found.filter((entry) => entry.line.debit > 0).map((entry) => entry.account);
  const credits = found.filter((entry) => entry.line.credit > 0).map((entry) => entry.account);
  const named = (list: Account[]) =>
    list.map((account) => `${account.code} ${account.name}`).join(", ");
  switch (type) {
    case "PAYMENT":
      if (!credits.some(isCashOrBank))
        problems.push("A payment voucher pays from a cash or bank ledger (credit).");
      if (debits.some(isCashOrBank)) {
        problems.push(
          `Money moved into ${named(debits.filter(isCashOrBank))}; use a contra voucher for that.`,
        );
      }
      break;
    case "RECEIVE":
      if (!debits.some(isCashOrBank))
        problems.push("A receipt voucher brings money into a cash or bank ledger (debit).");
      if (credits.some(isCashOrBank)) {
        problems.push(
          `Money moved out of ${named(credits.filter(isCashOrBank))}; use a contra voucher for that.`,
        );
      }
      break;
    case "CONTRA": {
      const others = [...debits, ...credits].filter((account) => !isCashOrBank(account));
      if (others.length > 0)
        problems.push(`A contra voucher only moves money between cash and bank: ${named(others)}.`);
      break;
    }
    case "JOURNAL": {
      const cash = [...debits, ...credits].filter(isCashOrBank);
      if (cash.length > 0) {
        problems.push(
          `A journal voucher does not touch cash or bank (${named(cash)}); use a payment, receipt or contra voucher.`,
        );
      }
      break;
    }
    case "EXPENSE": {
      const notCash = credits.filter((account) => !isCashOrBank(account));
      const notExpense = debits.filter((account) => account.nature !== "EXPENSE");
      if (notCash.length > 0)
        problems.push(`An expense voucher pays from cash or bank only: ${named(notCash)}.`);
      if (notExpense.length > 0)
        problems.push(`An expense voucher debits expense ledgers only: ${named(notExpense)}.`);
      break;
    }
  }
  return problems;
};

const invalid = (problems: readonly string[]): AppError =>
  new AppError(422, "The voucher cannot be saved", { code: "VOUCHER_INVALID", details: problems });

// ------------------------------------------------------------- repository

const voucherSelect = {
  id: true,
  branchId: true,
  fiscalYearId: true,
  fiscalYear: { select: { name: true } },
  voucherNo: true,
  type: true,
  date: true,
  narration: true,
  partyName: true,
  reference: true,
  status: true,
  totalDebit: true,
  totalCredit: true,
  reason: true,
  createdAt: true,
  createdBy: { select: { name: true } },
  postedAt: true,
  postedBy: { select: { name: true } },
  cancelledAt: true,
  cancelledBy: { select: { name: true } },
  reversalOf: { select: { id: true, voucherNo: true } },
  reversals: { select: { id: true, voucherNo: true }, take: 1 },
  lines: {
    select: {
      id: true,
      accountId: true,
      account: { select: { code: true, name: true } },
      description: true,
      debit: true,
      credit: true,
    },
  },
} as const;

type VoucherRow = Prisma.VoucherGetPayload<{ select: typeof voucherSelect }>;

const toRecord = (row: VoucherRow): VoucherRecord => ({
  id: row.id,
  branchId: row.branchId,
  fiscalYearId: row.fiscalYearId,
  fiscalYearName: row.fiscalYear?.name ?? null,
  voucherNo: row.voucherNo,
  type: row.type,
  date: row.date,
  narration: row.narration,
  partyName: row.partyName,
  reference: row.reference,
  status: row.status,
  totalDebit: toNumber(row.totalDebit),
  totalCredit: toNumber(row.totalCredit),
  reason: row.reason,
  createdAt: row.createdAt,
  createdByName: row.createdBy?.name ?? null,
  postedAt: row.postedAt,
  postedByName: row.postedBy?.name ?? null,
  cancelledAt: row.cancelledAt,
  cancelledByName: row.cancelledBy?.name ?? null,
  reversalOf: row.reversalOf,
  reversedBy: row.reversals[0] ?? null,
  // Debits first, then credits, each by account code.
  lines: [...row.lines]
    .sort(
      (left, right) =>
        Number(toNumber(left.debit) === 0) - Number(toNumber(right.debit) === 0) ||
        left.account.code.localeCompare(right.account.code),
    )
    .map((line) => ({
      id: line.id,
      accountId: line.accountId,
      code: line.account.code,
      name: line.account.name,
      description: line.description,
      debit: toNumber(line.debit),
      credit: toNumber(line.credit),
    })),
});

const lineRows = (lines: readonly LineInput[]) =>
  lines.map((line) => ({
    accountId: line.accountId,
    description: line.description,
    debit: line.debit,
    credit: line.credit,
  }));

const createIn = async (
  tx: Prisma.TransactionClient,
  data: NewVoucher,
  reversalOfId: string | null = null,
) => {
  const serial = await nextSequenceValue(
    tx,
    `VOUCHER_${data.type}`,
    data.branchId,
    data.fiscalYear.id,
  );
  return tx.voucher.create({
    data: {
      branchId: data.branchId,
      fiscalYearId: data.fiscalYear.id,
      voucherNo: voucherNumber(data.type, data.fiscalYear.name, serial),
      type: data.type,
      date: data.date,
      narration: data.narration,
      partyName: data.partyName,
      reference: data.reference,
      totalDebit: data.total,
      totalCredit: data.total,
      createdById: data.createdById,
      reversalOfId,
      lines: { create: lineRows(data.lines) },
    },
    select: { id: true },
  });
};

const prismaVoucherRepository: VoucherRepository = {
  listAccounts: (branchId) => prismaAccountingRepository.listAccounts(branchId),
  listFiscalYears: (branchId) => prismaAccountingRepository.listFiscalYears(branchId),
  async list(branchId, filters) {
    const where: Prisma.VoucherWhereInput = {
      branchId,
      ...(filters.from || filters.to
        ? {
            date: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {}),
            },
          }
        : {}),
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.search
        ? {
            OR: [
              { voucherNo: { contains: filters.search, mode: "insensitive" } },
              { partyName: { contains: filters.search, mode: "insensitive" } },
              { narration: { contains: filters.search, mode: "insensitive" } },
              { reference: { contains: filters.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.voucher.findMany({
        where,
        select: {
          id: true,
          voucherNo: true,
          type: true,
          date: true,
          partyName: true,
          narration: true,
          status: true,
          totalDebit: true,
          createdBy: { select: { name: true } },
          reversalOf: { select: { id: true, voucherNo: true } },
        },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
      prisma.voucher.count({ where }),
    ]);
    const items: VoucherSummary[] = rows.map((row) => ({
      id: row.id,
      voucherNo: row.voucherNo,
      type: row.type,
      date: row.date,
      partyName: row.partyName,
      narration: row.narration,
      status: row.status,
      total: toNumber(row.totalDebit),
      createdByName: row.createdBy?.name ?? null,
      reversalOf: row.reversalOf,
    }));
    return { items, total };
  },
  async find(voucherId) {
    const row = await prisma.voucher.findUnique({
      where: { id: voucherId },
      select: voucherSelect,
    });
    return row ? toRecord(row) : null;
  },
  async createDraft(data) {
    const created = await prisma.$transaction((tx) => createIn(tx, data), transactionOptions);
    return created.id;
  },
  async updateDraft(voucherId, data) {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.voucher.updateMany({
        where: { id: voucherId, status: "DRAFT" },
        data: {
          date: data.date,
          narration: data.narration,
          partyName: data.partyName,
          reference: data.reference,
          totalDebit: data.total,
          totalCredit: data.total,
        },
      });
      if (updated.count === 0) return false;
      await tx.voucherLine.deleteMany({ where: { voucherId } });
      await tx.voucherLine.createMany({
        data: lineRows(data.lines).map((line) => ({ ...line, voucherId })),
      });
      return true;
    }, transactionOptions);
  },
  async cancelDraft(voucherId, actorId, reason) {
    const updated = await prisma.voucher.updateMany({
      where: { id: voucherId, status: "DRAFT" },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancelledById: actorId, reason },
    });
    return updated.count > 0;
  },
  async post(voucherId, actorId) {
    const updated = await prisma.voucher.updateMany({
      where: { id: voucherId, status: "DRAFT" },
      data: { status: "POSTED", postedAt: new Date(), postedById: actorId },
    });
    return updated.count > 0;
  },
  async reverse(originalId, reversal, reason) {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.voucher.updateMany({
        where: { id: originalId, status: "POSTED" },
        data: { status: "REVERSED", reason },
      });
      if (updated.count === 0) return null;
      const created = await createIn(tx, reversal, originalId);
      await tx.voucher.update({
        where: { id: created.id },
        data: { status: "POSTED", postedAt: new Date(), postedById: reversal.createdById },
      });
      return created.id;
    }, transactionOptions);
  },
};

// ---------------------------------------------------------------- service

const voucherView = (record: VoucherRecord) => ({
  ...record,
  date: isoDay(record.date),
  createdAt: record.createdAt.toISOString(),
  postedAt: record.postedAt?.toISOString() ?? null,
  cancelledAt: record.cancelledAt?.toISOString() ?? null,
});

const auditSnapshot = (record: VoucherRecord) => ({
  voucherNo: record.voucherNo,
  type: record.type,
  date: isoDay(record.date),
  status: record.status,
  total: record.totalDebit,
  partyName: record.partyName,
  reference: record.reference,
  narration: record.narration,
  lines: record.lines.map((line) => ({ code: line.code, debit: line.debit, credit: line.credit })),
});

type VoucherServiceOptions = Readonly<{
  repository?: VoucherRepository;
  audit?: AuditServiceOptions;
  today?: () => Date;
}>;

const createVoucherService = (options: VoucherServiceOptions = {}) => {
  const repository = options.repository ?? prismaVoucherRepository;
  const today = options.today ?? dhakaToday;

  const audit = (
    context: AuditContext,
    record: VoucherRecord,
    action: string,
    beforeData?: VoucherRecord,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "accounting",
        branchId: record.branchId,
        entityType: "Voucher",
        entityId: record.id,
        ...(beforeData ? { beforeData: auditSnapshot(beforeData) } : {}),
        afterData: auditSnapshot(record),
      },
      options.audit,
    );

  const voucherOf = async (branchId: string, voucherId: string): Promise<VoucherRecord> => {
    const record = await repository.find(voucherId);
    if (!record || record.branchId !== branchId)
      throw fail(404, "VOUCHER_NOT_FOUND", "The voucher was not found");
    return record;
  };

  const reload = async (voucherId: string): Promise<VoucherRecord> => {
    const record = await repository.find(voucherId);
    if (!record) throw fail(404, "VOUCHER_NOT_FOUND", "The voucher was not found");
    return record;
  };

  const notDraft = (record: VoucherRecord) =>
    fail(
      409,
      "VOUCHER_NOT_DRAFT",
      `Voucher ${record.voucherNo} is ${record.status.toLowerCase()}, not a draft`,
    );

  // The open fiscal year that holds the date.
  const fiscalYearFor = async (branchId: string, date: Date): Promise<FiscalYear> => {
    if (date > today())
      throw fail(400, "VOUCHER_FUTURE_DATE", "A voucher cannot be dated in the future");
    const year = (await repository.listFiscalYears(branchId)).find(
      (entry) => entry.startDate <= date && date <= entry.endDate,
    );
    if (!year) {
      throw fail(
        409,
        "VOUCHER_NO_FISCAL_YEAR",
        `No fiscal year of this branch covers ${isoDay(date)}; add it first`,
      );
    }
    if (year.isClosed) throw fail(409, "FISCAL_YEAR_CLOSED", `Fiscal year ${year.name} is closed`);
    return year;
  };

  const checkLines = async (
    branchId: string,
    type: VoucherType,
    lines: readonly LineInput[],
  ): Promise<number> => {
    const accounts = new Map(
      (await repository.listAccounts(branchId)).map((account) => [account.id, account]),
    );
    const problems = lineProblems(type, lines, accounts);
    if (problems.length > 0) throw invalid(problems);
    return lines.reduce((sum, line) => sum + cents(line.debit), 0) / 100;
  };

  const list = async (branchId: string, filters: VoucherListFilters) => {
    const result = await repository.list(branchId, filters);
    return {
      items: result.items.map((item) => ({ ...item, date: isoDay(item.date) })),
      total: result.total,
      page: filters.page,
      pageSize: filters.pageSize,
    };
  };

  const get = async (branchId: string, voucherId: string) =>
    voucherView(await voucherOf(branchId, voucherId));

  const create = async (branchId: string, input: VoucherInput, context: AuditContext) => {
    const year = await fiscalYearFor(branchId, input.date);
    const total = await checkLines(branchId, input.type, input.lines);
    const id = await repository.createDraft({
      branchId,
      fiscalYear: year,
      type: input.type,
      date: input.date,
      narration: input.narration,
      partyName: input.partyName,
      reference: input.reference,
      lines: input.lines,
      total,
      createdById: context.actorId,
    });
    const record = await reload(id);
    await audit(context, record, "VOUCHER_CREATED");
    return voucherView(record);
  };

  const update = async (
    branchId: string,
    voucherId: string,
    input: Omit<VoucherInput, "type">,
    context: AuditContext,
  ) => {
    const before = await voucherOf(branchId, voucherId);
    if (before.status !== "DRAFT") throw notDraft(before);
    const year = await fiscalYearFor(branchId, input.date);
    if (year.id !== before.fiscalYearId) {
      throw fail(
        409,
        "VOUCHER_FISCAL_YEAR_CHANGE",
        `The number ${before.voucherNo} belongs to fiscal year ${before.fiscalYearName ?? ""}; keep the date in that year or cancel this draft`,
      );
    }
    const total = await checkLines(branchId, before.type, input.lines);
    const saved = await repository.updateDraft(voucherId, { ...input, total });
    if (!saved) throw notDraft(await reload(voucherId));
    const record = await reload(voucherId);
    await audit(context, record, "VOUCHER_UPDATED", before);
    return voucherView(record);
  };

  const cancel = async (
    branchId: string,
    voucherId: string,
    reason: string,
    context: AuditContext,
  ) => {
    const before = await voucherOf(branchId, voucherId);
    if (before.status !== "DRAFT") throw notDraft(before);
    if (!(await repository.cancelDraft(voucherId, context.actorId, reason)))
      throw notDraft(await reload(voucherId));
    const record = await reload(voucherId);
    await audit(context, record, "VOUCHER_CANCELLED", before);
    return voucherView(record);
  };

  const post = async (branchId: string, voucherId: string, context: AuditContext) => {
    const before = await voucherOf(branchId, voucherId);
    if (before.status !== "DRAFT") throw notDraft(before);
    // Accounts or the year may have changed since the draft was saved.
    await fiscalYearFor(branchId, before.date);
    await checkLines(branchId, before.type, before.lines);
    if (!(await repository.post(voucherId, context.actorId)))
      throw notDraft(await reload(voucherId));
    const record = await reload(voucherId);
    await audit(context, record, "VOUCHER_POSTED", before);
    return voucherView(record);
  };

  const reverse = async (
    branchId: string,
    voucherId: string,
    reason: string,
    date: Date,
    context: AuditContext,
  ) => {
    const original = await voucherOf(branchId, voucherId);
    if (original.status !== "POSTED") {
      throw fail(
        409,
        "VOUCHER_NOT_POSTED",
        `Only a posted voucher can be reversed; ${original.voucherNo} is ${original.status.toLowerCase()}`,
      );
    }
    if (original.reversalOf) {
      throw fail(
        409,
        "VOUCHER_IS_REVERSAL",
        `${original.voucherNo} is itself a reversal; enter a new voucher instead`,
      );
    }
    if (date < original.date) {
      throw fail(
        400,
        "VOUCHER_REVERSAL_DATE",
        "The reversal cannot be dated before the voucher it reverses",
      );
    }
    const year = await fiscalYearFor(branchId, date);
    const reversalId = await repository.reverse(
      voucherId,
      {
        branchId,
        fiscalYear: year,
        type: original.type,
        date,
        narration: `Reversal of ${original.voucherNo}. Reason: ${reason}`,
        partyName: original.partyName,
        reference: original.reference,
        // The same accounts with debit and credit swapped.
        lines: original.lines.map((line) => ({
          accountId: line.accountId,
          description: line.description,
          debit: line.credit,
          credit: line.debit,
        })),
        total: original.totalDebit,
        createdById: context.actorId,
      },
      reason,
    );
    if (!reversalId) {
      throw fail(409, "VOUCHER_NOT_POSTED", `Voucher ${original.voucherNo} is no longer posted`);
    }
    const [after, reversal] = await Promise.all([reload(voucherId), reload(reversalId)]);
    await audit(context, after, "VOUCHER_REVERSED", original);
    await audit(context, reversal, "VOUCHER_REVERSAL_POSTED");
    return { voucher: voucherView(after), reversal: voucherView(reversal) };
  };

  return { cancel, create, get, list, post, reverse, update };
};

const voucherService = createVoucherService();

export {
  createVoucherService,
  lineProblems,
  prismaVoucherRepository,
  voucherNumber,
  voucherService,
};
export type { VoucherServiceOptions };
