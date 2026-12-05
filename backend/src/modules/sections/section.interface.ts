type SectionStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type SectionRecord = Readonly<{
  id: string;
  branchId: string;
  classId: string;
  academicYearId: string;
  name: string;
  code: string | null;
  capacity: number | null;
  status: SectionStatus;
  classTeacher: SectionClassTeacher | null;
}>;

type SectionClassTeacher = Readonly<{
  id: string;
  employeeNo: string;
  fullName: string;
  status: string;
}>;

type ClassTeacherSection = Readonly<{
  branchId: string;
  status: string;
  academicYearStatus: string;
  classTeacherId: string | null;
}>;

type ClassTeacherCandidate = Readonly<{
  branchId: string;
  status: string;
  employeeType: string;
}>;

type SectionClassTeacherRepository = Readonly<{
  findSection(sectionId: string): Promise<ClassTeacherSection | null>;
  findEmployee(employeeId: string): Promise<ClassTeacherCandidate | null>;
  findRecord(sectionId: string): Promise<SectionRecord>;
  setClassTeacher(sectionId: string, employeeId: string | null): Promise<SectionRecord>;
}>;

type CreateSectionInput = Readonly<{
  branchId: string;
  classId: string;
  academicYearId: string;
  name: string;
  code?: string | null | undefined;
  capacity?: number | null | undefined;
}>;

type UpdateSectionInput = Readonly<{
  name?: string | undefined;
  code?: string | null | undefined;
  capacity?: number | null | undefined;
}>;

type SectionAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type {
  ClassTeacherCandidate,
  ClassTeacherSection,
  CreateSectionInput,
  SectionClassTeacher,
  SectionClassTeacherRepository,
  SectionAuditContext,
  SectionRecord,
  SectionStatus,
  UpdateSectionInput,
};
