import type {
  Gender,
  GuardianRelation,
  ResidentialStatus,
} from "@/features/admissions/types/admission.types";

type StudentStatus = "ACTIVE" | "INACTIVE" | "GRADUATED" | "TRANSFERRED_WITHIN_ORG" | "LEFT";
type NamedRef = Readonly<{ id: string; name: string }>;

type StudentEnrollment = Readonly<{
  id: string;
  status: string;
  academicYear: NamedRef;
  class: NamedRef;
  section: NamedRef | null;
  groupStream: NamedRef | null;
  rollNumber: string | null;
  startDate: string;
  endDate: string | null;
}>;

type StudentGuardian = Readonly<{
  guardianId: string;
  relation: GuardianRelation;
  isPrimary: boolean;
  isEmergency: boolean;
  name: string;
  phone: string | null;
  email: string | null;
  occupation: string | null;
  address: string | null;
}>;

type StudentSummary = Readonly<{
  id: string;
  branchId: string;
  studentNumber: string;
  admissionNo: string | null;
  legacyStudentNo: string | null;
  fullName: string;
  fullNameBn: string | null;
  dateOfBirth: string | null;
  gender: Gender | null;
  phone: string | null;
  residentialStatus: ResidentialStatus | null;
  isHifz: boolean;
  status: StudentStatus;
  admissionDate: string | null;
  // Changes whenever the photo changes, so it also busts the image cache.
  photoFileId: string | null;
  currentEnrollment: StudentEnrollment | null;
  primaryGuardian: Readonly<{ name: string; phone: string | null; relation: GuardianRelation }> | null;
}>;

type StudentDetail = StudentSummary &
  Readonly<{
    birthCertificateNo: string | null;
    email: string | null;
    bloodGroup: string | null;
    religion: string | null;
    nationality: string | null;
    presentAddress: string | null;
    permanentAddress: string | null;
    previousSchool: string | null;
    guardians: readonly StudentGuardian[];
    enrollments: readonly StudentEnrollment[];
  }>;

type StudentListParams = Readonly<{
  page: number;
  pageSize: number;
  search?: string;
  status?: StudentStatus;
  gender?: Gender;
  residentialStatus?: ResidentialStatus;
  isHifz?: "true" | "false";
  academicYearId?: string;
  classId?: string;
  sectionId?: string;
}>;

type StudentProfileInput = Readonly<{
  fullName: string;
  fullNameBn: string | null;
  birthCertificateNo: string | null;
  dateOfBirth: string | null;
  gender: Gender | null;
  bloodGroup: string | null;
  religion: string | null;
  nationality: string | null;
  phone: string | null;
  email: string | null;
  presentAddress: string | null;
  permanentAddress: string | null;
  previousSchool: string | null;
  residentialStatus: ResidentialStatus | null;
  isHifz: boolean;
  legacyStudentNo: string | null;
}>;

type GuardianInput = Readonly<{
  name: string;
  phone: string;
  relation: GuardianRelation;
  email: string | null;
  occupation: string | null;
  address: string | null;
  isPrimary: boolean;
}>;

type EnrollmentInput = Readonly<{ sectionId: string | null; rollNumber: string | null }>;

const studentStatusLabels: Readonly<Record<StudentStatus, string>> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  GRADUATED: "Graduated",
  TRANSFERRED_WITHIN_ORG: "Transferred",
  LEFT: "Left",
};

export { studentStatusLabels };
export type {
  EnrollmentInput,
  GuardianInput,
  StudentDetail,
  StudentEnrollment,
  StudentGuardian,
  StudentListParams,
  StudentProfileInput,
  StudentStatus,
  StudentSummary,
};
