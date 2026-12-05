import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { formatSequenceNumber, nextSequenceValue } from "../../utility/numberSequence";
import { feePaymentService } from "../fee-payments/fee-payment.service";
import type {
  AcceptInput,
  ApproveInput,
  AuditContext,
  CertificateRow,
  CertificateView,
  LeavingInput,
  NewTc,
  RequestInput,
  StudentCheck,
  TcSnapshot,
  TransferBranch,
  TransferRepository,
  TransferRow,
  TransferStudent,
  TransferView,
} from "./transfer.interface";

// Transfers and Transfer Certificates (client decision 30, 2026-11-25).
// - A leaving TC makes the student LEFT and their enrollment WITHDRAWN.
// - A transfer: the old branch requests it (students.update) and approves it
//   (students.approve), which issues the TC and puts the enrollment on
//   TRANSFER_PENDING; the new branch accepts (students.approve), which makes a
//   new student record there with a new number and copied guardians, or
//   rejects. The old record becomes TRANSFERRED_WITHIN_ORG; each branch keeps
//   its own history.
// - A TC needs no unpaid fees, unless someone with fees.approve waives that
//   with a reason (audited, not printed). Numbers are TC-YYYY-NNNN per branch.
// See docs/TRANSFERS.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const laterOf = (left: Date, right: Date): Date =>
  left.getTime() >= right.getTime() ? left : right;

const transferSelect = {
  id: true,
  studentId: true,
  fromBranchId: true,
  toBranchId: true,
  fromEnrollmentId: true,
  status: true,
  effectiveDate: true,
  reason: true,
  requestedAt: true,
  approvedAt: true,
  completedAt: true,
  closedAt: true,
  closedReason: true,
  tcIssueId: true,
  student: { select: { studentNumber: true, fullName: true } },
  fromBranch: { select: { name: true } },
  toBranch: { select: { name: true } },
  requestedBy: { select: { name: true } },
  approvedBy: { select: { name: true } },
  closedBy: { select: { name: true } },
  tcIssue: { select: { documentNo: true } },
  toStudent: { select: { studentNumber: true } },
} as const;

type TransferRecord = Prisma.StudentTransferGetPayload<{ select: typeof transferSelect }>;

const toTransfer = (row: TransferRecord): TransferRow => ({
  id: row.id,
  studentId: row.studentId,
  studentNumber: row.student.studentNumber,
  fullName: row.student.fullName,
  fromBranchId: row.fromBranchId,
  fromBranchName: row.fromBranch.name,
  toBranchId: row.toBranchId,
  toBranchName: row.toBranch.name,
  fromEnrollmentId: row.fromEnrollmentId,
  status: row.status,
  effectiveDate: row.effectiveDate,
  reason: row.reason,
  requestedAt: row.requestedAt,
  requestedByName: row.requestedBy.name,
  approvedAt: row.approvedAt,
  approvedByName: row.approvedBy?.name ?? null,
  tcIssueId: row.tcIssueId,
  tcNumber: row.tcIssue?.documentNo ?? null,
  completedAt: row.completedAt,
  toStudentNumber: row.toStudent?.studentNumber ?? null,
  closedAt: row.closedAt,
  closedByName: row.closedBy?.name ?? null,
  closedReason: row.closedReason,
});

