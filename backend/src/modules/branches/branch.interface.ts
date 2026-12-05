import type { BranchScope } from "../roles-permissions/branch-access.repository";

type BranchStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type BranchRecord = Readonly<{
  id: string;
  organizationId: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  isHeadOffice: boolean;
  status: BranchStatus;
  createdAt: Date;
  updatedAt: Date;
}>;

type BranchListFilters = Readonly<{
  status?: BranchStatus | undefined;
}>;

type CreateBranchInput = Readonly<{
  code: string;
  name: string;
  email?: string | null | undefined;
  phone?: string | null | undefined;
  address?: string | null | undefined;
  city?: string | null | undefined;
}>;

type UpdateBranchInput = Readonly<{
  name?: string | undefined;
  email?: string | null | undefined;
  phone?: string | null | undefined;
  address?: string | null | undefined;
  city?: string | null | undefined;
}>;

type BranchAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type BranchRepository = Readonly<{
  findMany(scope: BranchScope, filters: BranchListFilters): Promise<readonly BranchRecord[]>;
  findById(branchId: string): Promise<BranchRecord | null>;
  findByCode(code: string): Promise<BranchRecord | null>;
  findSingleOrganizationId(): Promise<string | null>;
  create(organizationId: string, input: CreateBranchInput): Promise<BranchRecord>;
  update(
    branchId: string,
    input: UpdateBranchInput | Readonly<{ status: "ACTIVE" | "INACTIVE" }>,
  ): Promise<BranchRecord>;
}>;

export type {
  BranchAuditContext,
  BranchListFilters,
  BranchRecord,
  BranchRepository,
  BranchStatus,
  CreateBranchInput,
  UpdateBranchInput,
};
