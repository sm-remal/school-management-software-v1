import { randomInt } from "node:crypto";
import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { nextSequenceValue } from "../../utility/numberSequence";
import { feePaymentService } from "../fee-payments/fee-payment.service";
import type {
  AuditContext,
  CertificateBranch,
  CertificateKind,
  CertificateRepository,
  CertificateRow,
  CertificateSnapshot,
  CertificateStudent,
  CertificateView,
  IssueInput,
  StudentCheck,
  StudentEnrollment,
  Transcript,
  TranscriptBand,
  TranscriptYearRow,
} from "./certificate.interface";

// Testimonial, studentship and transcript certificates (approved 2026-12-01).
// Issuing and printing need students.update; cancelling a wrong one
// students.approve. Unpaid fees only warn. See docs/CERTIFICATES.md.

const kinds: readonly CertificateKind[] = ["TESTIMONIAL", "STUDENTSHIP", "TRANSCRIPT"];
const prefixes: Readonly<Record<CertificateKind, string>> = {
  TESTIMONIAL: "TST",
  STUDENTSHIP: "STD",
  TRANSCRIPT: "TRN",
};
const decimal = (value: Prisma.Decimal | number): number => Number(value.toString());
const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);

// Eight letters without the easily confused 0/O and 1/I.
const codeLetters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const verificationCode = (): string =>
  Array.from({ length: 8 }, () => codeLetters[randomInt(codeLetters.length)]).join("");

const certificateSelect = {
  id: true,
  branchId: true,
  type: true,
  documentNo: true,
  issueDate: true,
  printCount: true,
  cancelledAt: true,
  cancellationReason: true,
  snapshot: true,
  issuer: { select: { name: true } },
  request: { select: { studentId: true } },
} as const;

type CertificateRecord = Prisma.DocumentIssueGetPayload<{ select: typeof certificateSelect }>;

const toRow = (row: CertificateRecord): CertificateRow => ({
  id: row.id,
  branchId: row.branchId,
  type: row.type,
  documentNo: row.documentNo,
  studentId: row.request.studentId,
  issueDate: row.issueDate,
  issuerName: row.issuer?.name ?? null,
  printCount: row.printCount,
  cancelledAt: row.cancelledAt,
  cancellationReason: row.cancellationReason,
  snapshot: row.snapshot as unknown as CertificateSnapshot,
});

