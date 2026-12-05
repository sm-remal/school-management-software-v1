// Public check of a printed document (approved 2026-12-01). See
// docs/VERIFICATION.md. Anyone can look up a testimonial or studentship
// certificate by its verification code, or a TC or ID card by its number plus
// the student ID or employee number. The answer shows only what proves the
// document: no date of birth, parents, phone, address or photo.

type VerifyKind =
  | "TESTIMONIAL"
  | "STUDENTSHIP"
  | "TRANSCRIPT"
  | "TRANSFER_CERTIFICATE"
  | "STUDENT_ID_CARD"
  | "STAFF_ID_CARD";

type VerifyStatus = "VALID" | "CANCELLED" | "REPLACED" | "EXPIRED";

type VerifyResult = Readonly<{
  status: VerifyStatus;
  kind: VerifyKind;
  number: string;
  issueDate: string;
  organizationName: string;
  branchName: string;
  holderName: string;
  // Class and year, the class left (TC) or the designation (staff card).
  detail: string | null;
  validUntil: string | null;
}>;

// A certificate or TC row. The snapshot is what was printed.
type DocumentHit = Readonly<{
  type: string;
  documentNo: string;
  issueDate: Date;
  cancelledAt: Date | null;
  studentNumber: string;
  snapshot: Readonly<Record<string, unknown>>;
}>;

type CardHit = Readonly<{
  holderType: "STUDENT" | "EMPLOYEE";
  cardNo: string;
  issuedAt: Date;
  validUntil: Date | null;
  replacedAt: Date | null;
  holderNumber: string;
  snapshot: Readonly<Record<string, unknown>>;
}>;

type VerificationRepository = Readonly<{
  // Testimonial and studentship certificates only.
  findByCode(code: string): Promise<DocumentHit | null>;
  // Certificates and TCs with this number, in every branch.
  findDocuments(documentNo: string): Promise<readonly DocumentHit[]>;
  // ID cards with this number, in every branch.
  findCards(cardNo: string): Promise<readonly CardHit[]>;
}>;

type VerifyQuery = Readonly<{
  code: string | null;
  number: string | null;
  id: string | null;
}>;

export type {
  CardHit,
  DocumentHit,
  VerificationRepository,
  VerifyKind,
  VerifyQuery,
  VerifyResult,
  VerifyStatus,
};
