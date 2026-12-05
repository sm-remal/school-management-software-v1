type AcademicYearStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type AcademicYearRecord = Readonly<{
  id: string;
  branchId: string;
  name: string;
  startDate: Date;
  endDate: Date;
  isCurrent: boolean;
  status: AcademicYearStatus;
}>;

type AcademicYearListFilters = Readonly<{
  status?: AcademicYearStatus | undefined;
}>;

type CreateAcademicYearInput = Readonly<{
  branchId: string;
  name: string;
  startDate: Date;
  endDate: Date;
  isCurrent: boolean;
}>;

type UpdateAcademicYearInput = Readonly<{
  name?: string | undefined;
  startDate?: Date | undefined;
  endDate?: Date | undefined;
}>;

type AcademicYearAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type AcademicYearRepository = Readonly<{
  findMany(
    branchId: string,
    filters: AcademicYearListFilters,
  ): Promise<readonly AcademicYearRecord[]>;
  findById(academicYearId: string): Promise<AcademicYearRecord | null>;
  findByBranchAndName(branchId: string, name: string): Promise<AcademicYearRecord | null>;
  create(input: CreateAcademicYearInput): Promise<AcademicYearRecord>;
  update(academicYearId: string, input: UpdateAcademicYearInput): Promise<AcademicYearRecord>;
  activate(academicYearId: string): Promise<AcademicYearRecord>;
  deactivate(academicYearId: string): Promise<AcademicYearRecord>;
  setCurrent(academicYearId: string, branchId: string): Promise<AcademicYearRecord>;
}>;

export type {
  AcademicYearAuditContext,
  AcademicYearListFilters,
  AcademicYearRecord,
  AcademicYearRepository,
  AcademicYearStatus,
  CreateAcademicYearInput,
  UpdateAcademicYearInput,
};