const prismaCertificateRepository: CertificateRepository = {
  async findBranch(branchId) {
    const row = await prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        id: true,
        name: true,
        address: true,
        phone: true,
        organization: { select: { name: true } },
      },
    });
    return row
      ? {
          id: row.id,
          name: row.name,
          address: row.address,
          phone: row.phone,
          organizationName: row.organization.name,
        }
      : null;
  },
  async findStudent(studentId) {
    const row = await prisma.student.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        branchId: true,
        studentNumber: true,
        admissionDate: true,
        fullName: true,
        fullNameBn: true,
        gender: true,
        dateOfBirth: true,
        status: true,
        guardians: { select: { relation: true, guardian: { select: { name: true } } } },
        enrollments: {
          select: {
            status: true,
            rollNumber: true,
            startDate: true,
            endDate: true,
            academicYear: { select: { name: true } },
            class: { select: { name: true } },
            section: { select: { name: true } },
          },
          orderBy: { startDate: "desc" },
        },
      },
    });
    if (!row) return null;
    const nameOf = (relation: string) =>
      row.guardians.find((entry) => entry.relation === relation)?.guardian.name ?? null;
    return {
      id: row.id,
      branchId: row.branchId,
      studentNumber: row.studentNumber,
      admissionDate: row.admissionDate,
      fullName: row.fullName,
      fullNameBn: row.fullNameBn,
      gender: row.gender,
      dateOfBirth: row.dateOfBirth,
      status: row.status,
      fatherName: nameOf("FATHER"),
      motherName: nameOf("MOTHER"),
      enrollments: row.enrollments.map((entry) => ({
        status: entry.status,
        academicYearName: entry.academicYear.name,
        className: entry.class.name,
        sectionName: entry.section?.name ?? null,
        rollNumber: entry.rollNumber,
        startDate: entry.startDate,
        endDate: entry.endDate,
      })),
    };
  },
  async findTranscriptYears(studentId) {
    const rows = await prisma.annualResult.findMany({
      where: { studentId, status: "PUBLISHED" },
      select: {
        academicYearId: true,
        classId: true,
        gradingScaleId: true,
        totalMarks: true,
        gpa: true,
        grade: true,
        outcome: true,
        classRank: true,
        academicYear: { select: { name: true, startDate: true } },
        class: { select: { name: true } },
        section: { select: { name: true } },
        subjects: {
          select: {
            isFourth: true,
            weightedMarks: true,
            grade: true,
            gradePoint: true,
            failed: true,
            subject: { select: { name: true, code: true } },
          },
        },
      },
    });
    if (rows.length === 0) return [];
    const [enrollments, sizes] = await Promise.all([
      prisma.enrollment.findMany({
        where: { studentId, academicYearId: { in: rows.map((row) => row.academicYearId) } },
        select: { academicYearId: true, classId: true, rollNumber: true, startDate: true },
        orderBy: { startDate: "desc" },
      }),
      prisma.annualResult.groupBy({
        by: ["academicYearId", "classId"],
        where: {
          OR: rows.map((row) => ({ academicYearId: row.academicYearId, classId: row.classId })),
        },
        _count: { _all: true },
      }),
    ]);
    return rows
      .sort(
        (left, right) =>
          left.academicYear.startDate.getTime() - right.academicYear.startDate.getTime(),
      )
      .map((row) => ({
        academicYearId: row.academicYearId,
        gradingScaleId: row.gradingScaleId,
        academicYearName: row.academicYear.name,
        className: row.class.name,
        sectionName: row.section?.name ?? null,
        rollNumber:
          enrollments.find(
            (entry) => entry.academicYearId === row.academicYearId && entry.classId === row.classId,
          )?.rollNumber ?? null,
        totalMarks: decimal(row.totalMarks),
        gpa: decimal(row.gpa),
        grade: row.grade,
        outcome: row.outcome,
        classRank: row.classRank,
        classStudents:
          sizes.find(
            (size) => size.academicYearId === row.academicYearId && size.classId === row.classId,
          )?._count._all ?? 0,
        subjects: row.subjects
          .map((entry) => ({
            name: entry.subject.name,
            code: entry.subject.code,
            isFourth: entry.isFourth,
            weightedMarks: decimal(entry.weightedMarks),
            grade: entry.grade,
            gradePoint: decimal(entry.gradePoint),
            failed: entry.failed,
          }))
          // Main subjects first, then the 4th subject; each by code.
          .sort(
            (left, right) =>
              Number(left.isFourth) - Number(right.isFourth) || left.code.localeCompare(right.code),
          ),
      }));
  },
  async findBands(gradingScaleId) {
    const scale = await prisma.gradingScale.findUnique({
      where: { id: gradingScaleId },
      select: {
        grades: {
          select: { grade: true, minPercent: true, maxPercent: true, gradePoint: true },
          orderBy: { minPercent: "desc" },
        },
      },
    });
    return (scale?.grades ?? []).map((band) => ({
      grade: band.grade,
      minPercent: decimal(band.minPercent),
      maxPercent: decimal(band.maxPercent),
      gradePoint: band.gradePoint === null ? 0 : decimal(band.gradePoint),
    }));
  },
  async createCertificate(data, actorId) {
    return prisma.$transaction(async (tx) => {
      const serial = await nextSequenceValue(tx, data.kind, data.branchId, String(data.year));
      const documentNo = `${prefixes[data.kind]}-${data.year}-${String(serial).padStart(4, "0")}`;
      const now = new Date();
      const request = await tx.documentRequest.create({
        data: {
          branchId: data.branchId,
          studentId: data.studentId,
          type: data.kind,
          referenceNo: documentNo,
          status: "ISSUED",
          reason: data.purpose,
          approvedById: actorId,
          approvedAt: now,
        },
        select: { id: true },
      });
      const issue = await tx.documentIssue.create({
        data: {
          branchId: data.branchId,
          requestId: request.id,
          type: data.kind,
          documentNo,
          verificationCode: data.verificationCode,
          issuerId: actorId,
          issueDate: now,
          snapshot: { ...data.snapshot, documentNo } as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      return issue.id;
    }, transactionOptions);
  },
  async listCertificates(branchId) {
    const rows = await prisma.documentIssue.findMany({
      where: { branchId, type: { in: [...kinds] } },
      select: certificateSelect,
      orderBy: { issueDate: "desc" },
    });
    return rows.map(toRow);
  },
  async findCertificate(issueId) {
    const row = await prisma.documentIssue.findUnique({
      where: { id: issueId },
      select: certificateSelect,
    });
    return row ? toRow(row) : null;
  },
  async markPrinted(issueId) {
    const row = await prisma.documentIssue.update({
      where: { id: issueId },
      data: { printCount: { increment: 1 } },
      select: { printCount: true },
    });
    return row.printCount;
  },
  async cancelCertificate(issueId, reason, actorId) {
    return prisma.$transaction(async (tx) => {
      const cancelled = await tx.documentIssue.updateMany({
        where: { id: issueId, cancelledAt: null },
        data: { cancelledAt: new Date(), cancelledById: actorId, cancellationReason: reason },
      });
      if (cancelled.count !== 1) return false;
      const issue = await tx.documentIssue.findUniqueOrThrow({
        where: { id: issueId },
        select: { requestId: true },
      });
      await tx.documentRequest.update({
        where: { id: issue.requestId },
        data: { status: "CANCELLED" },
      });
      return true;
    }, transactionOptions);
  },
};

// ------------------------------------------------------------ pure helpers

const isKind = (type: string): type is CertificateKind =>
  (kinds as readonly string[]).includes(type);

const toView = (row: CertificateRow): CertificateView => ({
  id: row.id,
  documentNo: row.documentNo,
  kind: row.snapshot.kind,
  student: {
    id: row.studentId,
    studentNumber: row.snapshot.studentNumber,
    fullName: row.snapshot.fullName,
  },
  issueDate: isoDate(row.issueDate),
  issuerName: row.issuerName,
  printCount: row.printCount,
  cancelled:
    row.cancelledAt && row.cancellationReason
      ? { at: row.cancelledAt.toISOString(), reason: row.cancellationReason }
      : null,
  snapshot: row.snapshot,
});

const activeEnrollment = (student: CertificateStudent): StudentEnrollment | null =>
  student.status === "ACTIVE"
    ? (student.enrollments.find((entry) => entry.status === "ACTIVE") ?? null)
    : null;

// Why a kind cannot be issued for the student now; null when it can.
const blockedFor = (
  kind: CertificateKind,
  student: CertificateStudent,
  transcriptYears: readonly TranscriptYearRow[],
): string | null => {
  if (kind === "STUDENTSHIP") {
    return activeEnrollment(student)
      ? null
      : `${student.fullName} is not an active student with a current class`;
  }
  if (kind === "TRANSCRIPT") {
    return transcriptYears.length > 0 ? null : `${student.fullName} has no published annual result`;
  }
  return student.enrollments.length > 0
    ? null
    : `${student.fullName} was never enrolled in a class`;
};

// The transcript part: the chosen published years (all of them when none are
// chosen) without their ids.
const transcriptOf = (
  years: readonly TranscriptYearRow[],
  bands: readonly TranscriptBand[],
): Transcript => ({
  years: years.map(({ academicYearId: _id, gradingScaleId: _scale, ...year }) => year),
  bands,
});

// What the certificate prints. The class is the current one, or the last one
// for a student who has left.
const certificateSnapshot = (
  kind: CertificateKind,
  branch: CertificateBranch,
  student: CertificateStudent,
  details: Readonly<{
    issueDate: string;
    verificationCode: string;
    conduct: string;
    purpose: string | null;
    exam: IssueInput["exam"];
    transcript?: Transcript | null;
  }>,
): Omit<CertificateSnapshot, "documentNo"> => {
  const current = activeEnrollment(student);
  const enrollment = current ?? student.enrollments[0];
  const first = student.enrollments.at(-1);
  const studyFrom = student.admissionDate ?? first?.startDate ?? null;
  const ended = student.enrollments
    .map((entry) => entry.endDate)
    .filter((value): value is Date => value !== null)
    .sort((left, right) => right.getTime() - left.getTime())[0];
  return {
    kind,
    verificationCode: details.verificationCode,
    issueDate: details.issueDate,
    organizationName: branch.organizationName,
    branchName: branch.name,
    branchAddress: branch.address,
    branchPhone: branch.phone,
    studentNumber: student.studentNumber,
    fullName: student.fullName,
    fullNameBn: student.fullNameBn,
    gender: student.gender,
    fatherName: student.fatherName,
    motherName: student.motherName,
    dateOfBirth: student.dateOfBirth ? isoDate(student.dateOfBirth) : null,
    academicYearName: enrollment?.academicYearName ?? "",
    className: enrollment?.className ?? "",
    sectionName: enrollment?.sectionName ?? null,
    rollNumber: enrollment?.rollNumber ?? null,
    studyFrom: studyFrom ? isoDate(studyFrom) : "",
    studyTo: current ? null : ended ? isoDate(ended) : null,
    conduct: details.conduct,
    purpose: details.purpose,
    exam: kind === "TESTIMONIAL" ? details.exam : null,
    transcript: kind === "TRANSCRIPT" ? (details.transcript ?? null) : null,
  };
};

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string) =>
  new AppError(status, message, { code });

const isUniqueConflict = (value: unknown): boolean =>
  value instanceof Prisma.PrismaClientKnownRequestError && value.code === "P2002";

// ---------------------------------------------------------------- service

type CertificateServiceOptions = Readonly<{
  repository?: CertificateRepository;
  audit?: AuditServiceOptions;
  today?: () => string;
  code?: () => string;
  // A student's unpaid fees in a branch, in taka.
  duesOf?: (branchId: string, studentId: string) => Promise<number>;
}>;

const createCertificateService = (options: CertificateServiceOptions = {}) => {
  const repository = options.repository ?? prismaCertificateRepository;
  const today =
    options.today ??
    (() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));
  const code = options.code ?? verificationCode;
  const duesOf =
    options.duesOf ??
    (async (branchId: string, studentId: string) =>
      (await feePaymentService.dues(branchId, studentId)).totalDue);

  const audit = (
    action: string,
    context: AuditContext,
    branchId: string,
    issueId: string,
    after: Record<string, unknown>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "students",
        branchId,
        entityType: "DocumentIssue",
        entityId: issueId,
        afterData: after,
      },
      options.audit,
    );

  const branchOf = async (branchId: string) => {
    const branch = await repository.findBranch(branchId);
    if (!branch) throw error(404, "BRANCH_NOT_FOUND", "The branch was not found");
    return branch;
  };

  const studentIn = async (branchId: string, studentId: string) => {
    const student = await repository.findStudent(studentId);
    if (!student || student.branchId !== branchId) {
      throw error(404, "STUDENT_NOT_FOUND", "The student was not found in this branch");
    }
    return student;
  };

  const certificateIn = async (branchId: string, issueId: string) => {
    const row = await repository.findCertificate(issueId);
    if (!row || row.branchId !== branchId || !isKind(row.type)) {
      throw error(404, "CERTIFICATE_NOT_FOUND", "The certificate was not found");
    }
    return row;
  };

  const check = async (branchId: string, studentId: string): Promise<StudentCheck> => {
    const student = await studentIn(branchId, studentId);
    const years = await repository.findTranscriptYears(student.id);
    const enrollment = activeEnrollment(student) ?? student.enrollments[0] ?? null;
    return {
      student: {
        id: student.id,
        studentNumber: student.studentNumber,
        fullName: student.fullName,
        status: student.status,
        className: enrollment?.className ?? null,
        sectionName: enrollment?.sectionName ?? null,
        rollNumber: enrollment?.rollNumber ?? null,
        academicYearName: enrollment?.academicYearName ?? null,
      },
      dues: await duesOf(branchId, studentId),
      transcriptYears: years.map((year) => ({
        academicYearId: year.academicYearId,
        academicYearName: year.academicYearName,
        className: year.className,
      })),
      blocked: {
        TESTIMONIAL: blockedFor("TESTIMONIAL", student, years),
        STUDENTSHIP: blockedFor("STUDENTSHIP", student, years),
        TRANSCRIPT: blockedFor("TRANSCRIPT", student, years),
      },
    };
  };

  const list = async (branchId: string) => {
    await branchOf(branchId);
    return (await repository.listCertificates(branchId)).map(toView);
  };

  const issue = async (
    branchId: string,
    input: IssueInput,
    context: AuditContext,
  ): Promise<CertificateView> => {
    const branch = await branchOf(branchId);
    const student = await studentIn(branchId, input.studentId);
    const published =
      input.kind === "TRANSCRIPT" ? await repository.findTranscriptYears(student.id) : [];
    const blocked = blockedFor(input.kind, student, published);
    if (blocked) throw error(409, "CERTIFICATE_NOT_ALLOWED", blocked);
    let transcript: Transcript | null = null;
    if (input.kind === "TRANSCRIPT") {
      const chosen = input.academicYearIds;
      if (chosen?.some((id) => !published.some((year) => year.academicYearId === id))) {
        throw error(
          409,
          "CERTIFICATE_NOT_ALLOWED",
          "A chosen year has no published annual result for this student",
        );
      }
      const years = chosen
        ? published.filter((year) => chosen.includes(year.academicYearId))
        : published;
      if (years.length === 0) {
        throw error(409, "CERTIFICATE_NOT_ALLOWED", "Choose at least one year");
      }
      const scaleId = years.at(-1)?.gradingScaleId ?? null;
      transcript = transcriptOf(years, scaleId ? await repository.findBands(scaleId) : []);
    }
    const issueDate = today();
    const conduct = input.conduct.trim() || "Good";
    const purpose = input.purpose?.trim() || null;
    // A clash of verification codes is very unlikely; try a new one.
    for (let attempt = 1; ; attempt += 1) {
      const verification = code();
      try {
        const issueId = await repository.createCertificate(
          {
            branchId,
            studentId: student.id,
            kind: input.kind,
            year: Number(issueDate.slice(0, 4)),
            purpose,
            verificationCode: verification,
            snapshot: certificateSnapshot(input.kind, branch, student, {
              issueDate,
              verificationCode: verification,
              conduct,
              purpose,
              exam: input.exam,
              transcript,
            }),
          },
          context.actorId,
        );
        const row = await certificateIn(branchId, issueId);
        await audit("CERTIFICATE_ISSUED", context, branchId, issueId, {
          certificate: row.documentNo,
          kind: input.kind,
          student: student.studentNumber,
          purpose,
        });
        return toView(row);
      } catch (caught) {
        if (!isUniqueConflict(caught) || attempt >= 3) throw caught;
      }
    }
  };

  // The certificate to print: a later print is a duplicate copy.
  const print = async (branchId: string, issueId: string, context: AuditContext) => {
    const row = await certificateIn(branchId, issueId);
    if (row.cancelledAt)
      throw error(409, "CERTIFICATE_CANCELLED", "This certificate was cancelled");
    const printCount = await repository.markPrinted(issueId);
    if (printCount > 1) {
      await audit("CERTIFICATE_REPRINTED", context, branchId, issueId, {
        certificate: row.documentNo,
        copy: printCount,
      });
    }
    return { ...toView({ ...row, printCount }), duplicate: printCount > 1 };
  };

  const cancel = async (
    branchId: string,
    issueId: string,
    reason: string,
    context: AuditContext,
  ) => {
    const row = await certificateIn(branchId, issueId);
    if (
      row.cancelledAt ||
      !(await repository.cancelCertificate(issueId, reason.trim(), context.actorId))
    ) {
      throw error(409, "CERTIFICATE_CANCELLED", "This certificate is already cancelled");
    }
    await audit("CERTIFICATE_CANCELLED", context, branchId, issueId, {
      certificate: row.documentNo,
      student: row.snapshot.studentNumber,
      reason: reason.trim(),
    });
    return toView((await repository.findCertificate(issueId)) as CertificateRow);
  };

  return { cancel, check, issue, list, print };
};

const certificateService = createCertificateService();

export type { CertificateServiceOptions };
export {
  certificateService,
  certificateSnapshot,
  createCertificateService,
  prismaCertificateRepository,
  verificationCode,
};
