// Testimonial, studentship and transcript certificates (approved 2026-12-01).
// See docs/CERTIFICATES.md.
// - A transcript lists the student's published annual results, one block per
//   year; numbers are TRN-YYYY-NNNN.
// - A studentship certificate is for an active student with a current
//   enrollment; a testimonial for any student who was ever enrolled.
// - Both are English A4 pages printed from the browser; a later print is a
//   duplicate copy. Numbers are TST-/STD-YYYY-NNNN per branch, and each
//   carries an 8-letter verification code.
// - Unpaid fees only show a warning. TCs are in the transfers module.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type CertificateKind = "TESTIMONIAL" | "STUDENTSHIP" | "TRANSCRIPT";

type CertificateBranch = Readonly<{
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  organizationName: string;
}>;

type StudentEnrollment = Readonly<{
  status: string;
  academicYearName: string;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
  startDate: Date;
  endDate: Date | null;
}>;

type CertificateStudent = Readonly<{
  id: string;
  branchId: string;
  studentNumber: string;
  admissionDate: Date | null;
  fullName: string;
  fullNameBn: string | null;
  gender: "MALE" | "FEMALE" | "OTHER" | null;
  dateOfBirth: Date | null;
  status: string;
  fatherName: string | null;
  motherName: string | null;
  // Newest first.
  enrollments: readonly StudentEnrollment[];
}>;

// A public examination the student passed, typed in by hand (board results are
// not in the system).
type ExamDetails = Readonly<{
  name: string;
  board: string | null;
  year: string;
  roll: string | null;
  registrationNo: string | null;
  result: string | null;
}>;

// ------------------------------------------------------------ transcript

type TranscriptSubject = Readonly<{
  name: string;
  code: string;
  isFourth: boolean;
  // Weighted annual marks out of 100.
  weightedMarks: number;
  grade: string;
  gradePoint: number;
  failed: boolean;
}>;

// One published annual result.
type TranscriptYear = Readonly<{
  academicYearName: string;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
  totalMarks: number;
  gpa: number;
  grade: string;
  outcome: string;
  classRank: number | null;
  classStudents: number;
  subjects: readonly TranscriptSubject[];
}>;

type TranscriptBand = Readonly<{
  grade: string;
  minPercent: number;
  maxPercent: number;
  gradePoint: number;
}>;

type Transcript = Readonly<{
  years: readonly TranscriptYear[];
  // The grading scale of the latest year.
  bands: readonly TranscriptBand[];
}>;

// A published annual result as read for a transcript, oldest year first.
type TranscriptYearRow = TranscriptYear &
  Readonly<{ academicYearId: string; gradingScaleId: string | null }>;

// What the certificate prints; kept as it was on the issue date.
type CertificateSnapshot = Readonly<{
  kind: CertificateKind;
  documentNo: string;
  verificationCode: string;
  issueDate: string;
  organizationName: string;
  branchName: string;
  branchAddress: string | null;
  branchPhone: string | null;
  studentNumber: string;
  fullName: string;
  fullNameBn: string | null;
  gender: "MALE" | "FEMALE" | "OTHER" | null;
  fatherName: string | null;
  motherName: string | null;
  dateOfBirth: string | null;
  academicYearName: string;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
  studyFrom: string;
  // Null while the student still studies here.
  studyTo: string | null;
  conduct: string;
  purpose: string | null;
  exam: ExamDetails | null;
  // Transcripts only.
  transcript: Transcript | null;
}>;

type CertificateRow = Readonly<{
  id: string;
  branchId: string;
  type: string;
  documentNo: string;
  studentId: string;
  issueDate: Date;
  issuerName: string | null;
  printCount: number;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  snapshot: CertificateSnapshot;
}>;

type NewCertificate = Readonly<{
  branchId: string;
  studentId: string;
  kind: CertificateKind;
  year: number;
  purpose: string | null;
  verificationCode: string;
  snapshot: Omit<CertificateSnapshot, "documentNo">;
}>;

type CertificateRepository = Readonly<{
  findBranch(branchId: string): Promise<CertificateBranch | null>;
  findStudent(studentId: string): Promise<CertificateStudent | null>;
  // The student's published annual results, oldest year first.
  findTranscriptYears(studentId: string): Promise<readonly TranscriptYearRow[]>;
  findBands(gradingScaleId: string): Promise<readonly TranscriptBand[]>;
  // Numbers and saves the certificate; returns the issue id.
  createCertificate(data: NewCertificate, actorId: string | null): Promise<string>;
  listCertificates(branchId: string): Promise<readonly CertificateRow[]>;
  findCertificate(issueId: string): Promise<CertificateRow | null>;
  markPrinted(issueId: string): Promise<number>;
  // False when it was already cancelled.
  cancelCertificate(issueId: string, reason: string, actorId: string | null): Promise<boolean>;
}>;

type IssueInput = Readonly<{
  kind: CertificateKind;
  studentId: string;
  conduct: string;
  purpose: string | null;
  exam: ExamDetails | null;
  // Transcripts: the years to print; null for every published year.
  academicYearIds: readonly string[] | null;
}>;

type CertificateView = Readonly<{
  id: string;
  documentNo: string;
  kind: CertificateKind;
  student: Readonly<{ id: string; studentNumber: string; fullName: string }>;
  issueDate: string;
  issuerName: string | null;
  printCount: number;
  cancelled: Readonly<{ at: string; reason: string }> | null;
  snapshot: CertificateSnapshot;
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
  // Years a transcript can show.
  transcriptYears: readonly Readonly<{
    academicYearId: string;
    academicYearName: string;
    className: string;
  }>[];
  // Why each kind cannot be issued now; null when it can.
  blocked: Readonly<Record<CertificateKind, string | null>>;
}>;

export type {
  AuditContext,
  CertificateBranch,
  CertificateKind,
  CertificateRepository,
  CertificateRow,
  CertificateSnapshot,
  CertificateStudent,
  CertificateView,
  ExamDetails,
  IssueInput,
  NewCertificate,
  StudentCheck,
  StudentEnrollment,
  Transcript,
  TranscriptBand,
  TranscriptSubject,
  TranscriptYear,
  TranscriptYearRow,
};
