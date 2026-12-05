import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent } from "../../utility/auditLog";
import type {
  ClassAuditContext,
  ClassRecord,
  CreateClassInput,
  UpdateClassInput,
} from "./class.interface";
const select = {
  id: true,
  branchId: true,
  name: true,
  code: true,
  displayOrder: true,
  status: true,
} as const;
const notFound = () =>
  new AppError(404, "The requested class was not found", { code: "CLASS_NOT_FOUND" });
const duplicate = () =>
  new AppError(409, "A class with this name already exists for this branch", {
    code: "CLASS_NAME_EXISTS",
  });
const toRecord = (item: Omit<ClassRecord, "status"> & { status: string }): ClassRecord => ({
  ...item,
  status: item.status as ClassRecord["status"],
});
const snapshot = (item: ClassRecord) => ({
  name: item.name,
  code: item.code,
  displayOrder: item.displayOrder,
  status: item.status,
});
const isUnique = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
const getForBranch = async (id: string, branchId: string) => {
  const item = await prisma.class.findUnique({ where: { id }, select });
  if (!item || item.branchId !== branchId) throw notFound();
  return toRecord(item);
};
const listClasses = async (branchId: string, status?: ClassRecord["status"]) =>
  (
    await prisma.class.findMany({
      where: { branchId, ...(status ? { status } : {}) },
      select,
      orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
    })
  ).map(toRecord);
const createClass = async (input: CreateClassInput, context: ClassAuditContext) => {
  try {
    const item = toRecord(
      await prisma.class.create({
        data: {
          branchId: input.branchId,
          name: input.name,
          displayOrder: input.displayOrder,
          ...(input.code === undefined ? {} : { code: input.code }),
        },
        select,
      }),
    );
    await recordAuditEvent({
      ...context,
      action: "CLASS_CREATED",
      module: "academic-setup",
      branchId: item.branchId,
      entityType: "Class",
      entityId: item.id,
      afterData: snapshot(item),
    });
    return item;
  } catch (error) {
    if (isUnique(error)) throw duplicate();
    throw error;
  }
};
const updateClass = async (
  id: string,
  branchId: string,
  input: UpdateClassInput,
  context: ClassAuditContext,
) => {
  const before = await getForBranch(id, branchId);
  try {
    const item = toRecord(
      await prisma.class.update({
        where: { id },
        data: {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.code === undefined ? {} : { code: input.code }),
          ...(input.displayOrder === undefined ? {} : { displayOrder: input.displayOrder }),
        },
        select,
      }),
    );
    await recordAuditEvent({
      ...context,
      action: "CLASS_UPDATED",
      module: "academic-setup",
      branchId,
      entityType: "Class",
      entityId: id,
      beforeData: snapshot(before),
      afterData: snapshot(item),
    });
    return item;
  } catch (error) {
    if (isUnique(error)) throw duplicate();
    throw error;
  }
};
const setClassStatus = async (
  id: string,
  branchId: string,
  status: "ACTIVE" | "INACTIVE",
  context: ClassAuditContext,
) => {
  const before = await getForBranch(id, branchId);
  const item = toRecord(await prisma.class.update({ where: { id }, data: { status }, select }));
  await recordAuditEvent({
    ...context,
    action: status === "ACTIVE" ? "CLASS_ACTIVATED" : "CLASS_DEACTIVATED",
    module: "academic-setup",
    branchId,
    entityType: "Class",
    entityId: id,
    beforeData: snapshot(before),
    afterData: snapshot(item),
  });
  return item;
};
export { createClass, getForBranch, listClasses, setClassStatus, updateClass };
