type TeacherAssignmentRecord = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  employeeId: string;
  sectionId: string;
  subjectId: string;
  createdAt: Date;
  employee: Readonly<{ id: string; employeeNo: string; fullName: string; status: string }>;
  subject: Readonly<{ id: string; name: string; code: string }>;
  section: Readonly<{ id: string; name: string; class: Readonly<{ id: string; name: string }> }>;
  academicYear: Readonly<{ id: string; name: string }>;
}>;

type TeacherOption = Readonly<{ id: string; employeeNo: string; fullName: string }>;

type TeacherAssignmentListFilters = Readonly<{
  sectionId?: string | undefined;
  employeeId?: string | undefined;
  academicYearId?: string | undefined;
}>;

type CreateTeacherAssignmentInput = Readonly<{
  branchId: string;
  sectionId: string;
  subjectId: string;
  employeeId: string;
}>;

type TeacherAssignmentCreateData = Readonly<{
  branchId: string;
  academicYearId: string;
  sectionId: string;
  subjectId: string;
  employeeId: string;
}>;

type AssignmentSection = Readonly<{
  branchId: string;
  classId: string;
  academicYearId: string;
  status: string;
  academicYearStatus: string;
}>;
type AssignmentSubject = Readonly<{ branchId: string; status: string }>;
type AssignmentEmployee = Readonly<{ branchId: string; status: string; employeeType: string }>;

type TeacherAssignmentAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type TeacherAssignmentRepository = Readonly<{
  findMany(
    branchId: string,
    filters: TeacherAssignmentListFilters,
  ): Promise<readonly TeacherAssignmentRecord[]>;
  findById(assignmentId: string): Promise<TeacherAssignmentRecord | null>;
  findSection(sectionId: string): Promise<AssignmentSection | null>;
  findSubject(subjectId: string): Promise<AssignmentSubject | null>;
  isSubjectOfferedInClass(
    classId: string,
    subjectId: string,
    academicYearId: string,
  ): Promise<boolean>;
  findEmployee(employeeId: string): Promise<AssignmentEmployee | null>;
  listTeachers(branchId: string): Promise<readonly TeacherOption[]>;
  create(data: TeacherAssignmentCreateData): Promise<TeacherAssignmentRecord>;
  delete(assignmentId: string): Promise<void>;
}>;

export type {
  AssignmentEmployee,
  AssignmentSection,
  AssignmentSubject,
  CreateTeacherAssignmentInput,
  TeacherAssignmentAuditContext,
  TeacherAssignmentCreateData,
  TeacherAssignmentListFilters,
  TeacherAssignmentRecord,
  TeacherAssignmentRepository,
  TeacherOption,
};
