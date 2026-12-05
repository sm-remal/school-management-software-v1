type DesignationStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type DesignationRecord = Readonly<{
  id: string;
  branchId: string;
  name: string;
  status: DesignationStatus;
}>;

type DesignationListFilters = Readonly<{ status?: DesignationStatus | undefined }>;
type CreateDesignationInput = Readonly<{ branchId: string; name: string }>;
type UpdateDesignationInput = Readonly<{ name: string }>;
type DesignationAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type DesignationRepository = Readonly<{
  findMany: (
    branchId: string,
    filters: DesignationListFilters,
  ) => Promise<readonly DesignationRecord[]>;
  findById: (designationId: string) => Promise<DesignationRecord | null>;
  findByBranchAndName: (branchId: string, name: string) => Promise<DesignationRecord | null>;
  create: (input: CreateDesignationInput) => Promise<DesignationRecord>;
  update: (designationId: string, input: UpdateDesignationInput) => Promise<DesignationRecord>;
  setStatus: (designationId: string, status: "ACTIVE" | "INACTIVE") => Promise<DesignationRecord>;
}>;

export type {
  CreateDesignationInput,
  DesignationAuditContext,
  DesignationListFilters,
  DesignationRecord,
  DesignationRepository,
  DesignationStatus,
  UpdateDesignationInput,
};
