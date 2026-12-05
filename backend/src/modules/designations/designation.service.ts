import { prisma } from "../../lib/prisma";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import { AppError } from "../../utility/AppError";
import type {
  CreateDesignationInput,
  DesignationAuditContext,
  DesignationListFilters,
  DesignationRecord,
  DesignationRepository,
  UpdateDesignationInput,
} from "./designation.interface";

const select = { id: true, branchId: true, name: true, status: true } as const;
const toRecord = (
  item: Omit<DesignationRecord, "branchId" | "status"> & {
    branchId: string | null;
    status: string;
  },
): DesignationRecord => {
  if (!item.branchId) throw new Error("Branch-owned designation is missing its branch");
  return { ...item, branchId: item.branchId, status: item.status as DesignationRecord["status"] };
};

const prismaDesignationRepository: DesignationRepository = {
  async findMany(branchId, filters) {
    return (
      await prisma.designation.findMany({
        where: { branchId, ...(filters.status ? { status: filters.status } : {}) },
        select,
        orderBy: { name: "asc" },
      })
    ).map(toRecord);
  },
  async findById(designationId) {
    const item = await prisma.designation.findUnique({ where: { id: designationId }, select });
    return item?.branchId ? toRecord(item) : null;
  },
  async findByBranchAndName(branchId, name) {
    const item = await prisma.designation.findFirst({
      where: { branchId, name: { equals: name, mode: "insensitive" } },
      select,
    });
    return item ? toRecord(item) : null;
  },
  async create(input) {
    return toRecord(await prisma.designation.create({ data: input, select }));
  },
  async update(designationId, input) {
    return toRecord(
      await prisma.designation.update({ where: { id: designationId }, data: input, select }),
    );
  },
  async setStatus(designationId, status) {
    return toRecord(
      await prisma.designation.update({ where: { id: designationId }, data: { status }, select }),
    );
  },
};

const notFound = () =>
  new AppError(404, "The requested designation was not found", { code: "DESIGNATION_NOT_FOUND" });
const duplicate = () =>
  new AppError(409, "A designation with this name already exists for this branch", {
    code: "DESIGNATION_NAME_EXISTS",
  });
type DesignationServiceOptions = Readonly<{
  repository?: DesignationRepository;
  audit?: AuditServiceOptions;
}>;

const createDesignationService = (options: DesignationServiceOptions = {}) => {
  const repository = options.repository ?? prismaDesignationRepository;
  const getForBranch = async (designationId: string, branchId: string) => {
    const item = await repository.findById(designationId);
    if (!item || item.branchId !== branchId) throw notFound();
    return item;
  };
  const ensureUniqueName = async (branchId: string, name: string, currentId?: string) => {
    const match = await repository.findByBranchAndName(branchId, name);
    if (match && match.id !== currentId) throw duplicate();
  };
  const createDesignation = async (
    input: CreateDesignationInput,
    context: DesignationAuditContext,
  ) => {
    await ensureUniqueName(input.branchId, input.name);
    const item = await repository.create(input);
    await recordAuditEvent(
      {
        ...context,
        action: "DESIGNATION_CREATED",
        module: "employees",
        branchId: item.branchId,
        entityType: "Designation",
        entityId: item.id,
        afterData: item,
      },
      options.audit,
    );
    return item;
  };
  const updateDesignation = async (
    designationId: string,
    branchId: string,
    input: UpdateDesignationInput,
    context: DesignationAuditContext,
  ) => {
    const before = await getForBranch(designationId, branchId);
    await ensureUniqueName(branchId, input.name, designationId);
    const item = await repository.update(designationId, input);
    await recordAuditEvent(
      {
        ...context,
        action: "DESIGNATION_UPDATED",
        module: "employees",
        branchId,
        entityType: "Designation",
        entityId: item.id,
        beforeData: before,
        afterData: item,
      },
      options.audit,
    );
    return item;
  };
  const setDesignationStatus = async (
    designationId: string,
    branchId: string,
    status: "ACTIVE" | "INACTIVE",
    context: DesignationAuditContext,
  ) => {
    const before = await getForBranch(designationId, branchId);
    const item = await repository.setStatus(designationId, status);
    await recordAuditEvent(
      {
        ...context,
        action: status === "ACTIVE" ? "DESIGNATION_ACTIVATED" : "DESIGNATION_DEACTIVATED",
        module: "employees",
        branchId,
        entityType: "Designation",
        entityId: item.id,
        beforeData: before,
        afterData: item,
      },
      options.audit,
    );
    return item;
  };
  return {
    createDesignation,
    getForBranch,
    listDesignations: (branchId: string, filters: DesignationListFilters) =>
      repository.findMany(branchId, filters),
    setDesignationStatus,
    updateDesignation,
  };
};

const designationService = createDesignationService();
export { createDesignationService, designationService, prismaDesignationRepository };
export type { DesignationServiceOptions };
