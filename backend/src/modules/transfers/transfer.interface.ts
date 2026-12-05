// Transfers and Transfer Certificates (client decision 30, 2026-11-25). See
// docs/TRANSFERS.md.
// - A student who leaves the institution gets a TC; they become LEFT.
// - Moving to another branch needs a TC and both branches: the old branch
//   requests and approves (issuing the TC), the new branch accepts, which makes
//   a new student record there; the old one becomes TRANSFERRED_WITHIN_ORG.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type TcKind = "LEAVING" | "TRANSFER";
type TransferStatus =
  | "REQUESTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "COMPLETED"
  | "CANCELLED";

type TransferBranch = Readonly<{
  id: string;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  status: "ACTIVE" | "INACTIVE";
  organizationName: string;
}>;

type CurrentEnrollment = Readonly<{
  id: string;
  status: string;
  academicYearId: string;
  academicYearName: string;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
  startDate: Date;
}>;

type TransferStudent = Readonly<{
  id: string;
  branchId: string;
  studentNumber: string;
  admissionNo: string | null;
  admissionDate: Date | null;
  fullName: string;
  fullNameBn: string | null;
  dateOfBirth: Date | null;
  status: string;
  fatherName: string | null;
  motherName: string | null;
  // The ACTIVE or TRANSFER_PENDING enrollment, if any.
  enrollment: CurrentEnrollment | null;
}>;

// What a TC prints, kept with the issue.
type TcSnapshot = Readonly<{
  kind: TcKind;
  documentNo: string;
  issueDate: string;
  organizationName: string;
  branchName: string;
  branchAddress: string | null;
  branchPhone: string | null;
  studentNumber: string;
  admissionNo: string | null;
  admissionDate: string | null;
  fullName: string;
  fullNameBn: string | null;
  fatherName: string | null;
  motherName: string | null;
  dateOfBirth: string | null;
  academicYearName: string;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
  leavingDate: string;
  reason: string;
  conduct: string;
  toBranchName: string | null;
}>;

type TransferRow = Readonly<{
  id: string;
  studentId: string;
  studentNumber: string;
  fullName: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  fromEnrollmentId: string | null;
  status: TransferStatus;
  effectiveDate: Date | null;
  reason: string | null;
  requestedAt: Date;
  requestedByName: string | null;
  approvedAt: Date | null;
  approvedByName: string | null;
  tcIssueId: string | null;
  tcNumber: string | null;
  completedAt: Date | null;
  toStudentNumber: string | null;
  closedAt: Date | null;
  closedByName: string | null;
  closedReason: string | null;
}>;

type CertificateRow = Readonly<{
  id: string;
  branchId: string;
  documentNo: string;
  studentId: string;
  issueDate: Date;
  issuerName: string | null;
  printCount: number;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  snapshot: TcSnapshot;
}>;

type TargetPlace = Readonly<{
  academicYear: Readonly<{
    id: string;
    branchId: string;
    name: string;
    status: string;
    startDate: Date;
    endDate: Date;
  }> | null;
  class: Readonly<{ id: string; branchId: string; name: string; status: string }> | null;
  section: Readonly<{ id: string; classId: string; academicYearId: string; name: string }> | null;
}>;

type NewTc = Readonly<{
  branchId: string;
  studentId: string;
  year: number;
  reason: string;
  payload: Readonly<Record<string, unknown>>;
  // Everything but the number, which the transaction assigns.
  snapshot: Omit<TcSnapshot, "documentNo">;
}>;