const certificateSelect = {
  id: true,
  branchId: true,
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

const toCertificate = (row: CertificateRecord): CertificateRow => ({
  id: row.id,
  branchId: row.branchId,
  documentNo: row.documentNo,
  studentId: row.request.studentId,
  issueDate: row.issueDate,
  issuerName: row.issuer?.name ?? null,
  printCount: row.printCount,
  cancelledAt: row.cancelledAt,
  cancellationReason: row.cancellationReason,
  snapshot: row.snapshot as unknown as TcSnapshot,
});

type Tx = Prisma.TransactionClient;

// Numbers and saves a TC (a DocumentRequest and its DocumentIssue).
const createTc = async (tx: Tx, data: NewTc, actorId: string | null): Promise<string> => {
  const serial = await nextSequenceValue(
    tx,
    "TRANSFER_CERTIFICATE",
    data.branchId,
    String(data.year),
  );
  const documentNo = `TC-${data.year}-${String(serial).padStart(4, "0")}`;
  const now = new Date();
  const request = await tx.documentRequest.create({
    data: {
      branchId: data.branchId,
      studentId: data.studentId,
      type: "TRANSFER_CERTIFICATE",
      referenceNo: documentNo,
      status: "ISSUED",
      reason: data.reason,
      payload: data.payload as Prisma.InputJsonValue,
      approvedById: actorId,
      approvedAt: now,
    },
    select: { id: true },
  });
  const issue = await tx.documentIssue.create({
    data: {
      branchId: data.branchId,
      requestId: request.id,
      type: "TRANSFER_CERTIFICATE",
      documentNo,
      issuerId: actorId,
      issueDate: now,
      snapshot: { ...data.snapshot, documentNo } as Prisma.InputJsonValue,
    },
    select: { id: true },
  });
  return issue.id;
};

const cancelTc = async (tx: Tx, issueId: string, reason: string, actorId: string | null) => {
  const issue = await tx.documentIssue.update({
    where: { id: issueId },
    data: { cancelledAt: new Date(), cancelledById: actorId, cancellationReason: reason },
    select: { requestId: true },
  });
  await tx.documentRequest.update({
    where: { id: issue.requestId },
    data: { status: "CANCELLED" },
  });
};

const prismaTransferRepository: TransferRepository = {
  async findBranch(branchId) {
    const row = await prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        id: true,
        code: true,
        name: true,
        address: true,
        phone: true,
        status: true,
        organization: { select: { name: true } },
      },
    });
    return row
      ? {
          id: row.id,
          code: row.code,
          name: row.name,
          address: row.address,
          phone: row.phone,
          status: row.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
          organizationName: row.organization.name,
        }
      : null;
  },
  async otherBranches(branchId) {
    return prisma.branch.findMany({
      where: { id: { not: branchId }, status: "ACTIVE" },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  },
  async findStudent(studentId) {
    const row = await prisma.student.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        branchId: true,
        studentNumber: true,
        admissionNo: true,
        admissionDate: true,
        fullName: true,
        fullNameBn: true,
        dateOfBirth: true,
        status: true,
        guardians: { select: { relation: true, guardian: { select: { name: true } } } },
        enrollments: {
          where: { status: { in: ["ACTIVE", "TRANSFER_PENDING"] } },
          select: {
            id: true,
            status: true,
            academicYearId: true,
            rollNumber: true,
            startDate: true,
            academicYear: { select: { name: true } },
            class: { select: { name: true } },
            section: { select: { name: true } },
          },
        },
      },
    });
    if (!row) return null;
    const enrollment = row.enrollments[0];
    const nameOf = (relation: string) =>
      row.guardians.find((entry) => entry.relation === relation)?.guardian.name ?? null;
    return {
      id: row.id,
      branchId: row.branchId,
      studentNumber: row.studentNumber,
      admissionNo: row.admissionNo,
      admissionDate: row.admissionDate,
      fullName: row.fullName,
      fullNameBn: row.fullNameBn,
      dateOfBirth: row.dateOfBirth,
      status: row.status,
      fatherName: nameOf("FATHER"),
      motherName: nameOf("MOTHER"),
      enrollment: enrollment
        ? {
            id: enrollment.id,
            status: enrollment.status,
            academicYearId: enrollment.academicYearId,
            academicYearName: enrollment.academicYear.name,
            className: enrollment.class.name,
            sectionName: enrollment.section?.name ?? null,
            rollNumber: enrollment.rollNumber,
            startDate: enrollment.startDate,
          }
        : null,
    };
  },
  async openTransfer(studentId) {
    const row = await prisma.studentTransfer.findFirst({
      where: { studentId, status: { in: ["REQUESTED", "UNDER_REVIEW", "APPROVED"] } },
      select: transferSelect,
    });
    return row ? toTransfer(row) : null;
  },
  async issueLeavingTc(data, actorId) {
    return prisma.$transaction(async (tx) => {
      const enrollment = await tx.enrollment.findUnique({
        where: { id: data.enrollmentId },
        select: { startDate: true },
      });
      if (!enrollment) return null;
      const withdrawn = await tx.enrollment.updateMany({
        where: { id: data.enrollmentId, status: "ACTIVE" },
        data: { status: "WITHDRAWN", endDate: laterOf(data.leavingDate, enrollment.startDate) },
      });
      const left = await tx.student.updateMany({
        where: { id: data.studentId, status: "ACTIVE" },
        data: { status: "LEFT" },
      });
      if (withdrawn.count !== 1 || left.count !== 1) {
        throw new AppError(409, "The student changed meanwhile. Load the page again.", {
          code: "TRANSFER_CHANGED",
        });
      }
      return createTc(tx, data, actorId);
    }, transactionOptions);
  },
  async createTransfer(data, actorId) {
    const row = await prisma.studentTransfer.create({
      data: { ...data, status: "REQUESTED", requestedById: actorId },
      select: { id: true },
    });
    return row.id;
  },
  async findTransfer(transferId) {
    const row = await prisma.studentTransfer.findUnique({
      where: { id: transferId },
      select: transferSelect,
    });
    return row ? toTransfer(row) : null;
  },
  async listTransfers(branchId, direction) {
    const rows = await prisma.studentTransfer.findMany({
      where:
        direction === "out"
          ? { fromBranchId: branchId }
          : { toBranchId: branchId, status: { in: ["APPROVED", "COMPLETED", "REJECTED"] } },
      select: transferSelect,
      orderBy: { requestedAt: "desc" },
    });
    return rows.map(toTransfer);
  },
  async approveTransfer(transferId, tc, actorId) {
    return prisma.$transaction(async (tx) => {
      const transfer = await tx.studentTransfer.findUnique({
        where: { id: transferId },
        select: { status: true, fromEnrollmentId: true },
      });
      if (transfer?.status !== "REQUESTED" || !transfer.fromEnrollmentId) return null;
      const pending = await tx.enrollment.updateMany({
        where: { id: transfer.fromEnrollmentId, status: "ACTIVE" },
        data: { status: "TRANSFER_PENDING" },
      });
      if (pending.count !== 1) return null;
      const issueId = await createTc(tx, tc, actorId);
      const approved = await tx.studentTransfer.updateMany({
        where: { id: transferId, status: "REQUESTED" },
        data: {
          status: "APPROVED",
          approvedById: actorId,
          approvedAt: new Date(),
          tcIssueId: issueId,
        },
      });
      if (approved.count !== 1) {
        throw new AppError(409, "The transfer changed meanwhile. Load the page again.", {
          code: "TRANSFER_CHANGED",
        });
      }
      return issueId;
    }, transactionOptions);
  },
  async closeTransfer(transferId, data, actorId) {
    return prisma.$transaction(async (tx) => {
      const transfer = await tx.studentTransfer.findUnique({
        where: { id: transferId },
        select: { status: true, tcIssueId: true, fromEnrollmentId: true },
      });
      if (!transfer || (transfer.status !== "REQUESTED" && transfer.status !== "APPROVED"))
        return false;
      const closed = await tx.studentTransfer.updateMany({
        where: { id: transferId, status: transfer.status },
        data: {
          status: data.status,
          closedAt: new Date(),
          closedById: actorId,
          closedReason: data.reason,
        },
      });
      if (closed.count !== 1) return false;
      if (transfer.status === "APPROVED") {
        if (transfer.tcIssueId) await cancelTc(tx, transfer.tcIssueId, data.reason, actorId);
        if (transfer.fromEnrollmentId) {
          await tx.enrollment.updateMany({
            where: { id: transfer.fromEnrollmentId, status: "TRANSFER_PENDING" },
            data: { status: "ACTIVE" },
          });
        }
      }
      return true;
    }, transactionOptions);
  },
  async findPlace(data) {
    const [academicYear, klass, section] = await Promise.all([
      prisma.academicYear.findUnique({
        where: { id: data.academicYearId },
        select: {
          id: true,
          branchId: true,
          name: true,
          status: true,
          startDate: true,
          endDate: true,
        },
      }),
      prisma.class.findUnique({
        where: { id: data.classId },
        select: { id: true, branchId: true, name: true, status: true },
      }),
      data.sectionId
        ? prisma.section.findUnique({
            where: { id: data.sectionId },
            select: { id: true, classId: true, academicYearId: true, name: true },
          })
        : null,
    ]);
    return { academicYear, class: klass, section };
  },
  async completeTransfer(transferId, plan) {
    return prisma.$transaction(async (tx) => {
      const transfer = await tx.studentTransfer.findUnique({
        where: { id: transferId },
        select: { status: true, studentId: true, fromEnrollmentId: true, effectiveDate: true },
      });
      if (transfer?.status !== "APPROVED" || !transfer.fromEnrollmentId) return null;
      const old = await tx.student.findUniqueOrThrow({
        where: { id: transfer.studentId },
        select: {
          admissionNo: true,
          admissionDate: true,
          firstName: true,
          lastName: true,
          fullName: true,
          fullNameBn: true,
          residentialStatus: true,
          isHifz: true,
          legacyStudentNo: true,
          dateOfBirth: true,
          gender: true,
          bloodGroup: true,
          religion: true,
          nationality: true,
          nationalId: true,
          birthCertificateNo: true,
          birthCertificateHash: true,
          phone: true,
          email: true,
          presentAddress: true,
          permanentAddress: true,
          branch: { select: { name: true } },
          guardians: {
            select: {
              relation: true,
              isPrimary: true,
              isEmergency: true,
              guardian: {
                select: {
                  name: true,
                  phone: true,
                  email: true,
                  occupation: true,
                  nationalId: true,
                  address: true,
                },
              },
            },
          },
        },
      });
      const year = plan.startDate.getUTCFullYear();
      const serial = await nextSequenceValue(tx, "STUDENT", plan.toBranchId, String(year));
      const studentNumber = formatSequenceNumber(plan.toBranchCode, year, serial);
      const { branch, guardians, ...profile } = old;
      const created = await tx.student.create({
        data: {
          ...profile,
          branchId: plan.toBranchId,
          studentNumber,
          previousSchool: `${branch.name} (transfer)`,
          status: "ACTIVE",
        },
        select: { id: true },
      });
      for (const entry of guardians) {
        // The same guardian (phone and name) in the new branch is reused.
        const existing = entry.guardian.phone
          ? await tx.guardian.findFirst({
              where: {
                branchId: plan.toBranchId,
                phone: entry.guardian.phone,
                name: { equals: entry.guardian.name, mode: "insensitive" },
              },
              select: { id: true },
            })
          : null;
        const guardianId =
          existing?.id ??
          (
            await tx.guardian.create({
              data: { branchId: plan.toBranchId, ...entry.guardian },
              select: { id: true },
            })
          ).id;
        await tx.studentGuardian.create({
          data: {
            studentId: created.id,
            guardianId,
            relation: entry.relation,
            isPrimary: entry.isPrimary,
            isEmergency: entry.isEmergency,
          },
        });
      }
      const enrollment = await tx.enrollment.create({
        data: {
          branchId: plan.toBranchId,
          studentId: created.id,
          academicYearId: plan.academicYearId,
          classId: plan.classId,
          sectionId: plan.sectionId,
          rollNumber: plan.rollNumber,
          status: "ACTIVE",
          startDate: plan.startDate,
        },
        select: { id: true },
      });
      const oldEnrollment = await tx.enrollment.findUniqueOrThrow({
        where: { id: transfer.fromEnrollmentId },
        select: { startDate: true },
      });
      const leaving = transfer.effectiveDate ?? plan.startDate;
      const moved = await tx.enrollment.updateMany({
        where: { id: transfer.fromEnrollmentId, status: "TRANSFER_PENDING" },
        data: { status: "TRANSFERRED", endDate: laterOf(leaving, oldEnrollment.startDate) },
      });
      if (moved.count !== 1) {
        throw new AppError(409, "The transfer changed meanwhile. Load the page again.", {
          code: "TRANSFER_CHANGED",
        });
      }
      await tx.student.update({
        where: { id: transfer.studentId },
        data: { status: "TRANSFERRED_WITHIN_ORG" },
      });
      await tx.studentTransfer.update({
        where: { id: transferId },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
          toStudentId: created.id,
          toEnrollmentId: enrollment.id,
          toClassId: plan.classId,
          toSectionId: plan.sectionId,
        },
      });
      return studentNumber;
    }, transactionOptions);
  },
  async listCertificates(branchId) {
    const rows = await prisma.documentIssue.findMany({
      where: { branchId, type: "TRANSFER_CERTIFICATE" },
      select: certificateSelect,
      orderBy: { issueDate: "desc" },
    });
    return rows.map(toCertificate);
  },
  async findCertificate(issueId) {
    const row = await prisma.documentIssue.findUnique({
      where: { id: issueId },
      select: certificateSelect,
    });
    return row ? toCertificate(row) : null;
  },
  async markPrinted(issueId) {
    const row = await prisma.documentIssue.update({
      where: { id: issueId },
      data: { printCount: { increment: 1 } },
      select: { printCount: true },
    });
    return row.printCount;
  },
  async cancelLeavingTc(issueId, reason, actorId) {
    return prisma.$transaction(async (tx) => {
      const issue = await tx.documentIssue.findUnique({
        where: { id: issueId },
        select: { cancelledAt: true, request: { select: { studentId: true, payload: true } } },
      });
      const payload = issue?.request.payload as { kind?: string; enrollmentId?: string } | null;
      if (!issue || issue.cancelledAt || payload?.kind !== "LEAVING" || !payload.enrollmentId)
        return false;
      const student = await tx.student.updateMany({
        where: { id: issue.request.studentId, status: "LEFT" },
        data: { status: "ACTIVE" },
      });
      const enrollment = await tx.enrollment.updateMany({
        where: { id: payload.enrollmentId, status: "WITHDRAWN" },
        data: { status: "ACTIVE", endDate: null },
      });
      if (student.count !== 1 || enrollment.count !== 1) {
        throw new AppError(
          409,
          "The student's record changed after the TC, so it cannot be undone here.",
          { code: "TRANSFER_CHANGED" },
        );
      }
      await cancelTc(tx, issueId, reason, actorId);
      return true;
    }, transactionOptions);
  },
};

