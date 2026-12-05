import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import type {
  CardHit,
  DocumentHit,
  VerificationRepository,
  VerifyKind,
  VerifyQuery,
  VerifyResult,
} from "./verification.interface";

// Public document check. See docs/VERIFICATION.md. Codes and numbers must
// match exactly; a number also needs the holder's ID, because card and
// document numbers repeat across branches.

const certificateTypes = ["TESTIMONIAL", "STUDENTSHIP", "TRANSCRIPT"] as const;
const documentTypes = [...certificateTypes, "TRANSFER_CERTIFICATE"] as const;

const isoDate = (value: Date): string => value.toISOString().slice(0, 10);

const documentSelect = {
  type: true,
  documentNo: true,
  issueDate: true,
  cancelledAt: true,
  snapshot: true,
  request: { select: { student: { select: { studentNumber: true } } } },
} as const;

type DocumentRecord = {
  type: string;
  documentNo: string;
  issueDate: Date;
  cancelledAt: Date | null;
  snapshot: unknown;
  request: { student: { studentNumber: string } };
};

const toDocument = (row: DocumentRecord): DocumentHit => ({
  type: row.type,
  documentNo: row.documentNo,
  issueDate: row.issueDate,
  cancelledAt: row.cancelledAt,
  studentNumber: row.request.student.studentNumber,
  snapshot: (row.snapshot ?? {}) as Record<string, unknown>,
});

const prismaVerificationRepository: VerificationRepository = {
  async findByCode(code) {
    const row = await prisma.documentIssue.findUnique({
      where: { verificationCode: code },
      select: documentSelect,
    });
    return row && (certificateTypes as readonly string[]).includes(row.type)
      ? toDocument(row)
      : null;
  },
  async findDocuments(documentNo) {
    const rows = await prisma.documentIssue.findMany({
      where: { documentNo, type: { in: [...documentTypes] } },
      select: documentSelect,
    });
    return rows.map(toDocument);
  },
  async findCards(cardNo) {
    const rows = await prisma.idCard.findMany({
      where: { cardNo },
      select: {
        holderType: true,
        cardNo: true,
        issuedAt: true,
        validUntil: true,
        replacedAt: true,
        snapshot: true,
        student: { select: { studentNumber: true } },
        employee: { select: { employeeNo: true } },
      },
    });
    return rows.map((row) => ({
      holderType: row.holderType,
      cardNo: row.cardNo,
      issuedAt: row.issuedAt,
      validUntil: row.validUntil,
      replacedAt: row.replacedAt,
      holderNumber: row.student?.studentNumber ?? row.employee?.employeeNo ?? "",
      snapshot: (row.snapshot ?? {}) as Record<string, unknown>,
    }));
  },
};

// ------------------------------------------------------------ pure helpers

const text = (snapshot: Readonly<Record<string, unknown>>, key: string): string | null => {
  const value = snapshot[key];
  return typeof value === "string" && value.trim() !== "" ? value : null;
};

const join = (...parts: readonly (string | null)[]): string | null =>
  parts.filter((part): part is string => part !== null).join(", ") || null;

// "Class 4, section A, 2026"
const classLine = (snapshot: Readonly<Record<string, unknown>>): string | null => {
  const section = text(snapshot, "sectionName");
  return join(
    text(snapshot, "className"),
    section ? `section ${section}` : null,
    text(snapshot, "academicYearName"),
  );
};

const sameId = (left: string, right: string): boolean =>
  left.trim().toUpperCase() === right.trim().toUpperCase();

// "Class 3 (2025) to Class 4 (2026), 2 years" for a transcript.
const transcriptLine = (snapshot: Readonly<Record<string, unknown>>): string | null => {
  const transcript = snapshot.transcript;
  if (transcript === null || typeof transcript !== "object") return null;
  const years = (transcript as { years?: unknown }).years;
  if (!Array.isArray(years) || years.length === 0) return null;
  const label = (year: unknown) => {
    const entry = (year ?? {}) as Readonly<Record<string, unknown>>;
    return `${text(entry, "className") ?? "?"} (${text(entry, "academicYearName") ?? "?"})`;
  };
  return years.length === 1
    ? `${label(years[0])}, 1 year`
    : `${label(years[0])} to ${label(years.at(-1))}, ${years.length} years`;
};

const fromDocument = (hit: DocumentHit): VerifyResult => {
  const { snapshot } = hit;
  const leaving = text(snapshot, "leavingDate");
  const detail =
    hit.type === "TRANSFER_CERTIFICATE"
      ? join(classLine(snapshot), leaving ? `left on ${leaving}` : null)
      : hit.type === "TRANSCRIPT"
        ? transcriptLine(snapshot)
        : classLine(snapshot);
  return {
    status: hit.cancelledAt ? "CANCELLED" : "VALID",
    kind: hit.type as VerifyKind,
    number: hit.documentNo,
    issueDate: isoDate(hit.issueDate),
    organizationName: text(snapshot, "organizationName") ?? "",
    branchName: text(snapshot, "branchName") ?? "",
    holderName: text(snapshot, "fullName") ?? "",
    detail,
    validUntil: null,
  };
};

const fromCard = (hit: CardHit, today: string): VerifyResult => {
  const { snapshot } = hit;
  const validUntil = hit.validUntil ? isoDate(hit.validUntil) : null;
  return {
    status: hit.replacedAt ? "REPLACED" : validUntil && validUntil < today ? "EXPIRED" : "VALID",
    kind: hit.holderType === "STUDENT" ? "STUDENT_ID_CARD" : "STAFF_ID_CARD",
    number: hit.cardNo,
    issueDate: isoDate(hit.issuedAt),
    organizationName: text(snapshot, "organizationName") ?? "",
    branchName: text(snapshot, "branchName") ?? "",
    holderName: text(snapshot, "fullName") ?? "",
    detail:
      hit.holderType === "STUDENT"
        ? classLine(snapshot)
        : join(text(snapshot, "designationName"), text(snapshot, "departmentName")),
    validUntil,
  };
};

// One message for every miss, so a lookup does not reveal which part was wrong.
const notFound = () =>
  new AppError(404, "No document matches these details. Check them and try again.", {
    code: "VERIFICATION_NOT_FOUND",
  });

// ---------------------------------------------------------------- service

type VerificationServiceOptions = Readonly<{
  repository?: VerificationRepository;
  today?: () => string;
}>;

const createVerificationService = (options: VerificationServiceOptions = {}) => {
  const repository = options.repository ?? prismaVerificationRepository;
  const today =
    options.today ??
    (() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));

  const verify = async (query: VerifyQuery): Promise<VerifyResult> => {
    if (query.code) {
      const hit = await repository.findByCode(query.code);
      if (!hit) throw notFound();
      return fromDocument(hit);
    }
    const number = query.number ?? "";
    const id = query.id ?? "";
    if (number.startsWith("IDC-")) {
      const hits = (await repository.findCards(number)).filter((hit) =>
        sameId(hit.holderNumber, id),
      );
      if (hits.length !== 1) throw notFound();
      return fromCard(hits[0] as CardHit, today());
    }
    const hits = (await repository.findDocuments(number)).filter(
      (hit) =>
        sameId(hit.studentNumber, id) || sameId(text(hit.snapshot, "studentNumber") ?? "", id),
    );
    if (hits.length !== 1) throw notFound();
    return fromDocument(hits[0] as DocumentHit);
  };

  return { verify };
};

const verificationService = createVerificationService();

export type { VerificationServiceOptions };
export { createVerificationService, prismaVerificationRepository, verificationService };
