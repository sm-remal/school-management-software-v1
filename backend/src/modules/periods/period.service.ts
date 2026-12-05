import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import type {
  CreatePeriodInput,
  PeriodAuditContext,
  PeriodRecord,
  PeriodRepository,
  PeriodUpdateData,
  UpdatePeriodInput,
} from "./period.interface";

const select = {
  id: true,
  branchId: true,
  name: true,
  periodNo: true,
  startTime: true,
  endTime: true,
  isBreak: true,
} as const;

const prismaPeriodRepository: PeriodRepository = {
  async findMany(branchId) {
    return prisma.period.findMany({ where: { branchId }, select, orderBy: { periodNo: "asc" } });
  },
  async findById(periodId) {
    return prisma.period.findUnique({ where: { id: periodId }, select });
  },
  async countRoutines(periodId) {
    return prisma.classRoutine.count({ where: { periodId } });
  },
  async create(data) {
    return prisma.period.create({ data, select });
  },
  async update(periodId, data) {
    return prisma.period.update({ where: { id: periodId }, data, select });
  },
  async delete(periodId) {
    await prisma.period.delete({ where: { id: periodId } });
  },
};

const notFound = () =>
  new AppError(404, "The requested period was not found", { code: "PERIOD_NOT_FOUND" });
const duplicateNumber = () =>
  new AppError(409, "A period with this number already exists for this branch", {
    code: "PERIOD_NUMBER_EXISTS",
  });
const invalidTimeRange = () =>
  new AppError(400, "End time must be after start time", { code: "PERIOD_TIME_RANGE_INVALID" });
const inUse = () =>
  new AppError(409, "This period is used in class routines; remove those routine entries first", {
    code: "PERIOD_IN_USE",
  });
const breakInUse = () =>
  new AppError(
    409,
    "This period is used in class routines and cannot become a break; remove those routine entries first",
    { code: "PERIOD_IN_USE" },
  );

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
const isForeignKeyError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003";

const snapshot = (item: PeriodRecord) => ({
  name: item.name,
  periodNo: item.periodNo,
  startTime: item.startTime,
  endTime: item.endTime,
  isBreak: item.isBreak,
});

type PeriodServiceOptions = Readonly<{
  repository?: PeriodRepository;
  audit?: AuditServiceOptions;
}>;

const createPeriodService = (options: PeriodServiceOptions = {}) => {
  const repository = options.repository ?? prismaPeriodRepository;

  const getForBranch = async (periodId: string, branchId: string): Promise<PeriodRecord> => {
    const item = await repository.findById(periodId);
    if (!item || item.branchId !== branchId) {
      throw notFound();
    }
    return item;
  };

  const audit = (
    action: string,
    branchId: string,
    periodId: string,
    context: PeriodAuditContext,
    data: { beforeData?: ReturnType<typeof snapshot>; afterData?: ReturnType<typeof snapshot> },
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "academic-setup",
        branchId,
        entityType: "Period",
        entityId: periodId,
        ...data,
      },
      options.audit,
    );

  const createPeriod = async (
    input: CreatePeriodInput,
    context: PeriodAuditContext,
  ): Promise<PeriodRecord> => {
    if (input.startTime >= input.endTime) {
      throw invalidTimeRange();
    }
    let item: PeriodRecord;
    try {
      item = await repository.create({
        branchId: input.branchId,
        name: input.name,
        periodNo: input.periodNo,
        startTime: input.startTime,
        endTime: input.endTime,
        isBreak: input.isBreak ?? false,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw duplicateNumber();
      }
      throw error;
    }
    await audit("PERIOD_CREATED", item.branchId, item.id, context, { afterData: snapshot(item) });
    return item;
  };

  const updatePeriod = async (
    periodId: string,
    branchId: string,
    input: UpdatePeriodInput,
    context: PeriodAuditContext,
  ): Promise<PeriodRecord> => {
    const before = await getForBranch(periodId, branchId);

    // Partial updates are checked against the stored value of the other bound.
    if ((input.startTime ?? before.startTime) >= (input.endTime ?? before.endTime)) {
      throw invalidTimeRange();
    }
    // Break periods cannot hold classes, so a period with routines stays a class period.
    if (
      input.isBreak === true &&
      !before.isBreak &&
      (await repository.countRoutines(periodId)) > 0
    ) {
      throw breakInUse();
    }

    const changes: PeriodUpdateData = {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.periodNo === undefined ? {} : { periodNo: input.periodNo }),
      ...(input.startTime === undefined ? {} : { startTime: input.startTime }),
      ...(input.endTime === undefined ? {} : { endTime: input.endTime }),
      ...(input.isBreak === undefined ? {} : { isBreak: input.isBreak }),
    };

    let item: PeriodRecord;
    try {
      item = await repository.update(periodId, changes);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw duplicateNumber();
      }
      throw error;
    }
    await audit("PERIOD_UPDATED", branchId, periodId, context, {
      beforeData: snapshot(before),
      afterData: snapshot(item),
    });
    return item;
  };

  // Periods have no status field. An unused period is configuration only, so it
  // may be deleted; a period referenced by routines is kept.
  const deletePeriod = async (
    periodId: string,
    branchId: string,
    context: PeriodAuditContext,
  ): Promise<void> => {
    const before = await getForBranch(periodId, branchId);
    if ((await repository.countRoutines(periodId)) > 0) {
      throw inUse();
    }
    try {
      await repository.delete(periodId);
    } catch (error) {
      if (isForeignKeyError(error)) {
        throw inUse();
      }
      throw error;
    }
    await audit("PERIOD_DELETED", branchId, periodId, context, { beforeData: snapshot(before) });
  };

  return {
    createPeriod,
    deletePeriod,
    getForBranch,
    listPeriods: (branchId: string) => repository.findMany(branchId),
    updatePeriod,
  };
};

const periodService = createPeriodService();

export { createPeriodService, periodService, prismaPeriodRepository };
export type { PeriodServiceOptions };
