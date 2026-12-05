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
type AdmissionStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "ENROLLED"
  | "CANCELLED";

type NamedRef = Readonly<{ id: string; name: string }>;

type Admission = Readonly<{
  id: string;
  branchId: string;
  applicationNo: string;
  source: "OFFLINE" | "ONLINE";
  applicantName: string;
  applicantNameBn: string | null;
  // Full number on the single-application endpoint; masked in list rows.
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
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewRemarks: string | null;
  studentId: string | null;
  // Applicant photo; becomes the student's photo on enrollment.
  photoFileId: string | null;
  createdAt: string;
  academicYear: NamedRef | null;
  appliedClass: NamedRef | null;
  groupStream: NamedRef | null;
  medium: NamedRef | null;
  student: Readonly<{ id: string; studentNumber: string; fullName: string }> | null;
}>;

type AdmissionInput = Readonly<{
  applicantName: string;
  applicantNameBn: string | null;
  birthCertificateNo: string | null;
  dateOfBirth: string;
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
  documentChecklist: string[];
  academicYearId: string;
  appliedClassId: string;
  appliedGroupStreamId: string | null;
  mediumId: string | null;
}>;

type AdmissionListParams = Readonly<{
  page: number;
  pageSize: number;
  search?: string;
  status?: AdmissionStatus;
  academicYearId?: string;
  appliedClassId?: string;
}>;

type AdmissionListMeta = Readonly<{
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}>;

type EnrollInput = Readonly<{
  sectionId: string | null;
  rollNumber: string | null;
  admissionDate: string;
}>;

type EnrollResult = Readonly<{
  admission: Admission;
  student: Readonly<{ id: string; studentNumber: string; fullName: string }>;
  warnings: readonly string[];
}>;

const guardianRelations: readonly GuardianRelation[] = [
  "FATHER",
  "MOTHER",
  "GRANDFATHER",
  "GRANDMOTHER",
  "UNCLE",
  "AUNT",
  "BROTHER",
  "SISTER",
  "LEGAL_GUARDIAN",
  "OTHER",
];

const relationLabels: Readonly<Record<GuardianRelation, string>> = {
  FATHER: "Father",
  MOTHER: "Mother",
  GRANDFATHER: "Grandfather",
  GRANDMOTHER: "Grandmother",
  UNCLE: "Uncle",
  AUNT: "Aunt",
  BROTHER: "Brother",
  SISTER: "Sister",
  LEGAL_GUARDIAN: "Legal guardian",
  OTHER: "Other",
};

const residentialLabels: Readonly<Record<ResidentialStatus, string>> = {
  RESIDENT: "Resident",
  NON_RESIDENT: "Non-resident",
  DAY_CARE: "Day care",
};

export { guardianRelations, relationLabels, residentialLabels };
export type {
  Admission,
  AdmissionInput,
  AdmissionListMeta,
  AdmissionListParams,
  AdmissionStatus,
  EnrollInput,
  EnrollResult,
  Gender,
  GuardianRelation,
  ResidentialStatus,
};
