type EmployeeStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";
type EmployeeType = "TEACHER" | "STAFF";
type EmploymentType = "PERMANENT" | "CONTRACTUAL" | "PART_TIME" | "TEMPORARY";
type EmployeeGender = "MALE" | "FEMALE" | "OTHER";

type Employee = Readonly<{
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
  department: Readonly<{ id: string; name: string }> | null;
  designation: Readonly<{ id: string; name: string }> | null;
  shift: Readonly<{ id: string; name: string; code: string }> | null;
  phone: string | null;
  email: string | null;
  dateOfBirth: string | null;
  gender: EmployeeGender | null;
  bloodGroup: string | null;
  // The full number only on the detail of a user who may change the employee;
  // otherwise only the last four digits ("••••1234").
  nationalId: string | null;
  bankName: string | null;
  bankBranchName: string | null;
  bankAccountName: string | null;
  bankAccountNo: string | null;
  identifiersMasked: boolean;
  address: string | null;
  joiningDate: string | null;
  leavingDate: string | null;
  photoFileId: string | null;
  teacherProfile: Readonly<{ qualification: string | null; specialization: string | null }> | null;
  status: EmployeeStatus;
}>;

type EmployeeInput = Readonly<{
  employeeNo: string;
  firstName: string;
  lastName: string | null;
  employeeType: EmployeeType;
  employmentType: EmploymentType | null;
  departmentId: string | null;
  designationId: string | null;
  shiftId: string | null;
  phone: string | null;
  email: string | null;
  dateOfBirth: string | null;
  gender: EmployeeGender | null;
  bloodGroup: string | null;
  // Left out (undefined) when the form only has the masked value.
  nationalId?: string | null;
  bankName: string | null;
  bankBranchName: string | null;
  bankAccountName: string | null;
  bankAccountNo?: string | null;
  address: string | null;
  joiningDate: string | null;
  leavingDate: string | null;
  qualification: string | null;
  specialization: string | null;
}>;

type EmployeeListParams = Readonly<{
  page: number;
  pageSize: number;
  search?: string;
  status?: EmployeeStatus;
  employeeType?: EmployeeType;
  departmentId?: string;
  designationId?: string;
}>;

type EmployeeListMeta = Readonly<{
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}>;

export type {
  Employee,
  EmployeeGender,
  EmployeeInput,
  EmployeeListMeta,
  EmployeeListParams,
  EmployeeStatus,
  EmployeeType,
  EmploymentType,
};
