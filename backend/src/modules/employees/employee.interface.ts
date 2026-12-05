type EmployeeStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";
type EmployeeType = "TEACHER" | "STAFF";
type EmploymentType = "PERMANENT" | "CONTRACTUAL" | "PART_TIME" | "TEMPORARY";
type EmployeeGender = "MALE" | "FEMALE" | "OTHER";

type LinkedMaster = Readonly<{ id: string; name: string }>;
type LinkedShift = Readonly<{ id: string; name: string; code: string }>;
type TeacherProfileData = Readonly<{ qualification: string | null; specialization: string | null }>;

type EmployeeRecord = Readonly<{
  id: string;
  branchId: string;
  employeeNo: string;
  firstName: string;
  lastName: string | null;
  fullName: string;
  employeeType: EmployeeType;
  employmentType: EmploymentType | null;
  departmentId: string | null;
  designationId: string | null;
  shiftId: string | null;
  department: LinkedMaster | null;
  designation: LinkedMaster | null;
  shift: LinkedShift | null;
  phone: string | null;
  email: string | null;
  dateOfBirth: Date | null;
  gender: EmployeeGender | null;
  bloodGroup: string | null;
  // Ciphertext as stored (fieldEncryption.ts); employee.service decrypts or masks it.
  nationalId: string | null;
  bankName: string | null;
  bankBranchName: string | null;
  bankAccountName: string | null;
  // Ciphertext as stored.
  bankAccountNo: string | null;
  address: string | null;
  joiningDate: Date | null;
  leavingDate: Date | null;
  photoFileId: string | null;
  teacherProfile: TeacherProfileData | null;
  status: EmployeeStatus;
  createdAt: Date;
  updatedAt: Date;
}>;

type EmployeeListFilters = Readonly<{
  page: number;
  pageSize: number;
  search?: string | undefined;
  status?: EmployeeStatus | undefined;
  employeeType?: EmployeeType | undefined;
  departmentId?: string | undefined;
  designationId?: string | undefined;
  shiftId?: string | undefined;
  gender?: EmployeeGender | undefined;
}>;

type EmployeeListResult = Readonly<{ items: readonly EmployeeRecord[]; total: number }>;

// Fields that may be omitted (undefined = leave unchanged) or cleared (null).
type OptionalEmployeeFields = Readonly<{
  lastName?: string | null | undefined;
  employmentType?: EmploymentType | null | undefined;
  departmentId?: string | null | undefined;
  designationId?: string | null | undefined;
  shiftId?: string | null | undefined;
  phone?: string | null | undefined;
  email?: string | null | undefined;
  dateOfBirth?: Date | null | undefined;
  gender?: EmployeeGender | null | undefined;
  bloodGroup?: string | null | undefined;
  // Plain, normalized digits; encrypted before saving.
  nationalId?: string | null | undefined;
  bankName?: string | null | undefined;
  bankBranchName?: string | null | undefined;
  bankAccountName?: string | null | undefined;
  bankAccountNo?: string | null | undefined;
  address?: string | null | undefined;
  joiningDate?: Date | null | undefined;
  leavingDate?: Date | null | undefined;
  // Teacher profile; only accepted when the employee type is TEACHER.
  qualification?: string | null | undefined;
  specialization?: string | null | undefined;
}>;

type CreateEmployeeInput = Readonly<{
  branchId: string;
  employeeNo: string;
  firstName: string;
  employeeType: EmployeeType;
}> &
  OptionalEmployeeFields;

type UpdateEmployeeInput = Readonly<{
  employeeNo?: string | undefined;
  firstName?: string | undefined;
  employeeType?: EmployeeType | undefined;
}> &
  OptionalEmployeeFields;

type EmployeeCreateData = Readonly<{
  branchId: string;
  employeeNo: string;
  firstName: string;
  lastName: string | null;
  fullName: string;
  employeeType: EmployeeType;
  employmentType: EmploymentType | null;
  departmentId: string | null;
  designationId: string | null;
  shiftId: string | null;
  phone: string | null;
  email: string | null;
  dateOfBirth: Date | null;
  gender: EmployeeGender | null;
  bloodGroup: string | null;
  // Ciphertext and its lookup hash.
  nationalId: string | null;
  nationalIdHash: string | null;
  bankName: string | null;
  bankBranchName: string | null;
  bankAccountName: string | null;
  // Ciphertext.
  bankAccountNo: string | null;
  address: string | null;
  joiningDate: Date | null;
  leavingDate: Date | null;
  // null = no profile change; set = create (on create) or upsert (on update).
  teacherProfile: TeacherProfileData | null;
}>;

// Only the fields being changed are present; a key is never set to undefined.
type EmployeeUpdateData = Partial<Omit<EmployeeCreateData, "branchId">>;

type EmployeeReferenceKind = "department" | "designation" | "shift";
type EmployeeReference = Readonly<{ branchId: string | null; status: string }>;

type EmployeeAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type EmployeeRepository = Readonly<{
  findMany(branchId: string, filters: EmployeeListFilters): Promise<EmployeeListResult>;
  findById(employeeId: string): Promise<EmployeeRecord | null>;
  findReference(kind: EmployeeReferenceKind, id: string): Promise<EmployeeReference | null>;
  create(data: EmployeeCreateData): Promise<EmployeeRecord>;
  update(employeeId: string, data: EmployeeUpdateData): Promise<EmployeeRecord>;
  setStatus(employeeId: string, status: "ACTIVE" | "INACTIVE"): Promise<EmployeeRecord>;
  countTeachingAssignments(employeeId: string): Promise<number>;
  countClassTeacherSections(employeeId: string): Promise<number>;
  // The employee that has this NID lookup hash, if any.
  findIdByNationalIdHash(hash: string): Promise<string | null>;
}>;

// What the API returns: the NID and account number decrypted for users who
// may change the employee, otherwise only their last four digits.
type EmployeeView = Omit<EmployeeRecord, "nationalId" | "bankAccountNo"> &
  Readonly<{
    nationalId: string | null;
    bankAccountNo: string | null;
    // True when nationalId and bankAccountNo show only their last digits.
    identifiersMasked: boolean;
  }>;

export type {
  CreateEmployeeInput,
  EmployeeAuditContext,
  EmployeeCreateData,
  EmployeeGender,
  EmployeeListFilters,
  EmployeeListResult,
  EmployeeRecord,
  EmployeeReference,
  EmployeeReferenceKind,
  EmployeeRepository,
  EmployeeStatus,
  EmployeeType,
  EmployeeUpdateData,
  EmployeeView,
  EmploymentType,
  LinkedMaster,
  LinkedShift,
  OptionalEmployeeFields,
  TeacherProfileData,
  UpdateEmployeeInput,
};
