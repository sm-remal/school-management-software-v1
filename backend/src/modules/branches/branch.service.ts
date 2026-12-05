import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import { AppError } from "../../utility/AppError";
import type { BranchScope } from "../roles-permissions/branch-access.repository";
import type {
  BranchAuditContext,
  BranchListFilters,
  BranchRecord,
  BranchRepository,
  CreateBranchInput,
  UpdateBranchInput,
} from "./branch.interface";

const branchSelect = {
  id: true,
  organizationId: true,
  code: true,
  name: true,
  email: true,
  phone: true,
  address: true,
  city: true,
  isHeadOffice: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

const branchNotFoundError = (): AppError =>
  new AppError(404, "The requested branch was not found", { code: "BRANCH_NOT_FOUND" });

const duplicateBranchCodeError = (): AppError =>
  new AppError(409, "A branch with this code already exists", { code: "BRANCH_CODE_EXISTS" });

const organizationContextUnavailableError = (): AppError =>
  new AppError(409, "A single organization must be configured before branches can be created", {
    code: "ORGANIZATION_CONTEXT_UNAVAILABLE",
  });

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const toBranchRecord = (
  branch: Omit<BranchRecord, "status"> & { status: string },
): BranchRecord => ({
  ...branch,
  status: branch.status as BranchRecord["status"],
});

const toBranchUpdateData = (
  input: UpdateBranchInput | Readonly<{ status: "ACTIVE" | "INACTIVE" }>,
): Prisma.BranchUpdateInput => {
  if ("status" in input) {
    return { status: input.status };
  }

  return {
    ...(input.name === undefined ? {} : { name: input.name }),
    ...(input.email === undefined ? {} : { email: input.email }),
    ...(input.phone === undefined ? {} : { phone: input.phone }),
    ...(input.address === undefined ? {} : { address: input.address }),
    ...(input.city === undefined ? {} : { city: input.city }),
  };
};

const prismaBranchRepository: BranchRepository = {
  async findMany(scope, filters) {
    const branchIds = scope.kind === "all" ? undefined : scope.branchIds;
    const branches = await prisma.branch.findMany({
      where: {
        ...(branchIds === undefined ? {} : { id: { in: [...branchIds] } }),
        ...(filters.status === undefined ? {} : { status: filters.status }),
      },
      select: branchSelect,
      orderBy: [{ isHeadOffice: "desc" }, { name: "asc" }],
    });

    return branches.map(toBranchRecord);
  },
  async findById(branchId) {
    const branch = await prisma.branch.findUnique({
      where: { id: branchId },
      select: branchSelect,
    });
    return branch ? toBranchRecord(branch) : null;
  },
  async findByCode(code) {
    const branch = await prisma.branch.findUnique({ where: { code }, select: branchSelect });
    return branch ? toBranchRecord(branch) : null;
  },
  async findSingleOrganizationId() {
    const organizations = await prisma.organization.findMany({
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take: 2,
    });

    return organizations.length === 1 ? (organizations[0]?.id ?? null) : null;
  },
  async create(organizationId, input) {
    const branch = await prisma.branch.create({
      data: {
        organizationId,
        code: input.code,
        name: input.name,
        email: input.email ?? null,
        phone: input.phone ?? null,
        address: input.address ?? null,
        city: input.city ?? null,
        isHeadOffice: false,
      },
      select: branchSelect,
    });

    return toBranchRecord(branch);
  },
  async update(branchId, input) {
    const branch = await prisma.branch.update({
      where: { id: branchId },
      data: toBranchUpdateData(input),
      select: branchSelect,
    });

    return toBranchRecord(branch);
  },
};

const isWithinScope = (scope: BranchScope, branchId: string): boolean =>
  scope.kind === "all" || scope.branchIds.includes(branchId);

const auditSnapshot = (branch: BranchRecord) => ({
  code: branch.code,
  name: branch.name,
  email: branch.email,
  phone: branch.phone,
  address: branch.address,
  city: branch.city,
  isHeadOffice: branch.isHeadOffice,
  status: branch.status,
});

type BranchServiceOptions = Readonly<{
  repository?: BranchRepository;
  audit?: AuditServiceOptions;
}>;

const createBranchService = (options: BranchServiceOptions = {}) => {
  const repository = options.repository ?? prismaBranchRepository;

  const getBranch = async (branchId: string, scope: BranchScope): Promise<BranchRecord> => {
    const branch = await repository.findById(branchId);

    if (!branch || !isWithinScope(scope, branch.id)) {
      throw branchNotFoundError();
    }

    return branch;
  };

  const listBranches = (
    scope: BranchScope,
    filters: BranchListFilters,
  ): Promise<readonly BranchRecord[]> => repository.findMany(scope, filters);

  const createBranch = async (
    input: CreateBranchInput,
    auditContext: BranchAuditContext,
  ): Promise<BranchRecord> => {
    if (await repository.findByCode(input.code)) {
      throw duplicateBranchCodeError();
    }

    const organizationId = await repository.findSingleOrganizationId();
    if (!organizationId) {
      throw organizationContextUnavailableError();
    }

    let branch: BranchRecord;
    try {
      branch = await repository.create(organizationId, input);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw duplicateBranchCodeError();
      }

      throw error;
    }

    await recordAuditEvent(
      {
        ...auditContext,
        action: "BRANCH_CREATED",
        module: "branches",
        branchId: branch.id,
        entityType: "Branch",
        entityId: branch.id,
        afterData: auditSnapshot(branch),
      },
      options.audit,
    );

    return branch;
  };

  const updateBranch = async (
    branchId: string,
    input: UpdateBranchInput,
    auditContext: BranchAuditContext,
  ): Promise<BranchRecord> => {
    const before = await repository.findById(branchId);
    if (!before) {
      throw branchNotFoundError();
    }

    const branch = await repository.update(branchId, input);
    await recordAuditEvent(
      {
        ...auditContext,
        action: "BRANCH_UPDATED",
        module: "branches",
        branchId: branch.id,
        entityType: "Branch",
        entityId: branch.id,
        beforeData: auditSnapshot(before),
        afterData: auditSnapshot(branch),
      },
      options.audit,
    );

    return branch;
  };

  const setBranchStatus = async (
    branchId: string,
    status: "ACTIVE" | "INACTIVE",
    auditContext: BranchAuditContext,
  ): Promise<BranchRecord> => {
    const before = await repository.findById(branchId);
    if (!before) {
      throw branchNotFoundError();
    }

    const branch = await repository.update(branchId, { status });
    await recordAuditEvent(
      {
        ...auditContext,
        action: status === "ACTIVE" ? "BRANCH_ACTIVATED" : "BRANCH_DEACTIVATED",
        module: "branches",
        branchId: branch.id,
        entityType: "Branch",
        entityId: branch.id,
        beforeData: auditSnapshot(before),
        afterData: auditSnapshot(branch),
      },
      options.audit,
    );

    return branch;
  };

  return { createBranch, getBranch, listBranches, setBranchStatus, updateBranch };
};

const branchService = createBranchService();

export { branchService, createBranchService, prismaBranchRepository };
export type { BranchServiceOptions };
