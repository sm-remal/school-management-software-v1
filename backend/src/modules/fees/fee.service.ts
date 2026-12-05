import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type {
  AuditContext,
  BranchClass,
  FeeCell,
  FeeHead,
  FeeHeadChanges,
  FeeHeadInput,
  FeeList,
  FeeListClass,
  FeeRateRow,
  FeeRepository,
  RateChange,
  RateEntryInput,
  RateHistoryEntry,
} from "./fee.interface";

// Student fees, step 1 (Phase 8.1). Client decisions (2026-11-25):
// - Fee rates depend on the class only and are the same in every branch. An
//   admin enters the fee list; nothing is supplied up front.
// - Monthly fees are due on the 10th (used by invoices in step 3).
// Heads and rates are organization-wide, so changes need organization-wide
// branch access. A rate applies from its date until the next rate of the same
// head and class. See docs/FEES.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;
const orgScope = { branchId: null } as const;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());

const headSelect = {
  id: true,
  code: true,
  name: true,
  description: true,
  frequency: true,
  displayOrder: true,
  status: true,
  _count: { select: { rates: true, invoiceItems: true, policies: true } },
} as const;

type HeadRecord = Prisma.FeeCategoryGetPayload<{ select: typeof headSelect }>;

const toHead = (row: HeadRecord): FeeHead => ({
  id: row.id,
  code: row.code,
  name: row.name,
  description: row.description,
  frequency: row.frequency,
  displayOrder: row.displayOrder,
  status: row.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
  rateCount: row._count.rates,
  usedCount: row._count.invoiceItems + row._count.policies,
});

const rateSelect = {
  id: true,
  feeCategoryId: true,
  classKey: true,
  className: true,
  amount: true,
  effectiveFrom: true,
  updatedAt: true,
  createdBy: { select: { name: true } },
} as const;

type RateRecord = Prisma.FeeRateGetPayload<{ select: typeof rateSelect }>;

const toRate = (row: RateRecord): FeeRateRow => ({
  id: row.id,
  feeCategoryId: row.feeCategoryId,
  classKey: row.classKey,
  className: row.className,
  amount: toNumber(row.amount),
  effectiveFrom: row.effectiveFrom,
  createdByName: row.createdBy?.name ?? null,
  updatedAt: row.updatedAt,
});

const prismaFeeRepository: FeeRepository = {
  async listHeads() {
    const rows = await prisma.feeCategory.findMany({ where: orgScope, select: headSelect });
    return rows.map(toHead);
  },
  async createHead(data) {
    return toHead(
      await prisma.feeCategory.create({ data: { ...orgScope, ...data }, select: headSelect }),
    );
  },
  async updateHead(headId, data) {
    const changes = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );
    return toHead(
      await prisma.feeCategory.update({ where: { id: headId }, data: changes, select: headSelect }),
    );
  },
  async deleteHead(headId) {
    await prisma.feeCategory.delete({ where: { id: headId } });
  },
  async listRates(classKey) {
    const rows = await prisma.feeRate.findMany({
      where: classKey ? { classKey } : {},
      select: rateSelect,
    });
    return rows.map(toRate);
  },
  async findRate(rateId) {
    const row = await prisma.feeRate.findUnique({ where: { id: rateId }, select: rateSelect });
    return row ? toRate(row) : null;
  },
  async saveRates(changes, actorId) {
    if (changes.length === 0) return;
    await prisma.$transaction(async (tx) => {
      for (const change of changes) {
        await tx.feeRate.upsert({
          where: {
            feeCategoryId_classKey_effectiveFrom: {
              feeCategoryId: change.feeCategoryId,
              classKey: change.classKey,
              effectiveFrom: change.effectiveFrom,
            },
          },
          create: { ...change, createdById: actorId },
          update: { amount: change.amount, className: change.className, createdById: actorId },
        });
      }
    }, transactionOptions);
  },
  async deleteRate(rateId) {
    await prisma.feeRate.delete({ where: { id: rateId } });
  },
  async listClasses() {
    const rows = await prisma.class.findMany({
      where: { status: "ACTIVE", branch: { status: "ACTIVE" } },
      select: { name: true, displayOrder: true, branch: { select: { name: true } } },
    });
    return rows.map((row) => ({
      name: row.name,
      branchName: row.branch.name,
      displayOrder: row.displayOrder,
    }));
  },
};

