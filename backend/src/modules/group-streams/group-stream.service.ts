import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent } from "../../utility/auditLog";
import type {
  GroupStreamAuditContext,
  GroupStreamInput,
  GroupStreamRecord,
  GroupStreamStatus,
  UpdateGroupStreamInput,
} from "./group-stream.interface";

const select = {
  id: true,
  name: true,
  code: true,
  description: true,
  status: true,
} as const;

const notFound = () =>
  new AppError(404, "The requested group or stream was not found", {
    code: "GROUP_STREAM_NOT_FOUND",
  });

const duplicate = () =>
  new AppError(409, "A group or stream with this code already exists", {
    code: "GROUP_STREAM_CODE_EXISTS",
  });

const toRecord = (
  item: Omit<GroupStreamRecord, "status"> & { status: string },
): GroupStreamRecord => ({
  ...item,
  status: item.status as GroupStreamStatus,
});

const snapshot = (item: GroupStreamRecord) => ({
  name: item.name,
  code: item.code,
  description: item.description,
  status: item.status,
});

const isUnique = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const get = async (id: string): Promise<GroupStreamRecord> => {
  const item = await prisma.groupStream.findUnique({ where: { id }, select });

  if (!item) {
    throw notFound();
  }

  return toRecord(item);
};

const listGroupStreams = async (
  status?: GroupStreamStatus,
): Promise<readonly GroupStreamRecord[]> => {
  const items = await prisma.groupStream.findMany({
    where: status ? { status } : {},
    select,
    orderBy: [{ name: "asc" }, { code: "asc" }],
  });

  return items.map(toRecord);
};

const createGroupStream = async (
  input: GroupStreamInput,
  context: GroupStreamAuditContext,
): Promise<GroupStreamRecord> => {
  try {
    const item = toRecord(
      await prisma.groupStream.create({
        data: {
          name: input.name,
          code: input.code,
          ...(input.description === undefined ? {} : { description: input.description }),
        },
        select,
      }),
    );

    await recordAuditEvent({
      ...context,
      action: "GROUP_STREAM_CREATED",
      module: "academic-setup",
      branchId: null,
      entityType: "GroupStream",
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

const updateGroupStream = async (
  id: string,
  input: UpdateGroupStreamInput,
  context: GroupStreamAuditContext,
): Promise<GroupStreamRecord> => {
  const before = await get(id);

  try {
    const item = toRecord(
      await prisma.groupStream.update({
        where: { id },
        data: {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.code === undefined ? {} : { code: input.code }),
          ...(input.description === undefined ? {} : { description: input.description }),
        },
        select,
      }),
    );

    await recordAuditEvent({
      ...context,
      action: "GROUP_STREAM_UPDATED",
      module: "academic-setup",
      branchId: null,
      entityType: "GroupStream",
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

const setGroupStreamStatus = async (
  id: string,
  status: "ACTIVE" | "INACTIVE",
  context: GroupStreamAuditContext,
): Promise<GroupStreamRecord> => {
  const before = await get(id);
  const item = toRecord(
    await prisma.groupStream.update({ where: { id }, data: { status }, select }),
  );

  await recordAuditEvent({
    ...context,
    action: status === "ACTIVE" ? "GROUP_STREAM_ACTIVATED" : "GROUP_STREAM_DEACTIVATED",
    module: "academic-setup",
    branchId: null,
    entityType: "GroupStream",
    entityId: id,
    beforeData: snapshot(before),
    afterData: snapshot(item),
  });

  return item;
};

export { createGroupStream, get, listGroupStreams, setGroupStreamStatus, updateGroupStream };
