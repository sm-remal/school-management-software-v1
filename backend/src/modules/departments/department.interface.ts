type DepartmentStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type DepartmentRecord = Readonly<{
  id: string;
  branchId: string;
  name: string;
  status: DepartmentStatus;
}>;

type DepartmentListFilters = Readonly<{ status?: DepartmentStatus | undefined }>;
type CreateDepartmentInput = Readonly<{ branchId: string; name: string }>;
type UpdateDepartmentInput = Readonly<{ name: string }>;
type DepartmentAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type DepartmentRepository = Readonly<{
  findMany: (
    branchId: string,
    filters: DepartmentListFilters,
  ) => Promise<readonly DepartmentRecord[]>;
  findById: (departmentId: string) => Promise<DepartmentRecord | null>;
  findByBranchAndName: (branchId: string, name: string) => Promise<DepartmentRecord | null>;
  create: (input: CreateDepartmentInput) => Promise<DepartmentRecord>;
  update: (departmentId: string, input: UpdateDepartmentInput) => Promise<DepartmentRecord>;
  setStatus: (departmentId: string, status: "ACTIVE" | "INACTIVE") => Promise<DepartmentRecord>;
}>;

export type {
  CreateDepartmentInput,
  DepartmentAuditContext,
  DepartmentListFilters,
  DepartmentRecord,
  DepartmentRepository,
  DepartmentStatus,
  UpdateDepartmentInput,
};