type TransferRepository = Readonly<{
  findBranch(branchId: string): Promise<TransferBranch | null>;
  // The other active branches, to move a student to.
  otherBranches(branchId: string): Promise<readonly Readonly<{ id: string; name: string }>[]>;
  findStudent(studentId: string): Promise<TransferStudent | null>;
  openTransfer(studentId: string): Promise<TransferRow | null>;
  // Issues a leaving TC: the enrollment becomes WITHDRAWN (ending on the
  // leaving date) and the student LEFT. Null when either changed meanwhile.
  issueLeavingTc(
    data: NewTc & Readonly<{ enrollmentId: string; leavingDate: Date }>,
    actorId: string | null,
  ): Promise<string | null>;
  createTransfer(
    data: Readonly<{
      studentId: string;
      fromBranchId: string;
      toBranchId: string;
      fromEnrollmentId: string;
      effectiveDate: Date;
      reason: string;
    }>,
    actorId: string,
  ): Promise<string>;
  findTransfer(transferId: string): Promise<TransferRow | null>;
  listTransfers(branchId: string, direction: "out" | "in"): Promise<readonly TransferRow[]>;
  // REQUESTED → APPROVED: issues the TC and puts the enrollment on
  // TRANSFER_PENDING. Null when it changed meanwhile.
  approveTransfer(transferId: string, tc: NewTc, actorId: string | null): Promise<string | null>;
  // REQUESTED or APPROVED → REJECTED or CANCELLED; an issued TC is cancelled
  // and the enrollment is ACTIVE again.
  closeTransfer(
    transferId: string,
    data: Readonly<{ status: "REJECTED" | "CANCELLED"; reason: string }>,
    actorId: string | null,
  ): Promise<boolean>;
  findPlace(
    data: Readonly<{ academicYearId: string; classId: string; sectionId: string | null }>,
  ): Promise<TargetPlace>;
  // APPROVED → COMPLETED: the new student record (with guardians copied) and
  // enrollment in the new branch; the old enrollment TRANSFERRED and the old
  // student TRANSFERRED_WITHIN_ORG. Returns the new student number, or null.
  completeTransfer(
    transferId: string,
    plan: Readonly<{
      toBranchId: string;
      toBranchCode: string;
      academicYearId: string;
      classId: string;
      sectionId: string | null;
      rollNumber: string | null;
      startDate: Date;
    }>,
  ): Promise<string | null>;
  listCertificates(branchId: string): Promise<readonly CertificateRow[]>;
  findCertificate(issueId: string): Promise<CertificateRow | null>;
  // Adds one print; returns the new count.
  markPrinted(issueId: string): Promise<number>;
  // Cancels a leaving TC: the student is ACTIVE again with their enrollment.
  cancelLeavingTc(issueId: string, reason: string, actorId: string | null): Promise<boolean>;
}>;

// ----------------------------------------------------------------- inputs

type LeavingInput = Readonly<{
  studentId: string;
  leavingDate: string;
  reason: string;
  conduct: string;
  duesWaiverReason: string | null;
}>;

type RequestInput = Readonly<{
  studentId: string;
  toBranchId: string;
  effectiveDate: string;
  reason: string;
}>;

type ApproveInput = Readonly<{ conduct: string; duesWaiverReason: string | null }>;

type AcceptInput = Readonly<{
  academicYearId: string;
  classId: string;
  sectionId: string | null;
  rollNumber: string | null;
}>;

// ----------------------------------------------------------------- outputs

type TransferView = Readonly<{
  id: string;
  student: Readonly<{ id: string; studentNumber: string; fullName: string }>;
  fromBranch: Readonly<{ id: string; name: string }>;
  toBranch: Readonly<{ id: string; name: string }>;
  status: TransferStatus;
  effectiveDate: string | null;
  reason: string | null;
  requestedAt: string;
  requestedByName: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  tc: Readonly<{ id: string; documentNo: string }> | null;
  completedAt: string | null;
  toStudentNumber: string | null;
  closedAt: string | null;
  closedByName: string | null;
  closedReason: string | null;
}>;

type CertificateView = Readonly<{
  id: string;
  documentNo: string;
  kind: TcKind;
  student: Readonly<{ id: string; studentNumber: string; fullName: string }>;
  issueDate: string;
  issuerName: string | null;
  printCount: number;
  cancelled: Readonly<{ at: string; reason: string }> | null;
  snapshot: TcSnapshot;
}>;

type StudentCheck = Readonly<{
  student: Readonly<{
    id: string;
    studentNumber: string;
    fullName: string;
    status: string;
    className: string | null;
    sectionName: string | null;
    rollNumber: string | null;
    academicYearName: string | null;
  }>;
  dues: number;
  openTransfer: TransferView | null;
  // Branches the student can move to.
  branches: readonly Readonly<{ id: string; name: string }>[];
}>;

export type {
  AcceptInput,
  ApproveInput,
  AuditContext,
  CertificateRow,
  CertificateView,
  CurrentEnrollment,
  LeavingInput,
  NewTc,
  RequestInput,
  StudentCheck,
  TargetPlace,
  TcKind,
  TcSnapshot,
  TransferBranch,
  TransferRepository,
  TransferRow,
  TransferStatus,
  TransferStudent,
  TransferView,
};
