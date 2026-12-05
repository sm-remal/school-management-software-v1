import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent } from "../../utility/auditLog";
import type {
  ClassSubjectAuditContext,
  ClassSubjectRecord,
  CreateClassSubjectInput,
  SubjectRole,
  UpdateClassSubjectInput,
} from "./class-subject.interface";

const select = {
  id: true,
  classId: true,
  subjectId: true,
  academicYearId: true,
  role: true,
  subject: {
    select: {
      id: true,
      name: true,
      code: true,
      isHifz: true,
    },
  },
} as const;

const notFound = () =>
  new AppError(404, "The requested class subject assignment was not found", {
    code: "CLASS_SUBJECT_NOT_FOUND",
  });

const invalidAcademicContext = () =>
  new AppError(422, "The class, subject, and academic year must belong to this branch", {
    code: "CLASS_SUBJECT_CONTEXT_INVALID",
  });

const duplicate = () =>
  new AppError(409, "This subject is already assigned to the selected class and academic year", {
    code: "CLASS_SUBJECT_EXISTS",
  });

const toRecord = (
  item: Omit<ClassSubjectRecord, "role"> & { role: string },
): ClassSubjectRecord => ({
  ...item,
  role: item.role as SubjectRole,
});

const snapshot = (item: ClassSubjectRecord) => ({
  academicYearId: item.academicYearId,
  classId: item.classId,
  subjectId: item.subjectId,
  subjectCode: item.subject.code,
  role: item.role,
});

const isUnique = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const validateAcademicContext = async (
  branchId: string,
  academicYearId: string,
  classId: string,
  subjectId: string,
): Promise<void> => {
  const [academicYear, schoolClass, subject] = await Promise.all([
    prisma.academicYear.findUnique({
      where: { id: academicYearId },
      select: { branchId: true },
    }),
    prisma.class.findUnique({
      where: { id: classId },
      select: { branchId: true },
    }),
    prisma.subject.findUnique({
      where: { id: subjectId },
      select: { branchId: true },
    }),
  ]);

  if (
    !academicYear ||
    !schoolClass ||
    !subject ||
    academicYear.branchId !== branchId ||
    schoolClass.branchId !== branchId ||
    subject.branchId !== branchId
  ) {
    throw invalidAcademicContext();
  }
};

const getForBranch = async (id: string, branchId: string): Promise<ClassSubjectRecord> => {
  const item = await prisma.classSubject.findUnique({
    where: { id },
    select: {
      ...select,
      class: { select: { branchId: true } },
    },
  });

  if (!item || item.class.branchId !== branchId) {
    throw notFound();
  }

  const { class: _schoolClass, ...record } = item;
  return toRecord(record);
};

const listClassSubjects = async (
  branchId: string,
  filters: Readonly<{
    academicYearId?: string | undefined;
    classId?: string | undefined;
  }>,
): Promise<readonly ClassSubjectRecord[]> => {
  const items = await prisma.classSubject.findMany({
    where: {
      class: { branchId },
      ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
      ...(filters.classId ? { classId: filters.classId } : {}),
    },
    select,
    orderBy: [{ subject: { name: "asc" } }],
  });

  return items.map(toRecord);
};

const createClassSubject = async (
  input: CreateClassSubjectInput,
  context: ClassSubjectAuditContext,
): Promise<ClassSubjectRecord> => {
  await validateAcademicContext(
    input.branchId,
    input.academicYearId,
    input.classId,
    input.subjectId,
  );

  try {
    const item = toRecord(
      await prisma.classSubject.create({
        data: {
          academicYearId: input.academicYearId,
          classId: input.classId,
          subjectId: input.subjectId,
          role: input.role,
        },
        select,
      }),
    );

    await recordAuditEvent({
      ...context,
      action: "CLASS_SUBJECT_ASSIGNED",
      module: "academic-setup",
      branchId: input.branchId,
      entityType: "ClassSubject",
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

const updateClassSubject = async (
  id: string,
  branchId: string,
  input: UpdateClassSubjectInput,
  context: ClassSubjectAuditContext,
): Promise<ClassSubjectRecord> => {
  const before = await getForBranch(id, branchId);
  const item = toRecord(
    await prisma.classSubject.update({
      where: { id },
      data: { role: input.role },
      select,
    }),
  );

  await recordAuditEvent({
    ...context,
    action: "CLASS_SUBJECT_ROLE_UPDATED",
    module: "academic-setup",
    branchId,
    entityType: "ClassSubject",
    entityId: item.id,
    beforeData: snapshot(before),
    afterData: snapshot(item),
  });

  return item;
};

export { createClassSubject, getForBranch, listClassSubjects, updateClassSubject };
