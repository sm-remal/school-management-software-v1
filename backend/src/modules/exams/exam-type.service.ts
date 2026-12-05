import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type {
  AuditContext,
  CreateExamTypeInput,
  ExamTypeRecord,
  ExamTypeRepository,
  ExamTypeRow,
  UpdateExamTypeInput,
} from "./exam.interface";

// Exam types (Phase 7.1). Organization-wide types (branchId NULL: Tutorial,
// Half-yearly, Semester Final, Annual) come from the migration and are shared
// by every branch. A branch may add its own types. See docs/EXAMS.md.

const select = { id: true, branchId: true, name: true, code: true, status: true } as const;

const prismaExamTypeRepository: ExamTypeRepository = {
  async findMany(branchId) {
    return prisma.examType.findMany({
      where: { OR: [{ branchId: null }, { branchId }] },
      select,
      orderBy: [{ name: "asc" }],
    });
  },
  async findById(examTypeId) {
    return prisma.examType.findUnique({ where: { id: examTypeId }, select });
  },
  async findByCode(branchId, code) {
    return prisma.examType.findFirst({
      where: { code, OR: [{ branchId: null }, { branchId }] },
      select,
    });
  },
  async create(data) {
    return prisma.examType.create({ data, select });
  },
  async update(examTypeId, data) {
    return prisma.examType.update({ where: { id: examTypeId }, data, select });
  },
};

const toRecord = (row: ExamTypeRow): ExamTypeRecord => ({
  ...row,
  isGlobal: row.branchId === null,
});

// Organization-wide types first, then the branch's own; each group by name.
const byScopeThenName = (left: ExamTypeRow, right: ExamTypeRow): number =>
  Number(left.branchId !== null) - Number(right.branchId !== null) ||
  left.name.localeCompare(right.name);

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const notFound = () =>
  new AppError(404, "The requested exam type was not found", { code: "EXAM_TYPE_NOT_FOUND" });
const codeExists = () =>
  new AppError(409, "An exam type with this code already exists", {
    code: "EXAM_TYPE_CODE_EXISTS",
  });
const globalReadOnly = () =>
  new AppError(422, "Organization-wide exam types cannot be changed from a branch", {
    code: "EXAM_TYPE_GLOBAL",
  });

const snapshot = (row: ExamTypeRow) => ({ name: row.name, code: row.code, status: row.status });

type ExamTypeServiceOptions = Readonly<{
  repository?: ExamTypeRepository;
  audit?: AuditServiceOptions;
}>;

const createExamTypeService = (options: ExamTypeServiceOptions = {}) => {
  const repository = options.repository ?? prismaExamTypeRepository;

  const audit = (
    action: string,
    branchId: string,
    row: ExamTypeRow,
    context: AuditContext,
    data: { beforeData?: ReturnType<typeof snapshot>; afterData?: ReturnType<typeof snapshot> },
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "exams",
        branchId,
        entityType: "ExamType",
        entityId: row.id,
        ...data,
      },
      options.audit,
    );

  const listExamTypes = async (branchId: string): Promise<readonly ExamTypeRecord[]> =>
    [...(await repository.findMany(branchId))].sort(byScopeThenName).map(toRecord);

  const createExamType = async (
    branchId: string,
    input: CreateExamTypeInput,
    context: AuditContext,
  ): Promise<ExamTypeRecord> => {
    // A branch code may not repeat an organization-wide code either.
    if (await repository.findByCode(branchId, input.code)) {
      throw codeExists();
    }
    let row: ExamTypeRow;
    try {
      row = await repository.create({ branchId, name: input.name, code: input.code });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw codeExists();
      }
      throw error;
    }
    await audit("EXAM_TYPE_CREATED", branchId, row, context, { afterData: snapshot(row) });
    return toRecord(row);
  };

  const updateExamType = async (
    examTypeId: string,
    branchId: string,
    input: UpdateExamTypeInput,
    context: AuditContext,
  ): Promise<ExamTypeRecord> => {
    const before = await repository.findById(examTypeId);
    if (!before || (before.branchId !== null && before.branchId !== branchId)) {
      throw notFound();
    }
    if (before.branchId === null) {
      throw globalReadOnly();
    }
    const row = await repository.update(examTypeId, {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.status === undefined ? {} : { status: input.status }),
    });
    await audit("EXAM_TYPE_UPDATED", branchId, row, context, {
      beforeData: snapshot(before),
      afterData: snapshot(row),
    });
    return toRecord(row);
  };

  return { createExamType, listExamTypes, updateExamType };
};

const examTypeService = createExamTypeService();

export type { ExamTypeServiceOptions };
export { createExamTypeService, examTypeService, prismaExamTypeRepository };
