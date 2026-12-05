// Student leave (6.6) types. See docs/STUDENT_LEAVE.md.

type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

type LeaveStudent = Readonly<{
  id: string;
  branchId: string;
  studentNumber: string;
  fullName: string;
  status: string;
  // Current active enrollment, if any.
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
}>;

type StudentLeaveRecord = Readonly<{
  id: string;
  branchId: string;
  studentId: string;
  fromDate: Date;
  toDate: Date;
  days: number;
  reason: string;
  requestedBy: string | null;
  status: LeaveStatus;
  createdByName: string | null;
  reviewedByName: string | null;
  reviewedAt: Date | null;
  reviewRemarks: string | null;
  createdAt: Date;
}>;

type RequestFilters = Readonly<{
  status?: LeaveStatus | undefined;
  studentId?: string | undefined;
  year?: number | undefined;
}>;

type NewStudentLeave = Readonly<{
  branchId: string;
  studentId: string;
  fromDate: Date;
  toDate: Date;
  days: number;
  reason: string;
  requestedBy: string | null;
  createdById: string;
}>;

type Review = Readonly<{
  status: LeaveStatus;
  reviewedById: string;
  reviewRemarks: string | null;
}>;

type PickerSection = Readonly<{
  id: string;
  name: string;
  classId: string;
  className: string;
  classOrder: number;
  academicYearId: string;
  academicYearName: string;
  isCurrentYear: boolean;
}>;

type StudentLeaveRepository = Readonly<{
  findStudent(id: string): Promise<LeaveStudent | null>;
  findStudents(ids: readonly string[]): Promise<readonly LeaveStudent[]>;
  searchStudents(branchId: string, search: string): Promise<readonly LeaveStudent[]>;
  // Active sections (active class, active academic year) for the class → section picker.
  listSections(branchId: string): Promise<readonly PickerSection[]>;
  // Students actively enrolled in the section, in roll order.
  listSectionStudents(sectionId: string): Promise<readonly LeaveStudent[]>;
  findSectionBranch(sectionId: string): Promise<string | null>;
  listRequests(branchId: string, filters: RequestFilters): Promise<readonly StudentLeaveRecord[]>;
  findRequest(id: string): Promise<StudentLeaveRecord | null>;
  countOverlapping(studentId: string, from: Date, to: Date): Promise<number>;
  createRequest(data: NewStudentLeave): Promise<StudentLeaveRecord>;
  review(id: string, review: Review): Promise<StudentLeaveRecord>;
}>;

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type {
  AuditContext,
  LeaveStatus,
  LeaveStudent,
  NewStudentLeave,
  PickerSection,
  RequestFilters,
  Review,
  StudentLeaveRecord,
  StudentLeaveRepository,
};
