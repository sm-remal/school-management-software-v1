type SubjectStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type SubjectRecord = Readonly<{
  id: string;
  branchId: string;
  name: string;
  code: string;
  abbreviation: string | null;
  description: string | null;
  isHifz: boolean;
  status: SubjectStatus;
}>;

type CreateSubjectInput = Readonly<{
  branchId: string;
  name: string;
  code: string;
  abbreviation?: string | null | undefined;
  description?: string | null | undefined;
  isHifz: boolean;
}>;

type UpdateSubjectInput = Readonly<{
  name?: string | undefined;
  code?: string | undefined;
  abbreviation?: string | null | undefined;
  description?: string | null | undefined;
  isHifz?: boolean | undefined;
}>;

type SubjectAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type {
  CreateSubjectInput,
  SubjectAuditContext,
  SubjectRecord,
  SubjectStatus,
  UpdateSubjectInput,
};
