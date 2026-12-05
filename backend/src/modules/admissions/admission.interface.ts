type Gender = "MALE" | "FEMALE" | "OTHER";
type ResidentialStatus = "RESIDENT" | "NON_RESIDENT" | "DAY_CARE";
type GuardianRelation =
  | "FATHER"
  | "MOTHER"
  | "GRANDFATHER"
  | "GRANDMOTHER"
  | "UNCLE"
  | "AUNT"
  | "BROTHER"
  | "SISTER"
  | "LEGAL_GUARDIAN"
  | "OTHER";

// Statuses used by the approved offline workflow:
// SUBMITTED → APPROVED → ENROLLED, with REJECTED and CANCELLED as end states.
type AdmissionStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "ENROLLED"
  | "CANCELLED";

type NamedRef = Readonly<{ id: string; name: string }>;

type AdmissionRecord = Readonly<{
  id: string;
  branchId: string;
  applicationNo: string;
  source: "OFFLINE" | "ONLINE";
  applicantName: string;
  applicantNameBn: string | null;
  // Ciphertext inside the repository; the service returns it decrypted (detail)
  // or masked (list). Never logged or written to the audit log.
  birthCertificateNo: string | null;
  dateOfBirth: string | null;
  gender: Gender | null;
  phone: string | null;
  email: string | null;
  fatherName: string | null;
  fatherPhone: string | null;
  motherName: string | null;
  motherPhone: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianRelation: GuardianRelation | null;
  presentAddress: string | null;
  previousSchool: string | null;
  residentialStatus: ResidentialStatus | null;
  isHifz: boolean;
  documentChecklist: readonly string[];
  academicYearId: string | null;
  appliedClassId: string | null;
  appliedGroupStreamId: string | null;
  mediumId: string | null;
  status: AdmissionStatus;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  reviewRemarks: string | null;
  studentId: string | null;
  // Applicant photo; null once it has moved to the student or been deleted.
  photoFileId: string | null;
  createdAt: Date;
  academicYear: NamedRef | null;
  appliedClass: NamedRef | null;
  groupStream: NamedRef | null;
  medium: NamedRef | null;
  student: Readonly<{ id: string; studentNumber: string; fullName: string }> | null;
}>;

// Editable application fields, shared by create and update.
type AdmissionFields = Readonly<{
  applicantName: string;
  applicantNameBn: string | null;
  birthCertificateNo: string | null;
  dateOfBirth: Date;
  gender: Gender;
  phone: string | null;
  email: string | null;
  fatherName: string | null;
  fatherPhone: string | null;
  motherName: string | null;
  motherPhone: string | null;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: GuardianRelation | null;
  presentAddress: string | null;
  previousSchool: string | null;
  residentialStatus: ResidentialStatus | null;
  isHifz: boolean;
  documentChecklist: readonly string[];
  academicYearId: string;
  appliedClassId: string;
  appliedGroupStreamId: string | null;
  mediumId: string | null;
}>;

type CreateAdmissionInput = Readonly<{ branchId: string }> & {
  readonly [K in keyof AdmissionFields]?: AdmissionFields[K] | undefined;
} & Pick<
    AdmissionFields,
    | "applicantName"
    | "dateOfBirth"
    | "gender"
    | "guardianName"
    | "guardianPhone"
    | "academicYearId"
    | "appliedClassId"
  >;

type UpdateAdmissionInput = {
  readonly [K in keyof AdmissionFields]?: AdmissionFields[K] | undefined;
};

type AdmissionListFilters = Readonly<{
  page: number;
  pageSize: number;
  search?: string | undefined;
  status?: AdmissionStatus | undefined;
  academicYearId?: string | undefined;
  appliedClassId?: string | undefined;
}>;

type EnrollAdmissionInput = Readonly<{
  sectionId?: string | null | undefined;
  rollNumber?: string | null | undefined;
  admissionDate?: Date | undefined;
}>;

type AcademicYearRef = Readonly<{
  branchId: string;
  status: string;
  startDate: Date;
  endDate: Date;
}>;
type BranchScopedRef = Readonly<{ branchId: string; status: string }>;
type GlobalRef = Readonly<{ status: string }>;
type SectionRef = Readonly<{
  branchId: string;
  classId: string;
  academicYearId: string;
  status: string;
  capacity: number | null;
}>;

