import type { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import { AppError } from "../../utility/AppError";
import type {
  AcademicYearAuditContext,
  AcademicYearListFilters,
  AcademicYearRecord,
  AcademicYearRepository,
  CreateAcademicYearInput,
  UpdateAcademicYearInput,
} from "./academic-year.interface";

const academicYearSelect = {
  id: true,
  branchId: true,
  name: true,
  startDate: true,
  endDate: true,
  isCurrent: true,
  status: true,
} as const;

const notFoundError = (): AppError =>
  new AppError(404, "The requested academic year was not found", {
    code: "ACADEMIC_YEAR_NOT_FOUND",
  });

const duplicateNameError = (): AppError =>
  new AppError(409, "An academic year with this name already exists for this branch", {
    code: "ACADEMIC_YEAR_NAME_EXISTS",
  });

const inactiveCurrentError = (): AppError =>
  new AppError(409, "An inactive academic year cannot be the current academic year", {
    code: "ACADEMIC_YEAR_INACTIVE",
  });

const invalidDateRangeError = (): AppError =>
  new AppError(400, "Start date must be on or before end date", {
    code: "ACADEMIC_YEAR_DATE_RANGE_INVALID",
  });

const toRecord = (
  year: Omit<AcademicYearRecord, "status"> & { status: string },
): AcademicYearRecord => ({
  ...year,
  status: year.status as AcademicYearRecord["status"],
});

const toUpdateData = (input: UpdateAcademicYearInput): Prisma.AcademicYearUpdateInput => ({
  ...(input.name === undefined ? {} : { name: input.name }),
  ...(input.startDate === undefined ? {} : { startDate: input.startDate }),
  ...(input.endDate === undefined ? {} : { endDate: input.endDate }),
});

const prismaAcademicYearRepository: AcademicYearRepository = {
  async findMany(branchId, filters) {
    const years = await prisma.academicYear.findMany({
      where: {
        branchId,
        ...(filters.status === undefined ? {} : { status: filters.status }),
      },
      select: academicYearSelect,
      orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }, { name: "asc" }],
    });
    return years.map(toRecord);
  },
  async findById(academicYearId) {
    const year = await prisma.academicYear.findUnique({
      where: { id: academicYearId },
      select: academicYearSelect,
    });
    return year ? toRecord(year) : null;
  },
  async findByBranchAndName(branchId, name) {
    const year = await prisma.academicYear.findUnique({
      where: { branchId_name: { branchId, name } },
      select: academicYearSelect,
    });
    return year ? toRecord(year) : null;
  },
  async create(input) {
    const year = await prisma.$transaction(async (transaction) => {
      if (input.isCurrent) {
        await transaction.academicYear.updateMany({
          where: { branchId: input.branchId, isCurrent: true },
          data: { isCurrent: false },
        });
      }

      return transaction.academicYear.create({ data: input, select: academicYearSelect });
    });
    return toRecord(year);
  },
  async update(academicYearId, input) {
    const year = await prisma.academicYear.update({
      where: { id: academicYearId },
      data: toUpdateData(input),
      select: academicYearSelect,
    });
    return toRecord(year);
  },
  async activate(academicYearId) {
    const year = await prisma.academicYear.update({
      where: { id: academicYearId },
      data: { status: "ACTIVE" },
      select: academicYearSelect,
    });
    return toRecord(year);
  },
  async deactivate(academicYearId) {
    const year = await prisma.academicYear.update({
      where: { id: academicYearId },
      data: { status: "INACTIVE", isCurrent: false },
      select: academicYearSelect,
    });
    return toRecord(year);
  },
  async setCurrent(academicYearId, branchId) {
    const year = await prisma.$transaction(async (transaction) => {
      await transaction.academicYear.updateMany({
        where: { branchId, isCurrent: true },
        data: { isCurrent: false },
      });
      return transaction.academicYear.update({
        where: { id: academicYearId },
        data: { isCurrent: true },
        select: academicYearSelect,
      });
    });
    return toRecord(year);
  },
};

const auditSnapshot = (year: AcademicYearRecord) => ({
  name: year.name,
  startDate: year.startDate.toISOString().slice(0, 10),
  endDate: year.endDate.toISOString().slice(0, 10),
  isCurrent: year.isCurrent,
  status: year.status,
});

