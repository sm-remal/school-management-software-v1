import type { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditData, type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import {
  defaultType,
  depthOf,
  heightOf,
  isWithin,
  MAX_DEPTH,
  natureOf,
  STANDARD_CHART,
  takesOpeningBalance,
  treeOrder,
  typeFits,
} from "./accounting.chart";
import type {
  Account,
  AccountChanges,
  AccountData,
  AccountInput,
  AccountingRepository,
  AccountNature,
  AccountRow,
  AccountUpdate,
  AuditContext,
  CarryForwardPreview,
  FiscalYear,
  FiscalYearChanges,
  FiscalYearInput,
  OpeningBalances,
  OpeningEntry,
} from "./accounting.interface";

// General accounting, step 9a: chart of accounts, fiscal years and opening
// balances, per branch. See docs/ACCOUNTING.md.
// - The nature of an account follows the first digit of its code.
// - Groups hold accounts; only ledgers take entries and balances.
// - An account in use (voucher lines, opening balances, a bank account)
//   keeps its nature and type and cannot be deleted, only made inactive.
// - A fiscal year is at most twelve months and does not overlap another of
//   the same branch. A closed year cannot change.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());
const cents = (value: number): number => Math.round(value * 100);
const fromCents = (value: number): number => value / 100;
const isoDay = (value: Date): string => value.toISOString().slice(0, 10);

// ------------------------------------------------------------------ errors

const fail = (status: number, code: string, message: string): AppError =>
  new AppError(status, message, { code });

const accountNotFound = () => fail(404, "ACCOUNT_NOT_FOUND", "The account was not found");
const fiscalYearNotFound = () =>
  fail(404, "FISCAL_YEAR_NOT_FOUND", "The fiscal year was not found");

// ------------------------------------------------------------- repository

const accountSelect = {
  id: true,
  branchId: true,
  parentId: true,
  code: true,
  name: true,
  nature: true,
  accountType: true,
  isControlAccount: true,
  isActive: true,
  bankAccount: { select: { id: true } },
  _count: { select: { children: true, voucherLines: true, openingBalances: true } },
} as const;

type AccountRecord = Prisma.AccountGetPayload<{ select: typeof accountSelect }>;

const toAccount = (row: AccountRecord): Account => ({
  id: row.id,
  branchId: row.branchId,
  parentId: row.parentId,
  code: row.code,
  name: row.name,
  nature: row.nature,
  isGroup: row.isControlAccount,
  accountType: row.isControlAccount ? null : (row.accountType ?? defaultType(row.nature)),
  isActive: row.isActive,
  childCount: row._count.children,
  usageCount: row._count.voucherLines + row._count.openingBalances + (row.bankAccount ? 1 : 0),
});

const fiscalYearSelect = {
  id: true,
  branchId: true,
  name: true,
  startDate: true,
  endDate: true,
  isClosed: true,
  _count: { select: { vouchers: true, openingBalances: true } },
} as const;

type FiscalYearRecord = Prisma.FiscalYearGetPayload<{ select: typeof fiscalYearSelect }>;

const toFiscalYear = (row: FiscalYearRecord): FiscalYear => ({
  id: row.id,
  branchId: row.branchId,
  name: row.name,
  startDate: row.startDate,
  endDate: row.endDate,
  isClosed: row.isClosed,
  voucherCount: row._count.vouchers,
  openingCount: row._count.openingBalances,
});

const accountWrite = (data: AccountData) => ({
  code: data.code,
  name: data.name,
  parentId: data.parentId,
  nature: data.nature,
  isControlAccount: data.isGroup,
  accountType: data.accountType,
});

const prismaAccountingRepository: AccountingRepository = {
  async listAccounts(branchId) {
    const rows = await prisma.account.findMany({
      where: { branchId },
      select: accountSelect,
      orderBy: { code: "asc" },
    });
    return rows.map(toAccount);
  },
  async findAccount(accountId) {
    const row = await prisma.account.findUnique({
      where: { id: accountId },
      select: accountSelect,
    });
    return row ? toAccount(row) : null;
  },
  async findAccountByCode(branchId, code) {
    const row = await prisma.account.findUnique({
      where: { branchId_code: { branchId, code } },
      select: accountSelect,
    });
    return row ? toAccount(row) : null;
  },
  async createAccount(branchId, data) {
    const row = await prisma.account.create({
      data: { branchId, ...accountWrite(data) },
      select: accountSelect,
    });
    return toAccount(row);
  },
  async updateAccount(accountId, data) {
    const row = await prisma.account.update({
      where: { id: accountId },
      data: {
        ...(data.code === undefined ? {} : { code: data.code }),
        ...(data.name === undefined ? {} : { name: data.name }),
        ...(data.parentId === undefined ? {} : { parentId: data.parentId }),
        ...(data.nature === undefined ? {} : { nature: data.nature }),
        ...(data.accountType === undefined ? {} : { accountType: data.accountType }),
        ...(data.isActive === undefined ? {} : { isActive: data.isActive }),
      },
      select: accountSelect,
    });
    return toAccount(row);
  },
  async deleteAccount(accountId) {
    await prisma.account.delete({ where: { id: accountId } });
  },
  async createAccounts(branchId, accounts, parentCodes) {
    return prisma.$transaction(async (transaction) => {
      const ids = new Map<string, string>();
      for (const [index, data] of accounts.entries()) {
        const parentCode = parentCodes[index] ?? null;
        const parentId = parentCode === null ? null : (ids.get(parentCode) ?? null);
        const row = await transaction.account.create({
          data: { branchId, ...accountWrite({ ...data, parentId }) },
          select: { id: true },
        });
        ids.set(data.code, row.id);
      }
      return ids.size;
    }, transactionOptions);
  },
  async listFiscalYears(branchId) {
    const rows = await prisma.fiscalYear.findMany({
      where: { branchId },
      select: fiscalYearSelect,
      orderBy: { startDate: "desc" },
    });
    return rows.map(toFiscalYear);
  },
  async findFiscalYear(fiscalYearId) {
    const row = await prisma.fiscalYear.findUnique({
      where: { id: fiscalYearId },
      select: fiscalYearSelect,
    });
    return row ? toFiscalYear(row) : null;
  },
  async createFiscalYear(branchId, data) {
    const row = await prisma.fiscalYear.create({
      data: { branchId, ...data },
      select: fiscalYearSelect,
    });
    return toFiscalYear(row);
  },
  async updateFiscalYear(fiscalYearId, data) {
    const row = await prisma.fiscalYear.update({
      where: { id: fiscalYearId },
      data: {
        ...(data.name === undefined ? {} : { name: data.name }),
        ...(data.startDate === undefined ? {} : { startDate: data.startDate }),
        ...(data.endDate === undefined ? {} : { endDate: data.endDate }),
        ...(data.isClosed === undefined ? {} : { isClosed: data.isClosed }),
      },
      select: fiscalYearSelect,
    });
    return toFiscalYear(row);
  },
  async deleteFiscalYear(fiscalYearId) {
    await prisma.fiscalYear.delete({ where: { id: fiscalYearId } });
  },
  async countVouchersOutside(fiscalYearId, startDate, endDate) {
    return prisma.voucher.count({
      where: { fiscalYearId, OR: [{ date: { lt: startDate } }, { date: { gt: endDate } }] },
    });
  },
  async listOpenings(fiscalYearId) {
    const rows = await prisma.openingBalance.findMany({
      where: { fiscalYearId },
      select: { accountId: true, debit: true, credit: true },
    });
    return rows.map((row) => ({
      accountId: row.accountId,
      debit: toNumber(row.debit),
      credit: toNumber(row.credit),
    }));
  },
  async saveOpenings(branchId, fiscalYearId, entries) {
    await prisma.$transaction(async (transaction) => {
      for (const entry of entries) {
        if (entry.debit === 0 && entry.credit === 0) {
          await transaction.openingBalance.deleteMany({
            where: { fiscalYearId, accountId: entry.accountId },
          });
          continue;
        }
        await transaction.openingBalance.upsert({
          where: { fiscalYearId_accountId: { fiscalYearId, accountId: entry.accountId } },
          create: {
            branchId,
            fiscalYearId,
            accountId: entry.accountId,
            debit: entry.debit,
            credit: entry.credit,
          },
          update: { debit: entry.debit, credit: entry.credit },
        });
      }
    }, transactionOptions);
  },
  async replaceOpenings(branchId, fiscalYearId, entries) {
    await prisma.$transaction(async (transaction) => {
      await transaction.openingBalance.deleteMany({ where: { fiscalYearId } });
      await transaction.openingBalance.createMany({
        data: entries.map((entry) => ({ branchId, fiscalYearId, ...entry })),
      });
    }, transactionOptions);
  },
  async movements(branchId, from, to) {
    const rows = await prisma.voucherLine.groupBy({
      by: ["accountId"],
      where: {
        voucher: { branchId, status: { in: ["POSTED", "REVERSED"] }, date: { gte: from, lte: to } },
      },
      _sum: { debit: true, credit: true },
    });
    return rows.map((row) => ({
      accountId: row.accountId,
      debit: row._sum.debit ? toNumber(row._sum.debit) : 0,
      credit: row._sum.credit ? toNumber(row._sum.credit) : 0,
    }));
  },
  async countDraftVouchers(fiscalYearId) {
    return prisma.voucher.count({ where: { fiscalYearId, status: "DRAFT" } });
  },
};

// ---------------------------------------------------------------- service

const accountSnapshot = (account: Account) => ({
  code: account.code,
  name: account.name,
  nature: account.nature,
  isGroup: account.isGroup,
  accountType: account.accountType,
  parentId: account.parentId,
  isActive: account.isActive,
});

const fiscalYearSnapshot = (year: FiscalYear) => ({
  name: year.name,
  startDate: isoDay(year.startDate),
  endDate: isoDay(year.endDate),
  isClosed: year.isClosed,
});

const fiscalYearView = (year: FiscalYear) => ({
  ...year,
  startDate: isoDay(year.startDate),
  endDate: isoDay(year.endDate),
});

// The day before the same date a year later: the last day a fiscal year
// starting on startDate may end.
const lastAllowedEnd = (startDate: Date): Date => {
  const next = new Date(startDate);
  next.setUTCFullYear(next.getUTCFullYear() + 1);
  next.setUTCDate(next.getUTCDate() - 1);
  return next;
};

type AccountingServiceOptions = Readonly<{
  repository?: AccountingRepository;
  audit?: AuditServiceOptions;
}>;

const createAccountingService = (options: AccountingServiceOptions = {}) => {
  const repository = options.repository ?? prismaAccountingRepository;

  const audit = (
    context: AuditContext,
    branchId: string,
    action: string,
    entityType: string,
    entityId: string,
    data: Readonly<{ beforeData?: AuditData; afterData?: AuditData }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "accounting",
        branchId,
        entityType,
        entityId,
        ...(data.beforeData === undefined ? {} : { beforeData: data.beforeData }),
        ...(data.afterData === undefined ? {} : { afterData: data.afterData }),
      },
      options.audit,
    );

  // --------------------------------------------------------------- accounts

  const accountOf = async (branchId: string, accountId: string): Promise<Account> => {
    const account = await repository.findAccount(accountId);
    if (!account || account.branchId !== branchId) throw accountNotFound();
    return account;
  };

  const listAccounts = async (branchId: string): Promise<readonly AccountRow[]> =>
    treeOrder(await repository.listAccounts(branchId));

  const natureFor = (code: string): AccountNature => {
    const nature = natureOf(code);
    if (!nature) throw fail(400, "ACCOUNT_CODE_INVALID", "The code must start with 1 to 5");
    return nature;
  };

  // Checks a parent for an account of the given nature that takes `height`
  // levels itself.
  const checkParent = (
    parentId: string | null,
    nature: AccountNature,
    height: number,
    all: ReadonlyMap<string, Account>,
  ): void => {
    if (parentId === null) return;
    const parent = all.get(parentId);
    if (!parent)
      throw fail(
        404,
        "ACCOUNT_PARENT_NOT_FOUND",
        "The parent account was not found in this branch",
      );
    if (!parent.isGroup)
      throw fail(409, "ACCOUNT_PARENT_NOT_GROUP", "Accounts can only be placed under a group");
    if (!parent.isActive)
      throw fail(409, "ACCOUNT_PARENT_INACTIVE", "The parent group is inactive");
    if (parent.nature !== nature) {
      throw fail(
        409,
        "ACCOUNT_NATURE_MISMATCH",
        "An account must have the same nature as its group (the code's first digit)",
      );
    }
    if (depthOf(parentId, all) + height > MAX_DEPTH) {
      throw fail(
        409,
        "ACCOUNT_TOO_DEEP",
        `The chart of accounts is at most ${MAX_DEPTH} levels deep`,
      );
    }
  };

  const checkCodeFree = async (
    branchId: string,
    code: string,
    ownId: string | null,
  ): Promise<void> => {
    const existing = await repository.findAccountByCode(branchId, code);
    if (existing && existing.id !== ownId) {
      throw fail(409, "ACCOUNT_CODE_EXISTS", `Code ${code} is already used by ${existing.name}`);
    }
  };

  const createAccount = async (
    branchId: string,
    input: AccountInput,
    context: AuditContext,
  ): Promise<Account> => {
    const nature = natureFor(input.code);
    const accountType = input.isGroup ? null : (input.accountType ?? defaultType(nature));
    if (accountType !== null && !typeFits(nature, accountType)) {
      throw fail(
        409,
        "ACCOUNT_TYPE_MISMATCH",
        `A ${nature.toLowerCase()} ledger cannot be of type ${accountType}`,
      );
    }
    const all = new Map(
      (await repository.listAccounts(branchId)).map((account) => [account.id, account]),
    );
    checkParent(input.parentId, nature, 1, all);
    await checkCodeFree(branchId, input.code, null);

    const account = await repository.createAccount(branchId, {
      code: input.code,
      name: input.name,
      parentId: input.parentId,
      nature,
      isGroup: input.isGroup,
      accountType,
    });
    await audit(context, branchId, "ACCOUNT_CREATED", "Account", account.id, {
      afterData: accountSnapshot(account),
    });
    return account;
  };

  const updateAccount = async (
    branchId: string,
    accountId: string,
    changes: AccountChanges,
    context: AuditContext,
  ): Promise<Account> => {
    const before = await accountOf(branchId, accountId);
    const accounts = await repository.listAccounts(branchId);
    const all = new Map(accounts.map((account) => [account.id, account]));
    const update: { -readonly [K in keyof AccountUpdate]: AccountUpdate[K] } = {};

    const code = changes.code ?? before.code;
    const nature = natureFor(code);
    if (nature !== before.nature) {
      if (before.usageCount > 0 || before.childCount > 0) {
        throw fail(
          409,
          "ACCOUNT_IN_USE",
          "The account is in use or has accounts under it, so its code must keep the same first digit",
        );
      }
      update.nature = nature;
    }
    if (changes.code !== undefined && changes.code !== before.code) {
      await checkCodeFree(branchId, changes.code, accountId);
      update.code = changes.code;
    }
    if (changes.name !== undefined) update.name = changes.name;

    const parentId = changes.parentId === undefined ? before.parentId : changes.parentId;
    if (parentId !== before.parentId || nature !== before.nature) {
      if (parentId !== null && isWithin(parentId, accountId, all)) {
        throw fail(
          409,
          "ACCOUNT_PARENT_LOOP",
          "An account cannot be placed under itself or its own accounts",
        );
      }
      checkParent(parentId, nature, heightOf(accountId, accounts), all);
      if (parentId !== before.parentId) update.parentId = parentId;
    }

    // The type stays as it was unless asked; a changed nature needs a type
    // that fits it.
    if (!before.isGroup) {
      let type = changes.accountType ?? before.accountType ?? defaultType(nature);
      // A new nature without a new type takes that nature's default type.
      if (changes.accountType === undefined && !typeFits(nature, type)) type = defaultType(nature);
      if (!typeFits(nature, type)) {
        throw fail(
          409,
          "ACCOUNT_TYPE_MISMATCH",
          `A ${nature.toLowerCase()} ledger cannot be of type ${type}`,
        );
      }
      if (type !== before.accountType) {
        if (before.usageCount > 0) {
          throw fail(
            409,
            "ACCOUNT_IN_USE",
            "The ledger is already used, so its type cannot change",
          );
        }
        update.accountType = type;
      }
    } else if (changes.accountType !== undefined) {
      throw fail(409, "ACCOUNT_TYPE_MISMATCH", "A group has no ledger type");
    }

    if (changes.isActive !== undefined && changes.isActive !== before.isActive) {
      if (
        !changes.isActive &&
        accounts.some((account) => account.parentId === accountId && account.isActive)
      ) {
        throw fail(
          409,
          "ACCOUNT_HAS_ACTIVE_CHILDREN",
          "Make the accounts under this group inactive first",
        );
      }
      const parent = parentId === null ? undefined : all.get(parentId);
      if (changes.isActive && parent && !parent.isActive) {
        throw fail(409, "ACCOUNT_PARENT_INACTIVE", "The parent group is inactive");
      }
      update.isActive = changes.isActive;
    }

    if (Object.keys(update).length === 0) return before;
    const account = await repository.updateAccount(accountId, update);
    await audit(context, branchId, "ACCOUNT_UPDATED", "Account", accountId, {
      beforeData: accountSnapshot(before),
      afterData: accountSnapshot(account),
    });
    return account;
  };

  const deleteAccount = async (
    branchId: string,
    accountId: string,
    context: AuditContext,
  ): Promise<void> => {
    const account = await accountOf(branchId, accountId);
    if (account.childCount > 0) {
      throw fail(409, "ACCOUNT_HAS_CHILDREN", "Delete or move the accounts under this group first");
    }
    if (account.usageCount > 0) {
      throw fail(409, "ACCOUNT_IN_USE", "The account is in use; make it inactive instead");
    }
    await repository.deleteAccount(accountId);
    await audit(context, branchId, "ACCOUNT_DELETED", "Account", accountId, {
      beforeData: accountSnapshot(account),
    });
  };

  const loadStandardChart = async (
    branchId: string,
    context: AuditContext,
  ): Promise<Readonly<{ created: number; accounts: readonly AccountRow[] }>> => {
    if ((await repository.listAccounts(branchId)).length > 0) {
      throw fail(
        409,
        "ACCOUNTS_EXIST",
        "This branch already has accounts; the standard chart is only for an empty chart",
      );
    }
    const data = STANDARD_CHART.map((entry) => ({
      code: entry.code,
      name: entry.name,
      parentId: null,
      nature: natureFor(entry.code),
      isGroup: entry.isGroup,
      accountType: entry.accountType,
    }));
    const created = await repository.createAccounts(
      branchId,
      data,
      STANDARD_CHART.map((entry) => entry.parentCode),
    );
    await audit(context, branchId, "STANDARD_CHART_LOADED", "Branch", branchId, {
      afterData: { accounts: created, codes: STANDARD_CHART.map((entry) => entry.code) },
    });
    return { created, accounts: await listAccounts(branchId) };
  };

  // ----------------------------------------------------------- fiscal years

  const fiscalYearOf = async (branchId: string, fiscalYearId: string): Promise<FiscalYear> => {
    const year = await repository.findFiscalYear(fiscalYearId);
    if (!year || year.branchId !== branchId) throw fiscalYearNotFound();
    return year;
  };

  const checkFiscalYear = async (
    branchId: string,
    ownId: string | null,
    name: string,
    startDate: Date,
    endDate: Date,
  ): Promise<void> => {
    if (startDate > endDate) {
      throw fail(
        400,
        "FISCAL_YEAR_DATE_RANGE_INVALID",
        "The start date must be on or before the end date",
      );
    }
    if (endDate > lastAllowedEnd(startDate)) {
      throw fail(400, "FISCAL_YEAR_TOO_LONG", "A fiscal year is at most twelve months");
    }
    const others = (await repository.listFiscalYears(branchId)).filter((year) => year.id !== ownId);
    if (others.some((year) => year.name.toLowerCase() === name.toLowerCase())) {
      throw fail(
        409,
        "FISCAL_YEAR_NAME_EXISTS",
        `This branch already has a fiscal year named ${name}`,
      );
    }
    const overlap = others.find((year) => year.startDate <= endDate && startDate <= year.endDate);
    if (overlap) {
      throw fail(409, "FISCAL_YEAR_OVERLAP", `The dates overlap fiscal year ${overlap.name}`);
    }
  };

  const listFiscalYears = async (branchId: string) =>
    (await repository.listFiscalYears(branchId)).map(fiscalYearView);

  const createFiscalYear = async (
    branchId: string,
    input: FiscalYearInput,
    context: AuditContext,
  ) => {
    await checkFiscalYear(branchId, null, input.name, input.startDate, input.endDate);
    const year = await repository.createFiscalYear(branchId, input);
    await audit(context, branchId, "FISCAL_YEAR_CREATED", "FiscalYear", year.id, {
      afterData: fiscalYearSnapshot(year),
    });
    return fiscalYearView(year);
  };

  const updateFiscalYear = async (
    branchId: string,
    fiscalYearId: string,
    changes: FiscalYearChanges,
    context: AuditContext,
  ) => {
    const before = await fiscalYearOf(branchId, fiscalYearId);
    const editsDetails =
      changes.name !== undefined ||
      changes.startDate !== undefined ||
      changes.endDate !== undefined;
    // A closed year is locked: reopen it first. Closing and changing in the
    // same request would let the change through, so it is refused too.
    if (editsDetails && (before.isClosed || changes.isClosed === true)) {
      throw fail(409, "FISCAL_YEAR_CLOSED", "Reopen the fiscal year before changing it");
    }
    const name = changes.name ?? before.name;
    const startDate = changes.startDate ?? before.startDate;
    const endDate = changes.endDate ?? before.endDate;
    if (editsDetails) {
      await checkFiscalYear(branchId, fiscalYearId, name, startDate, endDate);
      if (
        (changes.startDate !== undefined || changes.endDate !== undefined) &&
        (await repository.countVouchersOutside(fiscalYearId, startDate, endDate)) > 0
      ) {
        throw fail(
          409,
          "FISCAL_YEAR_HAS_VOUCHERS_OUTSIDE",
          "Some vouchers of this year fall outside the new dates",
        );
      }
    }
    const year = await repository.updateFiscalYear(fiscalYearId, changes);
    const action =
      changes.isClosed === true && !before.isClosed
        ? "FISCAL_YEAR_CLOSED"
        : changes.isClosed === false && before.isClosed
          ? "FISCAL_YEAR_REOPENED"
          : "FISCAL_YEAR_UPDATED";
    await audit(context, branchId, action, "FiscalYear", fiscalYearId, {
      beforeData: fiscalYearSnapshot(before),
      afterData: fiscalYearSnapshot(year),
    });
    return fiscalYearView(year);
  };

  const deleteFiscalYear = async (
    branchId: string,
    fiscalYearId: string,
    context: AuditContext,
  ): Promise<void> => {
    const year = await fiscalYearOf(branchId, fiscalYearId);
    if (year.voucherCount > 0 || year.openingCount > 0) {
      throw fail(
        409,
        "FISCAL_YEAR_IN_USE",
        "The fiscal year has vouchers or opening balances; close it instead",
      );
    }
    await repository.deleteFiscalYear(fiscalYearId);
    await audit(context, branchId, "FISCAL_YEAR_DELETED", "FiscalYear", fiscalYearId, {
      beforeData: fiscalYearSnapshot(year),
    });
  };

  // ------------------------------------------------------- opening balances

  const openingBalancesOf = async (year: FiscalYear): Promise<OpeningBalances> => {
    const [accounts, entries] = await Promise.all([
      repository.listAccounts(year.branchId),
      repository.listOpenings(year.id),
    ]);
    const byAccount = new Map(entries.map((entry) => [entry.accountId, entry]));
    const lines = treeOrder(accounts)
      .filter((account) => !account.isGroup && takesOpeningBalance(account.nature))
      .filter((account) => account.isActive || byAccount.has(account.id))
      .map((account) => ({
        accountId: account.id,
        code: account.code,
        name: account.name,
        nature: account.nature,
        isActive: account.isActive,
        debit: byAccount.get(account.id)?.debit ?? 0,
        credit: byAccount.get(account.id)?.credit ?? 0,
      }));
    const totalDebit = lines.reduce((sum, line) => sum + cents(line.debit), 0);
    const totalCredit = lines.reduce((sum, line) => sum + cents(line.credit), 0);
    return {
      fiscalYear: year,
      lines,
      totalDebit: fromCents(totalDebit),
      totalCredit: fromCents(totalCredit),
      difference: fromCents(totalDebit - totalCredit),
    };
  };

  const openingView = (balances: OpeningBalances) => ({
    ...balances,
    fiscalYear: fiscalYearView(balances.fiscalYear),
  });

  const getOpeningBalances = async (branchId: string, fiscalYearId: string) =>
    openingView(await openingBalancesOf(await fiscalYearOf(branchId, fiscalYearId)));

  const saveOpeningBalances = async (
    branchId: string,
    fiscalYearId: string,
    entries: readonly OpeningEntry[],
    context: AuditContext,
  ) => {
    const year = await fiscalYearOf(branchId, fiscalYearId);
    if (year.isClosed) throw fail(409, "FISCAL_YEAR_CLOSED", "The fiscal year is closed");
    const accounts = new Map(
      (await repository.listAccounts(branchId)).map((account) => [account.id, account]),
    );
    const current = new Map(
      (await repository.listOpenings(fiscalYearId)).map((entry) => [entry.accountId, entry]),
    );

    const problems: string[] = [];
    const changed: OpeningEntry[] = [];
    for (const entry of entries) {
      const account = accounts.get(entry.accountId);
      if (!account) {
        problems.push(`Account ${entry.accountId} is not in this branch.`);
        continue;
      }
      if (account.isGroup) {
        problems.push(`${account.code} ${account.name} is a group; balances go to ledgers.`);
        continue;
      }
      if (!takesOpeningBalance(account.nature)) {
        problems.push(
          `${account.code} ${account.name} is an income or expense account and starts each year at zero.`,
        );
        continue;
      }
      const before = current.get(entry.accountId) ?? {
        accountId: entry.accountId,
        debit: 0,
        credit: 0,
      };
      if (
        cents(before.debit) === cents(entry.debit) &&
        cents(before.credit) === cents(entry.credit)
      )
        continue;
      if (!account.isActive && (entry.debit > 0 || entry.credit > 0)) {
        problems.push(`${account.code} ${account.name} is inactive; it can only be cleared.`);
        continue;
      }
      changed.push(entry);
    }
    if (problems.length > 0) {
      throw new AppError(422, "Some opening balances cannot be saved", {
        code: "OPENING_BALANCES_INVALID",
        details: problems,
      });
    }

    if (changed.length > 0) {
      await repository.saveOpenings(branchId, fiscalYearId, changed);
      await audit(context, branchId, "OPENING_BALANCES_SAVED", "FiscalYear", fiscalYearId, {
        beforeData: {
          entries: changed.map((entry) => {
            const before = current.get(entry.accountId);
            return {
              code: accounts.get(entry.accountId)?.code,
              debit: before?.debit ?? 0,
              credit: before?.credit ?? 0,
            };
          }),
        },
        afterData: {
          fiscalYear: year.name,
          entries: changed.map((entry) => ({
            code: accounts.get(entry.accountId)?.code,
            debit: entry.debit,
            credit: entry.credit,
          })),
        },
      });
    }
    return {
      saved: changed.length,
      balances: openingView(await openingBalancesOf(await fiscalYearOf(branchId, fiscalYearId))),
    };
  };

  // ------------------------------------------------------- carry forward

  // The closing balances of a year as the next year's opening balances. The
  // year's income less expenditure goes to the surplus account (3200 by
  // default, or another fund ledger).
  const planCarryForward = async (
    branchId: string,
    fiscalYearId: string,
    surplusAccountId: string | undefined,
  ): Promise<CarryForwardPreview> => {
    const source = await fiscalYearOf(branchId, fiscalYearId);
    const [years, accounts, openings, moved, drafts] = await Promise.all([
      repository.listFiscalYears(branchId),
      repository.listAccounts(branchId),
      repository.listOpenings(fiscalYearId),
      repository.movements(branchId, source.startDate, source.endDate),
      repository.countDraftVouchers(fiscalYearId),
    ]);
    const problems: string[] = [];
    const warnings: string[] = [];

    // The next year starts the day after this one ends.
    const nextStart = new Date(source.endDate);
    nextStart.setUTCDate(nextStart.getUTCDate() + 1);
    const existing = years.find((year) => year.startDate.getTime() === nextStart.getTime());
    const nextEnd = lastAllowedEnd(nextStart);
    const nextName =
      isoDay(nextStart).slice(5) === "01-01"
        ? String(nextStart.getUTCFullYear())
        : `${nextStart.getUTCFullYear()}-${String(nextStart.getUTCFullYear() + 1).slice(2)}`;
    const target = existing
      ? {
          id: existing.id,
          name: existing.name,
          startDate: isoDay(existing.startDate),
          endDate: isoDay(existing.endDate),
          isClosed: existing.isClosed,
          openingCount: existing.openingCount,
        }
      : {
          id: null,
          name: nextName,
          startDate: isoDay(nextStart),
          endDate: isoDay(nextEnd),
          isClosed: false,
          openingCount: 0,
        };

    if (!source.isClosed)
      problems.push(`Close fiscal year ${source.name} first, so its figures are final.`);
    if (drafts > 0) {
      problems.push(
        `Fiscal year ${source.name} has ${drafts} draft voucher${drafts === 1 ? "" : "s"}; post or cancel them first.`,
      );
    }
    if (existing?.isClosed)
      problems.push(`Fiscal year ${existing.name} is closed; reopen it first.`);
    if (!existing) {
      const clash = years.find((year) => year.startDate <= nextEnd && nextStart <= year.endDate);
      if (clash) {
        problems.push(
          `The next fiscal year must start on ${isoDay(nextStart)}, but ${clash.name} is in the way.`,
        );
      } else {
        warnings.push(
          `Fiscal year ${nextName} (${isoDay(nextStart)} to ${isoDay(nextEnd)}) will be added.`,
        );
      }
    }
    if (existing && existing.openingCount > 0) {
      warnings.push(
        `The ${existing.openingCount} opening balances already in ${existing.name} will be replaced.`,
      );
    }

    // Closing balances, debit minus credit in paisa.
    const net = new Map<string, number>();
    const add = (accountId: string, paisa: number) =>
      net.set(accountId, (net.get(accountId) ?? 0) + paisa);
    for (const entry of [...openings, ...moved])
      add(entry.accountId, cents(entry.debit) - cents(entry.credit));
    const byId = new Map(accounts.map((account) => [account.id, account]));
    let surplusPaisa = 0;
    for (const [accountId, paisa] of net) {
      const nature = byId.get(accountId)?.nature;
      if (nature === "INCOME" || nature === "EXPENSE") surplusPaisa -= paisa;
    }

    const isFundLedger = (account: Account | undefined): account is Account =>
      account !== undefined && !account.isGroup && account.nature === "EQUITY";
    let surplusAccount: Account | undefined;
    if (surplusAccountId !== undefined) {
      surplusAccount = byId.get(surplusAccountId);
      if (!isFundLedger(surplusAccount)) {
        throw fail(
          400,
          "CARRY_FORWARD_SURPLUS_ACCOUNT",
          "The surplus goes to a fund ledger of this branch",
        );
      }
    } else {
      surplusAccount = accounts.find((account) => account.code === "3200" && isFundLedger(account));
    }
    if (!surplusAccount && surplusPaisa !== 0) {
      problems.push(
        "Choose the fund ledger that takes the year's surplus (usually 3200 Accumulated surplus).",
      );
    }
    if (surplusAccount) add(surplusAccount.id, -surplusPaisa);

    const lines = treeOrder(accounts)
      .filter(
        (account) =>
          !account.isGroup &&
          takesOpeningBalance(account.nature) &&
          (net.get(account.id) ?? 0) !== 0,
      )
      .map((account) => {
        const paisa = net.get(account.id) ?? 0;
        return {
          accountId: account.id,
          code: account.code,
          name: account.name,
          nature: account.nature,
          debit: fromCents(Math.max(paisa, 0)),
          credit: fromCents(Math.max(-paisa, 0)),
        };
      });
    const totalDebit = lines.reduce((sum, line) => sum + cents(line.debit), 0);
    const totalCredit = lines.reduce((sum, line) => sum + cents(line.credit), 0);
    if (totalDebit !== totalCredit) {
      warnings.push(
        `Debit and credit differ by ${(Math.abs(totalDebit - totalCredit) / 100).toFixed(2)}, because the opening balances of ${source.name} did; the difference carries forward too.`,
      );
    }
    if (lines.length === 0)
      problems.push(`Fiscal year ${source.name} has no balances to carry forward.`);

    return {
      source: {
        id: source.id,
        name: source.name,
        startDate: isoDay(source.startDate),
        endDate: isoDay(source.endDate),
        isClosed: source.isClosed,
      },
      target,
      surplus: fromCents(surplusPaisa),
      surplusAccount: surplusAccount
        ? { id: surplusAccount.id, code: surplusAccount.code, name: surplusAccount.name }
        : null,
      lines,
      totalDebit: fromCents(totalDebit),
      totalCredit: fromCents(totalCredit),
      problems,
      warnings,
    };
  };

  const carryForward = async (
    branchId: string,
    fiscalYearId: string,
    surplusAccountId: string | undefined,
    context: AuditContext,
  ) => {
    const plan = await planCarryForward(branchId, fiscalYearId, surplusAccountId);
    if (plan.problems.length > 0) {
      throw new AppError(409, "The balances cannot be carried forward yet", {
        code: "CARRY_FORWARD_BLOCKED",
        details: plan.problems,
      });
    }
    const target =
      plan.target.id === null
        ? await createFiscalYear(
            branchId,
            {
              name: plan.target.name,
              startDate: new Date(`${plan.target.startDate}T00:00:00.000Z`),
              endDate: new Date(`${plan.target.endDate}T00:00:00.000Z`),
            },
            context,
          )
        : plan.target;
    const targetId = target.id;
    if (targetId === null) throw fiscalYearNotFound();
    await repository.replaceOpenings(
      branchId,
      targetId,
      plan.lines.map((line) => ({
        accountId: line.accountId,
        debit: line.debit,
        credit: line.credit,
      })),
    );
    await audit(context, branchId, "OPENING_BALANCES_CARRIED_FORWARD", "FiscalYear", targetId, {
      beforeData: { fiscalYear: plan.target.name, replacedOpenings: plan.target.openingCount },
      afterData: {
        from: plan.source.name,
        to: plan.target.name,
        accounts: plan.lines.length,
        totalDebit: plan.totalDebit,
        totalCredit: plan.totalCredit,
        surplus: plan.surplus,
        surplusAccount: plan.surplusAccount?.code ?? null,
      },
    });
    return {
      saved: plan.lines.length,
      balances: openingView(await openingBalancesOf(await fiscalYearOf(branchId, targetId))),
    };
  };

  return {
    carryForward,
    createAccount,
    createFiscalYear,
    deleteAccount,
    deleteFiscalYear,
    getOpeningBalances,
    listAccounts,
    listFiscalYears,
    loadStandardChart,
    planCarryForward,
    saveOpeningBalances,
    updateAccount,
    updateFiscalYear,
  };
};

const accountingService = createAccountingService();

export { accountingService, createAccountingService, lastAllowedEnd, prismaAccountingRepository };
export type { AccountingServiceOptions };
