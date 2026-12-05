type ClassStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";
type ClassRecord = Readonly<{
  id: string;
  branchId: string;
  name: string;
  code: string | null;
  displayOrder: number;
  status: ClassStatus;
}>;
type CreateClassInput = Readonly<{
  branchId: string;
  name: string;
  code?: string | null | undefined;
  displayOrder: number;
}>;
type UpdateClassInput = Readonly<{
  name?: string | undefined;
  code?: string | null | undefined;
  displayOrder?: number | undefined;
}>;
type ClassAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;
export type { ClassAuditContext, ClassRecord, ClassStatus, CreateClassInput, UpdateClassInput };
