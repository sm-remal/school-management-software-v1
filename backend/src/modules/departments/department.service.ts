import { prisma } from "../../lib/prisma";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import { AppError } from "../../utility/AppError";
import type {
  CreateDepartmentInput,
  DepartmentAuditContext,
  DepartmentListFilters,
  DepartmentRecord,
  DepartmentRepository,
  UpdateDepartmentInput,
} from "./department.interface";

const select = { id: true, branchId: true, name: true, status: true } as const;
const toRecord = (
  item: Omit<DepartmentRecord, "branchId" | "status"> & { branchId: string | null; status: string },
): DepartmentRecord => {
  if (!item.branchId) throw new Error("Branch-owned department is missing its branch");
  return { ...item, branchId: item.branchId, status: item.status as DepartmentRecord["status"] };
};

const prismaDepartmentRepository: DepartmentRepository = {
  async findMany(branchId, filters) {
    return (
      await prisma.department.findMany({
        where: { branchId, ...(filters.status ? { status: filters.status } : {}) },
        select,
        orderBy: { name: "asc" },
      })
    ).map(toRecord);
  },
  async findById(departmentId) {
    const item = await prisma.department.findUnique({ where: { id: departmentId }, select });
    return item?.branchId ? toRecord(item) : null;
  },
  async findByBranchAndName(branchId, name) {
    const item = await prisma.department.findFirst({
      where: { branchId, name: { equals: name, mode: "insensitive" } },
      select,
    });
    return item ? toRecord(item) : null;
  },
  async create(input) {
    return toRecord(await prisma.department.create({ data: input, select }));
  },
  async update(departmentId, input) {
    return toRecord(
      await prisma.department.update({ where: { id: departmentId }, data: input, select }),
    );
  },
  async setStatus(departmentId, status) {
    return toRecord(
      await prisma.department.update({ where: { id: departmentId }, data: { status }, select }),
    );
  },
};

const notFound = () =>
  new AppError(404, "The requested department was not found", { code: "DEPARTMENT_NOT_FOUND" });
const duplicate = () =>
  new AppError(409, "A department with this name already exists for this branch", {
    code: "DEPARTMENT_NAME_EXISTS",
  });
type DepartmentServiceOptions = Readonly<{
  repository?: DepartmentRepository;
  audit?: AuditServiceOptions;
}>;

const createDepartmentService = (options: DepartmentServiceOptions = {}) => {
  const repository = options.repository ?? prismaDepartmentRepository;
  const getForBranch = async (departmentId: string, branchId: string) => {
    const item = await repository.findById(departmentId);
    if (!item || item.branchId !== branchId) throw notFound();
    return item;
  };
  const ensureUniqueName = async (branchId: string, name: string, currentId?: string) => {
    const match = await repository.findByBranchAndName(branchId, name);
    if (match && match.id !== currentId) throw duplicate();
  };
  const createDepartment = async (
    input: CreateDepartmentInput,
    context: DepartmentAuditContext,
  ) => {
    await ensureUniqueName(input.branchId, input.name);
    const item = await repository.create(input);
    await recordAuditEvent(
      {
        ...context,
        action: "DEPARTMENT_CREATED",
        module: "employees",
        branchId: item.branchId,
        entityType: "Department",
        entityId: item.id,
        afterData: item,
      },
      options.audit,
    );
    return item;
  };
  const updateDepartment = async (
    departmentId: string,
    branchId: string,
    input: UpdateDepartmentInput,
    context: DepartmentAuditContext,
  ) => {
    const before = await getForBranch(departmentId, branchId);
    await ensureUniqueName(branchId, input.name, departmentId);
    const item = await repository.update(departmentId, input);
    await recordAuditEvent(
      {
        ...context,
        action: "DEPARTMENT_UPDATED",
        module: "employees",
        branchId,
        entityType: "Department",
        entityId: item.id,
        beforeData: before,
        afterData: item,
      },
      options.audit,
    );
    return item;
  };
  const setDepartmentStatus = async (
    departmentId: string,
    branchId: string,
    status: "ACTIVE" | "INACTIVE",
    context: DepartmentAuditContext,
  ) => {
    const before = await getForBranch(departmentId, branchId);
    const item = await repository.setStatus(departmentId, status);
    await recordAuditEvent(
      {
        ...context,
        action: status === "ACTIVE" ? "DEPARTMENT_ACTIVATED" : "DEPARTMENT_DEACTIVATED",
        module: "employees",
        branchId,
        entityType: "Department",
        entityId: item.id,
        beforeData: before,
        afterData: item,
      },
      options.audit,
    );
    return item;
  };
  return {
    createDepartment,
    getForBranch,
    listDepartments: (branchId: string, filters: DepartmentListFilters) =>
      repository.findMany(branchId, filters),
    setDepartmentStatus,
    updateDepartment,
  };
};

const departmentService = createDepartmentService();
export { createDepartmentService, departmentService, prismaDepartmentRepository };
export type { DepartmentServiceOptions };
