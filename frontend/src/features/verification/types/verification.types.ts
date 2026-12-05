// Public document check (approved 2026-12-01). See docs/VERIFICATION.md.

type VerifyKind = "TESTIMONIAL" | "STUDENTSHIP" | "TRANSFER_CERTIFICATE" | "STUDENT_ID_CARD" | "STAFF_ID_CARD";

type VerifyStatus = "VALID" | "CANCELLED" | "REPLACED" | "EXPIRED";

type VerifyResult = Readonly<{
  status: VerifyStatus;
  kind: VerifyKind;
  number: string;
  issueDate: string;
  organizationName: string;
  branchName: string;
  holderName: string;
  detail: string | null;
  validUntil: string | null;
}>;

type VerifyQuery = Readonly<{ code: string } | { number: string; id: string }>;

const kindLabels: Readonly<Record<VerifyKind, string>> = {
  TESTIMONIAL: "Testimonial",
  STUDENTSHIP: "Studentship certificate",
  TRANSFER_CERTIFICATE: "Transfer certificate (TC)",
  STUDENT_ID_CARD: "Student ID card",
  STAFF_ID_CARD: "Staff ID card",
};

const statusText: Readonly<Record<VerifyStatus, Readonly<{ title: string; note: string; good: boolean }>>> = {
  VALID: { title: "Genuine", note: "This document was issued by the institution and is valid.", good: true },
  CANCELLED: {
    title: "Cancelled",
    note: "This document was issued but later cancelled by the institution. It is not valid.",
    good: false,
  },
  REPLACED: {
    title: "Replaced",
    note: "This card was reported lost or damaged and replaced by a new card. It is not valid.",
    good: false,
  },
  EXPIRED: { title: "Expired", note: "This card was genuine, but its validity period has ended.", good: false },
};

const queryString = (query: VerifyQuery): string => {
  const search = new URLSearchParams("code" in query ? { code: query.code } : { number: query.number, id: query.id });
  return search.toString();
};

// The check a QR link asks for: ?code=… or ?number=…&id=…; null otherwise.
const initialQuery = (params: Readonly<Record<string, string | string[] | undefined>>): VerifyQuery | null => {
  const one = (key: string, max: number): string => {
    const value = params[key];
    return typeof value === "string" ? value.trim().slice(0, max) : "";
  };
  const code = one("code", 20);
  if (code) return { code };
  const number = one("number", 30);
  const id = one("id", 40);
  return number && id ? { number, id } : null;
};

const displayDate = (value: string): string =>
  new Date(`${value.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export type { VerifyKind, VerifyQuery, VerifyResult, VerifyStatus };
export { displayDate, initialQuery, kindLabels, queryString, statusText };
