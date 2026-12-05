import { type DayOfWeek, Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent } from "../../utility/auditLog";
import type {
  CreateShiftInput,
  ShiftAuditContext,
  ShiftDay,
  ShiftRecord,
  ShiftStatus,
  UpdateShiftInput,
} from "./shift.interface";

const select = {
  id: true,
  branchId: true,
  name: true,
  code: true,
  workingDays: true,
  offDays: true,
  startTime: true,
  endTime: true,
  lateAfter: true,
  earlyLeaveBefore: true,
  status: true,
} as const;

const notFound = () =>
  new AppError(404, "The requested shift was not found", { code: "SHIFT_NOT_FOUND" });
const duplicate = () =>
  new AppError(409, "A shift with this code already exists for this branch", {
    code: "SHIFT_CODE_EXISTS",
  });

const toRecord = (
  item: Omit<ShiftRecord, "status" | "workingDays" | "offDays"> & {
    status: string;
    workingDays: DayOfWeek[];
    offDays: DayOfWeek[];
  },
): ShiftRecord => ({
  ...item,
  workingDays: item.workingDays as ShiftDay[],
  offDays: item.offDays as ShiftDay[],
  status: item.status as ShiftStatus,
});

const snapshot = (item: ShiftRecord) => ({
  name: item.name,
  code: item.code,
  workingDays: item.workingDays,
  offDays: item.offDays,
  startTime: item.startTime,
  endTime: item.endTime,
  lateAfter: item.lateAfter,
  earlyLeaveBefore: item.earlyLeaveBefore,
  status: item.status,
});

const isUnique = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const getForBranch = async (id: string, branchId: string): Promise<ShiftRecord> => {
  const item = await prisma.shift.findUnique({ where: { id }, select });
  if (!item || item.branchId !== branchId) throw notFound();
  return toRecord(item);
};

const listShifts = async (
  branchId: string,
  status?: ShiftStatus,
): Promise<readonly ShiftRecord[]> => {
  const items = await prisma.shift.findMany({
    where: { branchId, ...(status ? { status } : {}) },
    select,
    orderBy: [{ name: "asc" }, { code: "asc" }],
  });
  return items.map(toRecord);
};

const createShift = async (
  input: CreateShiftInput,
  context: ShiftAuditContext,
): Promise<ShiftRecord> => {
  try {
    const item = toRecord(
      await prisma.shift.create({
        data: {
          branchId: input.branchId,
          name: input.name,
          code: input.code,
          workingDays: [...input.workingDays] as DayOfWeek[],
          offDays: [...input.offDays] as DayOfWeek[],
          ...(input.startTime === undefined ? {} : { startTime: input.startTime }),
          ...(input.endTime === undefined ? {} : { endTime: input.endTime }),
          ...(input.lateAfter === undefined ? {} : { lateAfter: input.lateAfter }),
          ...(input.earlyLeaveBefore === undefined
            ? {}
            : { earlyLeaveBefore: input.earlyLeaveBefore }),
        },
        select,
      }),
    );
    await recordAuditEvent({
      ...context,
      action: "SHIFT_CREATED",
      module: "academic-setup",
      branchId: item.branchId,
      entityType: "Shift",
      entityId: item.id,
      afterData: snapshot(item),
    });
    return item;
  } catch (error) {
    if (isUnique(error)) throw duplicate();
    throw error;
  }
};

const updateShift = async (
  id: string,
  branchId: string,
  input: UpdateShiftInput,
  context: ShiftAuditContext,
): Promise<ShiftRecord> => {
  const before = await getForBranch(id, branchId);
  try {
    const item = toRecord(
      await prisma.shift.update({
        where: { id },
        data: {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.code === undefined ? {} : { code: input.code }),
          ...(input.workingDays === undefined
            ? {}
            : { workingDays: [...input.workingDays] as DayOfWeek[] }),
          ...(input.offDays === undefined ? {} : { offDays: [...input.offDays] as DayOfWeek[] }),
          ...(input.startTime === undefined ? {} : { startTime: input.startTime }),
          ...(input.endTime === undefined ? {} : { endTime: input.endTime }),
          ...(input.lateAfter === undefined ? {} : { lateAfter: input.lateAfter }),
          ...(input.earlyLeaveBefore === undefined
            ? {}
            : { earlyLeaveBefore: input.earlyLeaveBefore }),
        },
        select,
      }),
    );
    await recordAuditEvent({
      ...context,
      action: "SHIFT_UPDATED",
      module: "academic-setup",
      branchId,
      entityType: "Shift",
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

const setShiftStatus = async (
  id: string,
  branchId: string,
  status: "ACTIVE" | "INACTIVE",
  context: ShiftAuditContext,
): Promise<ShiftRecord> => {
  const before = await getForBranch(id, branchId);
  const item = toRecord(await prisma.shift.update({ where: { id }, data: { status }, select }));
  await recordAuditEvent({
    ...context,
    action: status === "ACTIVE" ? "SHIFT_ACTIVATED" : "SHIFT_DEACTIVATED",
    module: "academic-setup",
    branchId,
    entityType: "Shift",
    entityId: id,
    beforeData: snapshot(before),
    afterData: snapshot(item),
  });
  return item;
};

export { createShift, getForBranch, listShifts, setShiftStatus, updateShift };
