import type {
  Gender,
  GuardianRelation,
  ResidentialStatus,
} from "../admissions/admission.interface";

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

type StudentGuardianLink = Readonly<{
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
  photoFileId: string | null;
  currentEnrollment: StudentEnrollment | null;
  primaryGuardian: Readonly<{
    name: string;
    phone: string | null;
    relation: GuardianRelation;
  }> | null;
}>;

type StudentDetail = StudentSummary &
  Readonly<{
    // Decrypted for the profile view; never part of list responses or audit data.
    birthCertificateNo: string | null;
    email: string | null;
    bloodGroup: string | null;
    religion: string | null;
    nationality: string | null;
    presentAddress: string | null;
    permanentAddress: string | null;
    previousSchool: string | null;
    guardians: readonly StudentGuardianLink[];
    enrollments: readonly StudentEnrollment[];
  }>;

type StudentListFilters = Readonly<{
  page: number;
  pageSize: number;
  search?: string | undefined;
  status?: StudentStatus | undefined;
  gender?: Gender | undefined;
  residentialStatus?: ResidentialStatus | undefined;
  isHifz?: boolean | undefined;
  academicYearId?: string | undefined;
  classId?: string | undefined;
  sectionId?: string | undefined;
}>;

type StudentProfileFields = Readonly<{
  fullName: string;
  fullNameBn: string | null;
  birthCertificateNo: string | null;
  dateOfBirth: Date | null;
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

type UpdateStudentInput = {
  readonly [K in keyof StudentProfileFields]?: StudentProfileFields[K] | undefined;
};

type GuardianFields = Readonly<{
  name: string;
  phone: string | null;
  email: string | null;
  occupation: string | null;
  address: string | null;
}>;

type AddGuardianInput = Readonly<{
  name: string;
  phone: string;
  relation: GuardianRelation;
  email?: string | null | undefined;
  occupation?: string | null | undefined;
  address?: string | null | undefined;
  isPrimary?: boolean | undefined;
}>;

type UpdateGuardianInput = {
  readonly [K in keyof GuardianFields]?: GuardianFields[K] | undefined;
} & Readonly<{
  relation?: GuardianRelation | undefined;
  isPrimary?: boolean | undefined;
}>;

type UpdateEnrollmentInput = Readonly<{
  sectionId?: string | null | undefined;
  rollNumber?: string | null | undefined;
}>;

type ActiveEnrollmentRef = Readonly<{
  id: string;
  academicYearId: string;
  classId: string;
  sectionId: string | null;
  rollNumber: string | null;
}>;

type SectionRef = Readonly<{
  branchId: string;
  classId: string;
  academicYearId: string;
  status: string;
  capacity: number | null;
}>;

type StudentAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type StudentRepository = Readonly<{
  findMany(
    branchId: string,
    filters: StudentListFilters,
  ): Promise<{ items: readonly StudentSummary[]; total: number }>;
  findById(studentId: string): Promise<StudentDetail | null>;
  updateProfile(studentId: string, data: Record<string, unknown>): Promise<void>;
  findStudentByBirthCertificateHash(
    branchId: string,
    hash: string,
  ): Promise<Readonly<{ id: string; studentNumber: string }> | null>;
  findGuardianByPhoneAndName(branchId: string, phone: string, name: string): Promise<string | null>;
  addGuardian(
    studentId: string,
    branchId: string,
    existingGuardianId: string | null,
    input: AddGuardianInput,
  ): Promise<void>;
  updateGuardian(
    studentId: string,
    guardianId: string,
    guardian: Partial<GuardianFields>,
    link: Readonly<{ relation?: GuardianRelation; isPrimary?: boolean }>,
  ): Promise<void>;
  findActiveEnrollment(studentId: string): Promise<ActiveEnrollmentRef | null>;
  findSection(sectionId: string): Promise<SectionRef | null>;
  countActiveEnrollments(sectionId: string, excludeEnrollmentId: string): Promise<number>;
  isRollTaken(
    sectionId: string,
    academicYearId: string,
    rollNumber: string,
    excludeEnrollmentId: string,
  ): Promise<boolean>;
  updateEnrollment(
    enrollmentId: string,
    data: Readonly<{ sectionId: string | null; rollNumber: string | null }>,
  ): Promise<void>;
}>;

export type {
  ActiveEnrollmentRef,
  AddGuardianInput,
  GuardianFields,
  SectionRef,
  StudentAuditContext,
  StudentDetail,
  StudentEnrollment,
  StudentGuardianLink,
  StudentListFilters,
  StudentProfileFields,
  StudentRepository,
  StudentStatus,
  StudentSummary,
  UpdateEnrollmentInput,
  UpdateGuardianInput,
  UpdateStudentInput,
};
