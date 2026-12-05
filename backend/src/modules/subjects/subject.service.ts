import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent } from "../../utility/auditLog";
import type {
  CreateSubjectInput,
  SubjectAuditContext,
  SubjectRecord,
  SubjectStatus,
  UpdateSubjectInput,
} from "./subject.interface";

const select = {
  id: true,
  branchId: true,
  name: true,
  code: true,
  abbreviation: true,
  description: true,
  isHifz: true,
  status: true,
} as const;

const notFound = () =>
  new AppError(404, "The requested subject was not found", {
    code: "SUBJECT_NOT_FOUND",
  });

const duplicateCode = () =>
  new AppError(409, "A subject with this code already exists for this branch", {
    code: "SUBJECT_CODE_EXISTS",
  });

const toRecord = (item: Omit<SubjectRecord, "status"> & { status: string }): SubjectRecord => ({
  ...item,
  status: item.status as SubjectStatus,
});

const snapshot = (item: SubjectRecord) => ({
  name: item.name,
  code: item.code,
  abbreviation: item.abbreviation,
  description: item.description,
  isHifz: item.isHifz,
  status: item.status,
});

const isUnique = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const getForBranch = async (id: string, branchId: string): Promise<SubjectRecord> => {
  const item = await prisma.subject.findUnique({ where: { id }, select });

  if (!item || item.branchId !== branchId) {
    throw notFound();
  }

  return toRecord(item);
};

const listSubjects = async (
  branchId: string,
  status?: SubjectStatus,
): Promise<readonly SubjectRecord[]> => {
  const items = await prisma.subject.findMany({
    where: { branchId, ...(status ? { status } : {}) },
    select,
    orderBy: [{ name: "asc" }, { code: "asc" }],
  });

  return items.map(toRecord);
};

const createSubject = async (
  input: CreateSubjectInput,
  context: SubjectAuditContext,
): Promise<SubjectRecord> => {
  try {
    const item = toRecord(
      await prisma.subject.create({
        data: {
          branchId: input.branchId,
          name: input.name,
          code: input.code,
          isHifz: input.isHifz,
          ...(input.abbreviation === undefined ? {} : { abbreviation: input.abbreviation }),
          ...(input.description === undefined ? {} : { description: input.description }),
        },
        select,
      }),
    );

    await recordAuditEvent({
      ...context,
      action: "SUBJECT_CREATED",
      module: "academic-setup",
      branchId: item.branchId,
      entityType: "Subject",
      entityId: item.id,
      afterData: snapshot(item),
    });

    return item;
  } catch (error) {
    if (isUnique(error)) {
      throw duplicateCode();
    }

    throw error;
  }
};

const updateSubject = async (
  id: string,
  branchId: string,
  input: UpdateSubjectInput,
  context: SubjectAuditContext,
): Promise<SubjectRecord> => {
  const before = await getForBranch(id, branchId);

  try {
    const item = toRecord(
      await prisma.subject.update({
        where: { id },
        data: {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.code === undefined ? {} : { code: input.code }),
          ...(input.abbreviation === undefined ? {} : { abbreviation: input.abbreviation }),
          ...(input.description === undefined ? {} : { description: input.description }),
          ...(input.isHifz === undefined ? {} : { isHifz: input.isHifz }),
        },
        select,
      }),
    );

    await recordAuditEvent({
      ...context,
      action: "SUBJECT_UPDATED",
      module: "academic-setup",
      branchId,
      entityType: "Subject",
      entityId: id,
      beforeData: snapshot(before),
      afterData: snapshot(item),
    });

    return item;
  } catch (error) {
    if (isUnique(error)) {
      throw duplicateCode();
    }

    throw error;
  }
};

const setSubjectStatus = async (
  id: string,
  branchId: string,
  status: "ACTIVE" | "INACTIVE",
  context: SubjectAuditContext,
): Promise<SubjectRecord> => {
  const before = await getForBranch(id, branchId);
  const item = toRecord(await prisma.subject.update({ where: { id }, data: { status }, select }));

  await recordAuditEvent({
    ...context,
    action: status === "ACTIVE" ? "SUBJECT_ACTIVATED" : "SUBJECT_DEACTIVATED",
    module: "academic-setup",
    branchId,
    entityType: "Subject",
    entityId: id,
    beforeData: snapshot(before),
    afterData: snapshot(item),
  });

  return item;
};

export { createSubject, getForBranch, listSubjects, setSubjectStatus, updateSubject };
