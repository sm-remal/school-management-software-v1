type SubjectRole = "COMPULSORY" | "OPTIONAL" | "FOURTH";

type ClassSubjectRecord = Readonly<{
  id: string;
  classId: string;
  subjectId: string;
  academicYearId: string;
  role: SubjectRole;
  subject: Readonly<{
    id: string;
    name: string;
    code: string;
    isHifz: boolean;
  }>;
}>;

type CreateClassSubjectInput = Readonly<{
  branchId: string;
  classId: string;
  subjectId: string;
  academicYearId: string;
  role: SubjectRole;
}>;

type UpdateClassSubjectInput = Readonly<{
  role: SubjectRole;
}>;

type ClassSubjectAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type {
  ClassSubjectAuditContext,
  ClassSubjectRecord,
  CreateClassSubjectInput,
  SubjectRole,
  UpdateClassSubjectInput,
};