// ------------------------------------------------------------ pure helpers

const toTransferView = (row: TransferRow): TransferView => ({
  id: row.id,
  student: { id: row.studentId, studentNumber: row.studentNumber, fullName: row.fullName },
  fromBranch: { id: row.fromBranchId, name: row.fromBranchName },
  toBranch: { id: row.toBranchId, name: row.toBranchName },
  status: row.status,
  effectiveDate: row.effectiveDate ? isoDate(row.effectiveDate) : null,
  reason: row.reason,
  requestedAt: row.requestedAt.toISOString(),
  requestedByName: row.requestedByName,
  approvedAt: row.approvedAt?.toISOString() ?? null,
  approvedByName: row.approvedByName,
  tc: row.tcIssueId && row.tcNumber ? { id: row.tcIssueId, documentNo: row.tcNumber } : null,
  completedAt: row.completedAt?.toISOString() ?? null,
  toStudentNumber: row.toStudentNumber,
  closedAt: row.closedAt?.toISOString() ?? null,
  closedByName: row.closedByName,
  closedReason: row.closedReason,
});

const toCertificateView = (row: CertificateRow): CertificateView => ({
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

// What a TC prints for a student leaving their current enrollment.
const tcSnapshot = (
  kind: "LEAVING" | "TRANSFER",
  branch: TransferBranch,
  student: TransferStudent,
  details: Readonly<{
    leavingDate: string;
    reason: string;
    conduct: string;
    toBranchName: string | null;
    issueDate: string;
  }>,
): Omit<TcSnapshot, "documentNo"> => {
  const enrollment = student.enrollment;
  return {
    kind,
    issueDate: details.issueDate,
    organizationName: branch.organizationName,
    branchName: branch.name,
    branchAddress: branch.address,
    branchPhone: branch.phone,
    studentNumber: student.studentNumber,
    admissionNo: student.admissionNo,
    admissionDate: student.admissionDate ? isoDate(student.admissionDate) : null,
    fullName: student.fullName,
    fullNameBn: student.fullNameBn,
    fatherName: student.fatherName,
    motherName: student.motherName,
    dateOfBirth: student.dateOfBirth ? isoDate(student.dateOfBirth) : null,
    academicYearName: enrollment?.academicYearName ?? "",
    className: enrollment?.className ?? "",
    sectionName: enrollment?.sectionName ?? null,
    rollNumber: enrollment?.rollNumber ?? null,
    leavingDate: details.leavingDate,
    reason: details.reason,
    conduct: details.conduct,
    toBranchName: details.toBranchName,
  };
};

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const changed = () =>
  error(409, "TRANSFER_CHANGED", "This changed meanwhile. Load the page again.");
const transferNotFound = () => error(404, "TRANSFER_NOT_FOUND", "The transfer was not found");

const isUniqueConflict = (value: unknown): boolean =>
  value instanceof Prisma.PrismaClientKnownRequestError && value.code === "P2002";

// ---------------------------------------------------------------- service

type TransferServiceOptions = Readonly<{
  repository?: TransferRepository;
  audit?: AuditServiceOptions;
  today?: () => string;
  // A student's unpaid fees in a branch, in taka.
  duesOf?: (branchId: string, studentId: string) => Promise<number>;
}>;

type Waiver = Readonly<{ reason: string | null; allowed: boolean }>;

const createTransferService = (options: TransferServiceOptions = {}) => {
  const repository = options.repository ?? prismaTransferRepository;
  const today =
    options.today ??
    (() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));
  const duesOf =
    options.duesOf ??
    (async (branchId: string, studentId: string) =>
      (await feePaymentService.dues(branchId, studentId)).totalDue);

  const audit = (
    action: string,
    context: AuditContext,
    branchId: string,
    entityType: string,
    entityId: string,
    data: Readonly<{ before?: Record<string, unknown>; after?: Record<string, unknown> }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "students",
        branchId,
        entityType,
        entityId,
        ...(data.before ? { beforeData: data.before } : {}),
        ...(data.after ? { afterData: data.after } : {}),
      },
      options.audit,
    );

  const branchOf = async (branchId: string): Promise<TransferBranch> => {
    const branch = await repository.findBranch(branchId);
    if (!branch) throw error(404, "BRANCH_NOT_FOUND", "The branch was not found");
    return branch;
  };

  const studentIn = async (branchId: string, studentId: string): Promise<TransferStudent> => {
    const student = await repository.findStudent(studentId);
    if (!student || student.branchId !== branchId) {
      throw error(404, "STUDENT_NOT_FOUND", "The student was not found in this branch");
    }
    return student;
  };

  // A student who can leave now: active, with an active enrollment, and no
  // transfer already open.
  const leavable = async (student: TransferStudent) => {
    const enrollment = student.enrollment;
    if (student.status !== "ACTIVE" || enrollment?.status !== "ACTIVE") {
      throw error(
        409,
        "TRANSFER_STUDENT_NOT_ACTIVE",
        `${student.fullName} is not an active, enrolled student`,
      );
    }
    const open = await repository.openTransfer(student.id);
    if (open) {
      throw error(
        409,
        "TRANSFER_ALREADY_OPEN",
        `${student.fullName} already has a transfer to ${open.toBranchName} open`,
      );
    }
    return enrollment;
  };

  // Unpaid fees block a TC unless waived with a reason by fees.approve.
  const checkDues = async (
    branchId: string,
    student: TransferStudent,
    waiver: Waiver,
    context: AuditContext,
  ) => {
    const due = await duesOf(branchId, student.id);
    if (due <= 0) return { due, waived: false };
    const reason = waiver.reason?.trim() ?? "";
    if (!reason) {
      throw error(
        409,
        "TC_DUES_UNPAID",
        `${student.fullName} has ${due} taka of unpaid fees. Collect them first.`,
        { due },
      );
    }
    if (!waiver.allowed) {
      throw error(
        403,
        "TC_DUES_WAIVER_FORBIDDEN",
        "Waiving unpaid fees for a TC needs fees.approve for this branch",
      );
    }
    if (reason.length < 3)
      throw error(422, "TC_DUES_WAIVER_INVALID", "Give a reason of at least 3 letters");
    await audit("TC_DUES_WAIVED", context, branchId, "Student", student.id, {
      after: { student: student.studentNumber, due, reason },
    });
    return { due, waived: true };
  };

  // ---- reading

  const check = async (branchId: string, studentId: string): Promise<StudentCheck> => {
    const student = await studentIn(branchId, studentId);
    const [due, open, branches] = await Promise.all([
      duesOf(branchId, studentId),
      repository.openTransfer(studentId),
      repository.otherBranches(branchId),
    ]);
    return {
      student: {
        id: student.id,
        studentNumber: student.studentNumber,
        fullName: student.fullName,
        status: student.status,
        className: student.enrollment?.className ?? null,
        sectionName: student.enrollment?.sectionName ?? null,
        rollNumber: student.enrollment?.rollNumber ?? null,
        academicYearName: student.enrollment?.academicYearName ?? null,
      },
      dues: due,
      openTransfer: open ? toTransferView(open) : null,
      branches,
    };
  };

  const list = async (branchId: string, direction: "out" | "in") => {
    await branchOf(branchId);
    return (await repository.listTransfers(branchId, direction)).map(toTransferView);
  };

  const certificates = async (branchId: string) => {
    await branchOf(branchId);
    return (await repository.listCertificates(branchId)).map(toCertificateView);
  };

  const certificateIn = async (branchId: string, issueId: string) => {
    const row = await repository.findCertificate(issueId);
    if (!row || row.branchId !== branchId) throw error(404, "TC_NOT_FOUND", "The TC was not found");
    return row;
  };

  // ---- a student leaving the institution

  const issueLeaving = async (
    branchId: string,
    input: LeavingInput,
    waiver: Waiver,
    context: AuditContext,
  ): Promise<CertificateView> => {
    const branch = await branchOf(branchId);
    const student = await studentIn(branchId, input.studentId);
    const enrollment = await leavable(student);
    const leavingDate = asDate(input.leavingDate);
    if (input.leavingDate > today())
      throw error(422, "TC_DATE_INVALID", "The leaving date cannot be in the future");
    if (leavingDate.getTime() < enrollment.startDate.getTime()) {
      throw error(
        422,
        "TC_DATE_INVALID",
        `The leaving date is before the enrollment began (${isoDate(enrollment.startDate)})`,
      );
    }
    const dues = await checkDues(branchId, student, waiver, context);
    const reason = input.reason.trim();
    const conduct = input.conduct.trim() || "Good";
    const issueDate = today();
    const issueId = await repository.issueLeavingTc(
      {
        branchId,
        studentId: student.id,
        year: Number(issueDate.slice(0, 4)),
        reason,
        payload: {
          kind: "LEAVING",
          enrollmentId: enrollment.id,
          leavingDate: input.leavingDate,
          conduct,
          duesWaived: dues.waived,
        },
        snapshot: tcSnapshot("LEAVING", branch, student, {
          leavingDate: input.leavingDate,
          reason,
          conduct,
          toBranchName: null,
          issueDate,
        }),
        enrollmentId: enrollment.id,
        leavingDate,
      },
      context.actorId,
    );
    if (!issueId) throw changed();
    const row = await certificateIn(branchId, issueId);
    await audit("TC_ISSUED", context, branchId, "DocumentIssue", issueId, {
      after: {
        tc: row.documentNo,
        kind: "LEAVING",
        student: student.studentNumber,
        leavingDate: input.leavingDate,
        reason,
      },
    });
    await audit("STUDENT_LEFT", context, branchId, "Student", student.id, {
      before: { status: "ACTIVE" },
      after: { status: "LEFT", tc: row.documentNo, leavingDate: input.leavingDate },
    });
    return toCertificateView(row);
  };

  // ---- a transfer to another branch

  const request = async (
    branchId: string,
    input: RequestInput,
    context: AuditContext,
  ): Promise<TransferView> => {
    await branchOf(branchId);
    if (input.toBranchId === branchId) {
      throw error(422, "TRANSFER_SAME_BRANCH", "Choose a different branch to move to");
    }
    const target = await repository.findBranch(input.toBranchId);
    if (target?.status !== "ACTIVE")
      throw error(404, "BRANCH_NOT_FOUND", "The branch to move to was not found");
    const student = await studentIn(branchId, input.studentId);
    const enrollment = await leavable(student);
    if (asDate(input.effectiveDate).getTime() < enrollment.startDate.getTime()) {
      throw error(
        422,
        "TC_DATE_INVALID",
        `The date is before the enrollment began (${isoDate(enrollment.startDate)})`,
      );
    }
    if (!context.actorId) throw error(401, "AUTHENTICATION_REQUIRED", "Sign in again");
    let transferId: string;
    try {
      transferId = await repository.createTransfer(
        {
          studentId: student.id,
          fromBranchId: branchId,
          toBranchId: target.id,
          fromEnrollmentId: enrollment.id,
          effectiveDate: asDate(input.effectiveDate),
          reason: input.reason.trim(),
        },
        context.actorId,
      );
    } catch (caught) {
      if (isUniqueConflict(caught))
        throw error(
          409,
          "TRANSFER_ALREADY_OPEN",
          `${student.fullName} already has a transfer open`,
        );
      throw caught;
    }
    await audit("TRANSFER_REQUESTED", context, branchId, "StudentTransfer", transferId, {
      after: {
        student: student.studentNumber,
        toBranch: target.name,
        effectiveDate: input.effectiveDate,
        reason: input.reason.trim(),
      },
    });
    return toTransferView((await repository.findTransfer(transferId)) as TransferRow);
  };

  const transferFrom = async (branchId: string, transferId: string) => {
    const transfer = await repository.findTransfer(transferId);
    if (!transfer || transfer.fromBranchId !== branchId) throw transferNotFound();
    return transfer;
  };
  const transferTo = async (branchId: string, transferId: string) => {
    const transfer = await repository.findTransfer(transferId);
    if (!transfer || transfer.toBranchId !== branchId) throw transferNotFound();
    return transfer;
  };

  // The old branch approves: the TC is issued.
  const approve = async (
    branchId: string,
    transferId: string,
    input: ApproveInput,
    waiver: Waiver,
    context: AuditContext,
  ): Promise<TransferView> => {
    const branch = await branchOf(branchId);
    const transfer = await transferFrom(branchId, transferId);
    if (transfer.status !== "REQUESTED") {
      throw error(
        409,
        "TRANSFER_WRONG_STATE",
        `This transfer is ${transfer.status.toLowerCase()}, so it cannot be approved`,
      );
    }
    const student = await studentIn(branchId, transfer.studentId);
    if (student.enrollment?.status !== "ACTIVE") throw changed();
    const dues = await checkDues(branchId, student, waiver, context);
    const conduct = input.conduct.trim() || "Good";
    const issueDate = today();
    const leavingDate = transfer.effectiveDate ? isoDate(transfer.effectiveDate) : issueDate;
    const reason = transfer.reason ?? `Transfer to ${transfer.toBranchName}`;
    const issueId = await repository.approveTransfer(
      transferId,
      {
        branchId,
        studentId: student.id,
        year: Number(issueDate.slice(0, 4)),
        reason,
        payload: { kind: "TRANSFER", transferId, leavingDate, conduct, duesWaived: dues.waived },
        snapshot: tcSnapshot("TRANSFER", branch, student, {
          leavingDate,
          reason,
          conduct,
          toBranchName: transfer.toBranchName,
          issueDate,
        }),
      },
      context.actorId,
    );
    if (!issueId) throw changed();
    const saved = (await repository.findTransfer(transferId)) as TransferRow;
    await audit("TRANSFER_APPROVED", context, branchId, "StudentTransfer", transferId, {
      before: { status: "REQUESTED" },
      after: {
        status: "APPROVED",
        student: student.studentNumber,
        toBranch: transfer.toBranchName,
      },
    });
    await audit("TC_ISSUED", context, branchId, "DocumentIssue", issueId, {
      after: {
        tc: saved.tcNumber,
        kind: "TRANSFER",
        student: student.studentNumber,
        toBranch: transfer.toBranchName,
      },
    });
    return toTransferView(saved);
  };

  // The old branch cancels its request (and the TC, if issued).
  const cancel = async (
    branchId: string,
    transferId: string,
    reason: string,
    context: AuditContext,
  ) => {
    const transfer = await transferFrom(branchId, transferId);
    if (transfer.status !== "REQUESTED" && transfer.status !== "APPROVED") {
      throw error(
        409,
        "TRANSFER_WRONG_STATE",
        `This transfer is ${transfer.status.toLowerCase()}, so it cannot be cancelled`,
      );
    }
    if (
      !(await repository.closeTransfer(
        transferId,
        { status: "CANCELLED", reason: reason.trim() },
        context.actorId,
      ))
    ) {
      throw changed();
    }
    await audit("TRANSFER_CANCELLED", context, branchId, "StudentTransfer", transferId, {
      before: { status: transfer.status },
      after: { status: "CANCELLED", reason: reason.trim(), tcCancelled: transfer.tcNumber },
    });
    return toTransferView((await repository.findTransfer(transferId)) as TransferRow);
  };

  // The new branch rejects: the student stays, and the TC is cancelled.
  const reject = async (
    branchId: string,
    transferId: string,
    reason: string,
    context: AuditContext,
  ) => {
    const transfer = await transferTo(branchId, transferId);
    if (transfer.status !== "APPROVED") {
      throw error(
        409,
        "TRANSFER_WRONG_STATE",
        `This transfer is ${transfer.status.toLowerCase()}, so it cannot be rejected`,
      );
    }
    if (
      !(await repository.closeTransfer(
        transferId,
        { status: "REJECTED", reason: reason.trim() },
        context.actorId,
      ))
    ) {
      throw changed();
    }
    await audit("TRANSFER_REJECTED", context, branchId, "StudentTransfer", transferId, {
      before: { status: "APPROVED" },
      after: { status: "REJECTED", reason: reason.trim(), tcCancelled: transfer.tcNumber },
    });
    return toTransferView((await repository.findTransfer(transferId)) as TransferRow);
  };

  // The new branch accepts: a student record and enrollment are made there.
  const accept = async (
    branchId: string,
    transferId: string,
    input: AcceptInput,
    context: AuditContext,
  ): Promise<TransferView> => {
    const branch = await branchOf(branchId);
    const transfer = await transferTo(branchId, transferId);
    if (transfer.status !== "APPROVED") {
      throw error(
        409,
        "TRANSFER_WRONG_STATE",
        `This transfer is ${transfer.status.toLowerCase()}, so it cannot be accepted`,
      );
    }
    const place = await repository.findPlace(input);
    const year = place.academicYear;
    if (year?.branchId !== branchId || year.status !== "ACTIVE") {
      throw error(422, "TRANSFER_PLACE_INVALID", "Choose an active academic year of this branch");
    }
    if (place.class?.branchId !== branchId || place.class.status !== "ACTIVE") {
      throw error(422, "TRANSFER_PLACE_INVALID", "Choose an active class of this branch");
    }
    if (
      input.sectionId &&
      (place.section?.classId !== input.classId || place.section.academicYearId !== year.id)
    ) {
      throw error(422, "TRANSFER_PLACE_INVALID", "The section is not of that class and year");
    }
    const startDate = laterOf(transfer.effectiveDate ?? asDate(today()), year.startDate);
    if (startDate.getTime() > year.endDate.getTime()) {
      throw error(
        422,
        "TRANSFER_PLACE_INVALID",
        `The academic year ends before the transfer date (${isoDate(startDate)})`,
      );
    }
    let studentNumber: string | null;
    try {
      studentNumber = await repository.completeTransfer(transferId, {
        toBranchId: branchId,
        toBranchCode: branch.code,
        academicYearId: year.id,
        classId: input.classId,
        sectionId: input.sectionId,
        rollNumber: input.rollNumber?.trim() || null,
        startDate,
      });
    } catch (caught) {
      if (isUniqueConflict(caught)) {
        throw error(
          409,
          "TRANSFER_ROLL_TAKEN",
          "That roll number is taken in the section, or the student is already in this branch",
        );
      }
      throw caught;
    }
    if (!studentNumber) throw changed();
    await audit("TRANSFER_COMPLETED", context, branchId, "StudentTransfer", transferId, {
      before: { status: "APPROVED" },
      after: {
        status: "COMPLETED",
        fromBranch: transfer.fromBranchName,
        oldStudentNumber: transfer.studentNumber,
        newStudentNumber: studentNumber,
        academicYear: year.name,
        class: place.class.name,
        section: place.section?.name ?? null,
        rollNumber: input.rollNumber?.trim() || null,
        startDate: isoDate(startDate),
      },
    });
    return toTransferView((await repository.findTransfer(transferId)) as TransferRow);
  };

  // ---- certificates

  // The TC to print: a later print is a duplicate copy.
  const print = async (branchId: string, issueId: string, context: AuditContext) => {
    const row = await certificateIn(branchId, issueId);
    if (row.cancelledAt) throw error(409, "TC_CANCELLED", "This TC was cancelled");
    const printCount = await repository.markPrinted(issueId);
    if (printCount > 1) {
      await audit("TC_REPRINTED", context, branchId, "DocumentIssue", issueId, {
        after: { tc: row.documentNo, copy: printCount },
      });
    }
    return { ...toCertificateView({ ...row, printCount }), duplicate: printCount > 1 };
  };

  // Cancels a wrong leaving TC; the student is active again. (A transfer's TC
  // is cancelled with the transfer.)
  const cancelCertificate = async (
    branchId: string,
    issueId: string,
    reason: string,
    context: AuditContext,
  ) => {
    const row = await certificateIn(branchId, issueId);
    if (row.cancelledAt) throw error(409, "TC_CANCELLED", "This TC is already cancelled");
    if (row.snapshot.kind !== "LEAVING") {
      throw error(
        409,
        "TC_IS_TRANSFER",
        "A transfer's TC is cancelled by cancelling or rejecting the transfer",
      );
    }
    if (!(await repository.cancelLeavingTc(issueId, reason.trim(), context.actorId)))
      throw changed();
    await audit("TC_CANCELLED", context, branchId, "DocumentIssue", issueId, {
      after: {
        tc: row.documentNo,
        reason: reason.trim(),
        student: row.snapshot.studentNumber,
        studentStatus: "ACTIVE",
      },
    });
    return toCertificateView((await repository.findCertificate(issueId)) as CertificateRow);
  };

  return {
    accept,
    approve,
    cancel,
    cancelCertificate,
    certificates,
    check,
    issueLeaving,
    list,
    print,
    reject,
    request,
  };
};

const transferService = createTransferService();

export type { TransferServiceOptions };
export { createTransferService, prismaTransferRepository, tcSnapshot, transferService };