// ------------------------------------------------------------ pure helpers

const cents = (value: number): number => Math.round(value * 100);
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

// The key that joins a rate to the classes of every branch: trimmed, single
// spaces, lower case. The database checks the same rule.
const classKeyOf = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase();

// The rate of a head and class in effect on a date: the latest one that
// starts on or before it. Step 3 (invoices) uses this.
const rateOn = (
  rates: readonly FeeRateRow[],
  feeCategoryId: string,
  classKey: string,
  date: Date,
): FeeRateRow | null => {
  let found: FeeRateRow | null = null;
  for (const rate of rates) {
    if (rate.feeCategoryId !== feeCategoryId || rate.classKey !== classKey) continue;
    if (rate.effectiveFrom.getTime() > date.getTime()) continue;
    if (!found || rate.effectiveFrom.getTime() > found.effectiveFrom.getTime()) found = rate;
  }
  return found;
};

const byHeadOrder = (left: FeeHead, right: FeeHead): number =>
  left.displayOrder - right.displayOrder || left.name.localeCompare(right.name);

// Active classes of every branch, joined by name. The first spelling (by
// class order) is the one shown.
const classesByKey = (classes: readonly BranchClass[]) => {
  const groups = new Map<string, { className: string; order: number; branches: Set<string> }>();
  for (const entry of [...classes].sort(
    (left, right) =>
      left.displayOrder - right.displayOrder || left.branchName.localeCompare(right.branchName),
  )) {
    const key = classKeyOf(entry.name);
    const group = groups.get(key) ?? {
      className: entry.name.trim().replace(/\s+/g, " "),
      order: entry.displayOrder,
      branches: new Set<string>(),
    };
    group.branches.add(entry.branchName);
    groups.set(key, group);
  }
  return groups;
};

const buildFeeList = (
  date: Date,
  heads: readonly FeeHead[],
  rates: readonly FeeRateRow[],
  classes: readonly BranchClass[],
): FeeList => {
  const orderedHeads = [...heads].sort(byHeadOrder);
  const groups = classesByKey(classes);
  const rows: FeeListClass[] = [...groups.entries()]
    .sort(
      ([leftKey, left], [rightKey, right]) =>
        left.order - right.order || leftKey.localeCompare(rightKey),
    )
    .map(([classKey, group]) => {
      const cells: FeeCell[] = orderedHeads.map((head) => {
        const rate = rateOn(rates, head.id, classKey, date);
        return rate
          ? { rateId: rate.id, amount: rate.amount, effectiveFrom: isoDate(rate.effectiveFrom) }
          : null;
      });
      const monthly = orderedHeads.reduce((sum, head, index) => {
        const cell = cells[index];
        return head.frequency === "MONTHLY" && head.status === "ACTIVE" && cell
          ? sum + cents(cell.amount)
          : sum;
      }, 0);
      return {
        classKey,
        className: group.className,
        branches: [...group.branches].sort(),
        cells,
        monthlyTotal: monthly / 100,
      };
    });
  const unmatched = new Map<string, { classKey: string; className: string; rates: number }>();
  for (const rate of rates) {
    if (groups.has(rate.classKey)) continue;
    const entry = unmatched.get(rate.classKey) ?? {
      classKey: rate.classKey,
      className: rate.className,
      rates: 0,
    };
    entry.rates += 1;
    unmatched.set(rate.classKey, entry);
  }
  return {
    date: isoDate(date),
    heads: orderedHeads,
    classes: rows,
    unmatched: [...unmatched.values()].sort((left, right) =>
      left.classKey.localeCompare(right.classKey),
    ),
  };
};

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const headNotFound = () => error(404, "FEE_HEAD_NOT_FOUND", "The fee head was not found");