// One guardian to link to the new student. When `existingGuardianId` is set the
// guardian record (for example a sibling's parent) is reused instead of created.
type GuardianPlanEntry = Readonly<{
  relation: GuardianRelation;
  name: string;
  phone: string | null;
  isPrimary: boolean;
}>;

type EnrollmentPlan = Readonly<{
  admissionId: string;
  branchId: string;
  branchCode: string;
  academicYearId: string;
  sequenceYear: number;
  classId: string;
  groupStreamId: string | null;
  sectionId: string | null;
  rollNumber: string | null;
  admissionDate: Date;
  startDate: Date;
  student: Readonly<{
    fullName: string;
    fullNameBn: string | null;
    dateOfBirth: Date | null;
    gender: Gender | null;
    phone: string | null;
    email: string | null;
    presentAddress: string | null;
    previousSchool: string | null;
    residentialStatus: ResidentialStatus | null;
    isHifz: boolean;
    birthCertificateNo: string | null;
    birthCertificateHash: string | null;
  }>;
  guardians: readonly GuardianPlanEntry[];
  // Applicant photo handed to the new student unchanged.
  photoFileId: string | null;
}>;

type EnrollmentResult = Readonly<{
  admission: AdmissionRecord;
  student: Readonly<{ id: string; studentNumber: string; fullName: string }>;
  reusedGuardianCount: number;
}>;

type AdmissionAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type AdmissionWriteData = Partial<Omit<AdmissionFields, "documentChecklist">> & {
  documentChecklist?: string[];
  birthCertificateHash?: string | null;
};

type AdmissionRepository = Readonly<{
  findMany(
    branchId: string,
    filters: AdmissionListFilters,
  ): Promise<{ items: readonly AdmissionRecord[]; total: number }>;
  findById(admissionId: string): Promise<AdmissionRecord | null>;
  findAcademicYear(id: string): Promise<AcademicYearRef | null>;
  findClass(id: string): Promise<BranchScopedRef | null>;
  findGroupStream(id: string): Promise<GlobalRef | null>;
  findMedium(id: string): Promise<GlobalRef | null>;
  findSection(id: string): Promise<SectionRef | null>;
  countActiveEnrollments(sectionId: string): Promise<number>;
  isRollTaken(sectionId: string, academicYearId: string, rollNumber: string): Promise<boolean>;
  findBranchCode(branchId: string): Promise<string | null>;
  findStudentByBirthCertificateHash(
    branchId: string,
    hash: string,
  ): Promise<Readonly<{ studentNumber: string }> | null>;
  // Open (submitted or approved) applications with the same number.
  findOpenAdmissionByBirthCertificateHash(
    branchId: string,
    hash: string,
    excludeAdmissionId: string | null,
  ): Promise<Readonly<{ applicationNo: string }> | null>;
  create(
    branchId: string,
    sequenceYear: number,
    data: AdmissionWriteData,
    createdById: string | null,
  ): Promise<AdmissionRecord>;
  update(admissionId: string, data: AdmissionWriteData): Promise<AdmissionRecord>;
  // Moves the application to `to` only if it is still in one of `from`; returns
  // null when another request changed it first.
  transition(
    admissionId: string,
    from: readonly AdmissionStatus[],
    to: AdmissionStatus,
    remarks: string | null,
  ): Promise<AdmissionRecord | null>;
  enroll(plan: EnrollmentPlan): Promise<EnrollmentResult | null>;
  // Detaches the applicant photo and marks its file deleted; returns the
  // stored path so the caller can remove the file after the commit.
  discardPhoto(admissionId: string, fileId: string): Promise<string | null>;
}>;

export type {
  AcademicYearRef,
  AdmissionAuditContext,
  AdmissionFields,
  AdmissionListFilters,
  AdmissionRecord,
  AdmissionRepository,
  AdmissionStatus,
  AdmissionWriteData,
  BranchScopedRef,
  CreateAdmissionInput,
  EnrollAdmissionInput,
  EnrollmentPlan,
  EnrollmentResult,
  Gender,
  GlobalRef,
  GuardianPlanEntry,
  GuardianRelation,
  ResidentialStatus,
  SectionRef,
  UpdateAdmissionInput,
};