type AcademicYearServiceOptions = Readonly<{
  repository?: AcademicYearRepository;
  audit?: AuditServiceOptions;
}>;

const createAcademicYearService = (options: AcademicYearServiceOptions = {}) => {
  const repository = options.repository ?? prismaAcademicYearRepository;

  const getForBranch = async (
    academicYearId: string,
    branchId: string,
  ): Promise<AcademicYearRecord> => {
    const year = await repository.findById(academicYearId);
    if (!year || year.branchId !== branchId) {
      throw notFoundError();
    }
    return year;
  };

  const createAcademicYear = async (
    input: CreateAcademicYearInput,
    auditContext: AcademicYearAuditContext,
  ): Promise<AcademicYearRecord> => {
    if (await repository.findByBranchAndName(input.branchId, input.name)) {
      throw duplicateNameError();
    }

    const year = await repository.create(input);
    await recordAuditEvent(
      {
        ...auditContext,
        action: "ACADEMIC_YEAR_CREATED",
        module: "academic-setup",
        branchId: year.branchId,
        entityType: "AcademicYear",
        entityId: year.id,
        afterData: auditSnapshot(year),
      },
      options.audit,
    );
    return year;
  };

  const updateAcademicYear = async (
    academicYearId: string,
    branchId: string,
    input: UpdateAcademicYearInput,
    auditContext: AcademicYearAuditContext,
  ): Promise<AcademicYearRecord> => {
    const before = await getForBranch(academicYearId, branchId);
    const nextStartDate = input.startDate ?? before.startDate;
    const nextEndDate = input.endDate ?? before.endDate;
    if (nextStartDate > nextEndDate) {
      throw invalidDateRangeError();
    }
    const year = await repository.update(academicYearId, input);
    await recordAuditEvent(
      {
        ...auditContext,
        action: "ACADEMIC_YEAR_UPDATED",
        module: "academic-setup",
        branchId,
        entityType: "AcademicYear",
        entityId: year.id,
        beforeData: auditSnapshot(before),
        afterData: auditSnapshot(year),
      },
      options.audit,
    );
    return year;
  };

  const setCurrentAcademicYear = async (
    academicYearId: string,
    branchId: string,
    auditContext: AcademicYearAuditContext,
  ): Promise<AcademicYearRecord> => {
    const before = await getForBranch(academicYearId, branchId);
    if (before.status !== "ACTIVE") {
      throw inactiveCurrentError();
    }
    const year = await repository.setCurrent(academicYearId, branchId);
    await recordAuditEvent(
      {
        ...auditContext,
        action: "ACADEMIC_YEAR_SET_CURRENT",
        module: "academic-setup",
        branchId,
        entityType: "AcademicYear",
        entityId: year.id,
        beforeData: auditSnapshot(before),
        afterData: auditSnapshot(year),
      },
      options.audit,
    );
    return year;
  };

  const setStatus = async (
    academicYearId: string,
    branchId: string,
    status: "ACTIVE" | "INACTIVE",
    auditContext: AcademicYearAuditContext,
  ): Promise<AcademicYearRecord> => {
    const before = await getForBranch(academicYearId, branchId);
    const year =
      status === "ACTIVE"
        ? await repository.activate(academicYearId)
        : await repository.deactivate(academicYearId);
    await recordAuditEvent(
      {
        ...auditContext,
        action: status === "ACTIVE" ? "ACADEMIC_YEAR_ACTIVATED" : "ACADEMIC_YEAR_DEACTIVATED",
        module: "academic-setup",
        branchId,
        entityType: "AcademicYear",
        entityId: year.id,
        beforeData: auditSnapshot(before),
        afterData: auditSnapshot(year),
      },
      options.audit,
    );
    return year;
  };

  return {
    createAcademicYear,
    getForBranch,
    listAcademicYears: (branchId: string, filters: AcademicYearListFilters) =>
      repository.findMany(branchId, filters),
    setCurrentAcademicYear,
    setStatus,
    updateAcademicYear,
  };
};

const academicYearService = createAcademicYearService();

export { academicYearService, createAcademicYearService, prismaAcademicYearRepository };
export type { AcademicYearServiceOptions };
