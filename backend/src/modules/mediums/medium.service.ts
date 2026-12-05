import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent } from "../../utility/auditLog";
import type {
  MediumAuditContext,
  MediumInput,
  MediumRecord,
  MediumStatus,
} from "./medium.interface";

const select = { id: true, name: true, code: true, status: true } as const;
const notFound = () =>
  new AppError(404, "The requested medium was not found", { code: "MEDIUM_NOT_FOUND" });
const duplicate = () =>
  new AppError(409, "A medium with this code already exists", { code: "MEDIUM_CODE_EXISTS" });
const toRecord = (item: Omit<MediumRecord, "status"> & { status: string }): MediumRecord => ({
  ...item,
  status: item.status as MediumStatus,
});
const isUnique = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
const get = async (id: string) => {
  const item = await prisma.medium.findUnique({ where: { id }, select });
  if (!item) throw notFound();
  return toRecord(item);
};
const listMediums = async (status?: MediumStatus) =>
  (
    await prisma.medium.findMany({
      where: status ? { status } : {},
      select,
      orderBy: [{ name: "asc" }],
    })
  ).map(toRecord);
const createMedium = async (input: MediumInput, context: MediumAuditContext) => {
  try {
    const item = toRecord(await prisma.medium.create({ data: input, select }));
    await recordAuditEvent({
      ...context,
      action: "MEDIUM_CREATED",
      module: "academic-setup",
      branchId: null,
      entityType: "Medium",
      entityId: item.id,
      afterData: item,
    });
    return item;
  } catch (error) {
    if (isUnique(error)) throw duplicate();
    throw error;
  }
};
const updateMedium = async (
  id: string,
  input: { name?: string | undefined; code?: string | undefined },
  context: MediumAuditContext,
) => {
  const before = await get(id);
  try {
    const item = toRecord(
      await prisma.medium.update({
        where: { id },
        data: {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.code === undefined ? {} : { code: input.code }),
        },
        select,
      }),
    );
    await recordAuditEvent({
      ...context,
      action: "MEDIUM_UPDATED",
      module: "academic-setup",
      branchId: null,
      entityType: "Medium",
      entityId: id,
      beforeData: before,
      afterData: item,
    });
    return item;
  } catch (error) {
    if (isUnique(error)) throw duplicate();
    throw error;
  }
};
const setMediumStatus = async (
  id: string,
  status: "ACTIVE" | "INACTIVE",
  context: MediumAuditContext,
) => {
  const before = await get(id);
  const item = toRecord(await prisma.medium.update({ where: { id }, data: { status }, select }));
  await recordAuditEvent({
    ...context,
    action: status === "ACTIVE" ? "MEDIUM_ACTIVATED" : "MEDIUM_DEACTIVATED",
    module: "academic-setup",
    branchId: null,
    entityType: "Medium",
    entityId: id,
    beforeData: before,
    afterData: item,
  });
  return item;
};
export { createMedium, get, listMediums, setMediumStatus, updateMedium };
