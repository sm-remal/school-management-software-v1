import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent } from "../../utility/auditLog";
import type {
  CreateSectionInput,
  SectionAuditContext,
  SectionRecord,
  SectionStatus,
  UpdateSectionInput,
} from "./section.interface";

const select = {
  id: true,
  branchId: true,
  classId: true,
  academicYearId: true,
  name: true,
  code: true,
  capacity: true,
  status: true,
  classTeacher: { select: { id: true, employeeNo: true, fullName: true, status: true } },
} as const;

const notFound = () =>
  new AppError(404, "The requested section was not found", {
    code: "SECTION_NOT_FOUND",
  });

const invalidAcademicContext = () =>
  new AppError(422, "The class and academic year must belong to this branch", {
    code: "SECTION_ACADEMIC_CONTEXT_INVALID",
  });

const duplicate = () =>
  new AppError(
    409,
    "A section with this name already exists for the selected class and academic year",
    { code: "SECTION_NAME_EXISTS" },
  );

const toRecord = (item: Omit<SectionRecord, "status"> & { status: string }): SectionRecord => ({
  ...item,
  status: item.status as SectionStatus,
});

const snapshot = (item: SectionRecord) => ({
  academicYearId: item.academicYearId,
  classId: item.classId,
  name: item.name,
  code: item.code,
  capacity: item.capacity,
  status: item.status,
  classTeacherEmployeeNo: item.classTeacher?.employeeNo ?? null,
});

const isUnique = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const getForBranch = async (id: string, branchId: string): Promise<SectionRecord> => {
  const item = await prisma.section.findUnique({ where: { id }, select });

  if (!item || item.branchId !== branchId) {
    throw notFound();
  }

  return toRecord(item);
};

const validateAcademicContext = async (
  branchId: string,
  academicYearId: string,
  classId: string,
): Promise<void> => {
  const [academicYear, schoolClass] = await Promise.all([
    prisma.academicYear.findUnique({
      where: { id: academicYearId },
      select: { branchId: true },
    }),
    prisma.class.findUnique({
      where: { id: classId },
      select: { branchId: true },
    }),
  ]);

  if (
    !academicYear ||
    !schoolClass ||
    academicYear.branchId !== branchId ||
    schoolClass.branchId !== branchId
  ) {
    throw invalidAcademicContext();
  }
};

const listSections = async (
  branchId: string,
  filters: Readonly<{
    academicYearId?: string | undefined;
    classId?: string | undefined;
    status?: SectionStatus | undefined;
  }>,
): Promise<readonly SectionRecord[]> => {
  const items = await prisma.section.findMany({
    where: {
      branchId,
      ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
      ...(filters.classId ? { classId: filters.classId } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    },
    select,
    orderBy: [{ name: "asc" }],
  });

  return items.map(toRecord);
};

const createSection = async (
  input: CreateSectionInput,
  context: SectionAuditContext,
): Promise<SectionRecord> => {
  await validateAcademicContext(input.branchId, input.academicYearId, input.classId);

  try {
    const item = toRecord(
      await prisma.section.create({
        data: {
          branchId: input.branchId,
          academicYearId: input.academicYearId,
          classId: input.classId,
          name: input.name,
          ...(input.code === undefined ? {} : { code: input.code }),
          ...(input.capacity === undefined ? {} : { capacity: input.capacity }),
        },
        select,
      }),
    );

    await recordAuditEvent({
      ...context,
      action: "SECTION_CREATED",
      module: "academic-setup",
      branchId: item.branchId,
      entityType: "Section",
      entityId: item.id,
      afterData: snapshot(item),
    });

    return item;
  } catch (error) {
    if (isUnique(error)) {
      throw duplicate();
    }

    throw error;
  }
};

const updateSection = async (
  id: string,
  branchId: string,
  input: UpdateSectionInput,
  context: SectionAuditContext,
): Promise<SectionRecord> => {
  const before = await getForBranch(id, branchId);

  try {
    const item = toRecord(
      await prisma.section.update({
        where: { id },
        data: {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.code === undefined ? {} : { code: input.code }),
          ...(input.capacity === undefined ? {} : { capacity: input.capacity }),
        },
        select,
      }),
    );

    await recordAuditEvent({
      ...context,
      action: "SECTION_UPDATED",
      module: "academic-setup",
      branchId,
      entityType: "Section",
      entityId: id,
      beforeData: snapshot(before),
      afterData: snapshot(item),
    });

    return item;
  } catch (error) {
    if (isUnique(error)) {
      throw duplicate();
    }

    throw error;
  }
};

const setSectionStatus = async (
  id: string,
  branchId: string,
  status: "ACTIVE" | "INACTIVE",
  context: SectionAuditContext,
): Promise<SectionRecord> => {
  const before = await getForBranch(id, branchId);
  const item = toRecord(await prisma.section.update({ where: { id }, data: { status }, select }));

  await recordAuditEvent({
    ...context,
    action: status === "ACTIVE" ? "SECTION_ACTIVATED" : "SECTION_DEACTIVATED",
    module: "academic-setup",
    branchId,
    entityType: "Section",
    entityId: id,
    beforeData: snapshot(before),
    afterData: snapshot(item),
  });

  return item;
};

export {
  createSection,
  getForBranch,
  listSections,
  notFound as sectionNotFound,
  select as sectionSelect,
  setSectionStatus,
  snapshot as sectionSnapshot,
  toRecord as toSectionRecord,
  updateSection,
};