const isUniqueConflict = (value: unknown): boolean =>
  value instanceof Prisma.PrismaClientKnownRequestError && value.code === "P2002";

// ---------------------------------------------------------------- service

type FeeServiceOptions = Readonly<{
  repository?: FeeRepository;
  audit?: AuditServiceOptions;
  today?: () => Date;
}>;

const dhakaToday = (): Date =>
  asDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));

const createFeeService = (options: FeeServiceOptions = {}) => {
  const repository = options.repository ?? prismaFeeRepository;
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
        module: "fees",
        branchId: null,
        entityType,
        entityId,
        ...(data.before ? { beforeData: data.before } : {}),
        ...(data.after ? { afterData: data.after } : {}),
      },
      options.audit,
    );

  const listHeads = async (): Promise<readonly FeeHead[]> =>
    [...(await repository.listHeads())].sort(byHeadOrder);

  const findHead = async (headId: string): Promise<FeeHead> => {
    const head = (await repository.listHeads()).find((entry) => entry.id === headId);
    if (!head) throw headNotFound();
    return head;
  };

  const headAudit = (head: FeeHead) => ({
    code: head.code,
    name: head.name,
    description: head.description,
    frequency: head.frequency,
    displayOrder: head.displayOrder,
    status: head.status,
  });

  const createHead = async (input: FeeHeadInput, context: AuditContext): Promise<FeeHead> => {
    const code = input.code.trim().toUpperCase();
    const heads = await repository.listHeads();
    if (heads.some((head) => head.code === code)) {
      throw error(409, "FEE_HEAD_CODE_TAKEN", `A fee head with code ${code} already exists`);
    }
    let head: FeeHead;
    try {
      head = await repository.createHead({ ...input, code, name: input.name.trim() });
    } catch (caught) {
      if (isUniqueConflict(caught)) {
        throw error(409, "FEE_HEAD_CODE_TAKEN", `A fee head with code ${code} already exists`);
      }
      throw caught;
    }
    await audit("FEE_HEAD_CREATED", context, "FeeCategory", head.id, { after: headAudit(head) });
    return head;
  };

  const updateHead = async (
    headId: string,
    changes: FeeHeadChanges,
    context: AuditContext,
  ): Promise<FeeHead> => {
    const before = await findHead(headId);
    const head = await repository.updateHead(headId, {
      ...changes,
      ...(changes.name === undefined ? {} : { name: changes.name.trim() }),
    });
    await audit("FEE_HEAD_UPDATED", context, "FeeCategory", head.id, {
      before: headAudit(before),
      after: headAudit(head),
    });
    return head;
  };

  // Only a head nothing uses can be deleted; otherwise make it inactive.
  const deleteHead = async (headId: string, context: AuditContext): Promise<void> => {
    const head = await findHead(headId);
    if (head.rateCount + head.usedCount > 0) {
      throw error(
        409,
        "FEE_HEAD_IN_USE",
        "This fee head has rates or bills. Make it inactive instead of deleting it.",
      );
    }
    await repository.deleteHead(headId);
    await audit("FEE_HEAD_DELETED", context, "FeeCategory", head.id, { before: headAudit(head) });
  };

  const getFeeList = async (date: string | undefined): Promise<FeeList> => {
    const [heads, rates, classes] = await Promise.all([
      repository.listHeads(),
      repository.listRates(),
      repository.listClasses(),
    ]);
    return buildFeeList(date ? asDate(date) : today(), heads, rates, classes);
  };

  const getRateHistory = async (className: string): Promise<readonly RateHistoryEntry[]> => {
    const [heads, rates] = await Promise.all([
      repository.listHeads(),
      repository.listRates(classKeyOf(className)),
    ]);
    const headOf = new Map(heads.map((head) => [head.id, head]));
    return [...rates]
      .sort(
        (left, right) =>
          right.effectiveFrom.getTime() - left.effectiveFrom.getTime() ||
          (headOf.get(left.feeCategoryId)?.name ?? "").localeCompare(
            headOf.get(right.feeCategoryId)?.name ?? "",
          ),
      )
      .map((rate) => ({
        id: rate.id,
        feeCategoryId: rate.feeCategoryId,
        headName: headOf.get(rate.feeCategoryId)?.name ?? "—",
        amount: rate.amount,
        effectiveFrom: isoDate(rate.effectiveFrom),
        createdByName: rate.createdByName,
        updatedAt: rate.updatedAt.toISOString(),
      }));
  };

  // Sets the amounts from a date. An entry that matches the rate already in
  // effect on that date is skipped.
  const setRates = async (
    effectiveFrom: string,
    entries: readonly RateEntryInput[],
    context: AuditContext,
  ): Promise<Readonly<{ saved: number; skipped: number; list: FeeList }>> => {
    const from = asDate(effectiveFrom);
    const [heads, rates, classes] = await Promise.all([
      repository.listHeads(),
      repository.listRates(),
      repository.listClasses(),
    ]);
    const headOf = new Map(heads.map((head) => [head.id, head]));
    const groups = classesByKey(classes);
    const problems: string[] = [];
    const seen = new Set<string>();
    const changes: RateChange[] = [];
    const audited: Record<string, unknown>[] = [];
    for (const entry of entries) {
      const head = headOf.get(entry.feeCategoryId);
      const classKey = classKeyOf(entry.className);
      const group = groups.get(classKey);
      if (!head) {
        problems.push(`Unknown fee head ${entry.feeCategoryId}.`);
        continue;
      }
      if (head.status !== "ACTIVE") {
        problems.push(`${head.name} is inactive.`);
        continue;
      }
      if (!group) {
        problems.push(`No branch has an active class named "${entry.className}".`);
        continue;
      }
      const pair = `${head.id}:${classKey}`;
      if (seen.has(pair)) {
        problems.push(`${head.name} for ${group.className} is given twice.`);
        continue;
      }
      seen.add(pair);
      const current = rateOn(rates, head.id, classKey, from);
      if (current && cents(current.amount) === cents(entry.amount)) continue;
      changes.push({
        feeCategoryId: head.id,
        classKey,
        className: group.className,
        amount: cents(entry.amount) / 100,
        effectiveFrom: from,
      });
      audited.push({
        head: head.code,
        class: group.className,
        before: current ? current.amount : null,
        after: cents(entry.amount) / 100,
      });
    }
    if (problems.length > 0) {
      throw error(422, "FEE_RATES_INVALID", "Some fee rates were not accepted", problems);
    }
    await repository.saveRates(changes, context.actorId);
    if (changes.length > 0) {
      await audit("FEE_RATES_SET", context, "FeeRate", effectiveFrom, {
        after: { effectiveFrom, changes: audited },
      });
    }
    return {
      saved: changes.length,
      skipped: entries.length - changes.length,
      list: await getFeeList(effectiveFrom),
    };
  };

  const deleteRate = async (rateId: string, context: AuditContext): Promise<void> => {
    const rate = await repository.findRate(rateId);
    if (!rate) throw error(404, "FEE_RATE_NOT_FOUND", "The fee rate was not found");
    const head = (await repository.listHeads()).find((entry) => entry.id === rate.feeCategoryId);
    await repository.deleteRate(rateId);
    await audit("FEE_RATE_DELETED", context, "FeeRate", rate.id, {
      before: {
        head: head?.code ?? rate.feeCategoryId,
        class: rate.className,
        amount: rate.amount,
        effectiveFrom: isoDate(rate.effectiveFrom),
      },
    });
  };

  return {
    createHead,
    deleteHead,
    deleteRate,
    getFeeList,
    getRateHistory,
    listHeads,
    setRates,
    updateHead,
  };
};

const feeService = createFeeService();

export type { FeeServiceOptions };
export { buildFeeList, classKeyOf, createFeeService, feeService, prismaFeeRepository, rateOn };
