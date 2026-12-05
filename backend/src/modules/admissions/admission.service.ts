import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import { type FileStorage, getFileStorage } from "../../shared/storage/file-storage";
import { type FieldCipher, getFieldCipher, maskIdentifier } from "../../utility/fieldEncryption";
import { toDateText } from "../../utility/fieldSchemas";
import { formatSequenceNumber, nextSequenceValue } from "../../utility/numberSequence";
import type {
  AdmissionAuditContext,
  AdmissionListFilters,
  AdmissionRecord,
  AdmissionRepository,
  AdmissionStatus,
  AdmissionWriteData,
  CreateAdmissionInput,
  EnrollAdmissionInput,
  EnrollmentPlan,
  GuardianPlanEntry,
  UpdateAdmissionInput,
} from "./admission.interface";

const namedRef = { select: { id: true, name: true } } as const;

const select = {
  id: true,
  branchId: true,
  applicationNo: true,
  source: true,
  applicantName: true,
  applicantNameBn: true,
  birthCertificateNo: true,
  dateOfBirth: true,
  gender: true,
  phone: true,
  email: true,
  fatherName: true,
  fatherPhone: true,
  motherName: true,
  motherPhone: true,
  guardianName: true,
  guardianPhone: true,
  guardianRelation: true,
  presentAddress: true,
  previousSchool: true,
  residentialStatus: true,
  isHifz: true,
  documentChecklist: true,
  academicYearId: true,
  appliedClassId: true,
  appliedGroupStreamId: true,
  mediumId: true,
  status: true,
  submittedAt: true,
  reviewedAt: true,
  reviewRemarks: true,
  studentId: true,
  photoFileId: true,
  createdAt: true,
  academicYear: namedRef,
  appliedClass: namedRef,
  groupStream: namedRef,
  medium: namedRef,
  student: { select: { id: true, studentNumber: true, fullName: true } },
} as const;

type AdmissionRow = Prisma.AdmissionGetPayload<{ select: typeof select }>;

const toRecord = (row: AdmissionRow): AdmissionRecord => ({
  ...row,
  dateOfBirth: toDateText(row.dateOfBirth),
});

const buildWhere = (branchId: string, filters: AdmissionListFilters) => ({
  branchId,
  ...(filters.status ? { status: filters.status } : {}),
  ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
  ...(filters.appliedClassId ? { appliedClassId: filters.appliedClassId } : {}),
  ...(filters.search
    ? {
        OR: [
          { applicantName: { contains: filters.search, mode: "insensitive" as const } },
          { applicantNameBn: { contains: filters.search, mode: "insensitive" as const } },
          { applicationNo: { contains: filters.search, mode: "insensitive" as const } },
          { guardianPhone: { contains: filters.search } },
          { phone: { contains: filters.search } },
        ],
      }
    : {}),
});

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const prismaAdmissionRepository: AdmissionRepository = {
  async findMany(branchId, filters) {
    const where = buildWhere(branchId, filters);
    // Count and page in parallel (one round trip); a list needs no transaction.
    const [total, rows] = await Promise.all([
      prisma.admission.count({ where }),
      prisma.admission.findMany({
        where,
        select,
        orderBy: [{ createdAt: "desc" }],
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
    ]);
    return { total, items: rows.map(toRecord) };
  },
  async findById(admissionId) {
    const row = await prisma.admission.findUnique({ where: { id: admissionId }, select });
    return row ? toRecord(row) : null;
  },
  async findAcademicYear(id) {
    return prisma.academicYear.findUnique({
      where: { id },
      select: { branchId: true, status: true, startDate: true, endDate: true },
    });
  },
  async findClass(id) {
    return prisma.class.findUnique({ where: { id }, select: { branchId: true, status: true } });
  },
  async findGroupStream(id) {
    return prisma.groupStream.findUnique({ where: { id }, select: { status: true } });
  },
  async findMedium(id) {
    return prisma.medium.findUnique({ where: { id }, select: { status: true } });
  },
  async findSection(id) {
    return prisma.section.findUnique({
      where: { id },
      select: {
        branchId: true,
        classId: true,
        academicYearId: true,
        status: true,
        capacity: true,
      },
    });
  },
  async countActiveEnrollments(sectionId) {
    return prisma.enrollment.count({ where: { sectionId, status: "ACTIVE" } });
  },
  async isRollTaken(sectionId, academicYearId, rollNumber) {
    const found = await prisma.enrollment.findFirst({
      where: { sectionId, academicYearId, rollNumber },
      select: { id: true },
    });
    return found !== null;
  },
  async findStudentByBirthCertificateHash(branchId, hash) {
    return prisma.student.findFirst({
      where: { branchId, birthCertificateHash: hash },
      select: { studentNumber: true },
    });
  },
  async findOpenAdmissionByBirthCertificateHash(branchId, hash, excludeAdmissionId) {
    return prisma.admission.findFirst({
      where: {
        branchId,
        birthCertificateHash: hash,
        status: { in: ["SUBMITTED", "APPROVED"] },
        ...(excludeAdmissionId ? { id: { not: excludeAdmissionId } } : {}),
      },
      select: { applicationNo: true },
    });
  },
  async findBranchCode(branchId) {
    const branch = await prisma.branch.findUnique({
      where: { id: branchId },
      select: { code: true },
    });
    return branch?.code ?? null;
  },
  async create(branchId, sequenceYear, data, createdById) {
    return prisma.$transaction(async (transaction) => {
      const value = await nextSequenceValue(
        transaction,
        "ADMISSION_APPLICATION",
        branchId,
        String(sequenceYear),
      );
      const row = await transaction.admission.create({
        data: {
          ...data,
          branchId,
          applicationNo: formatSequenceNumber("APP", sequenceYear, value),
          source: "OFFLINE",
          status: "SUBMITTED",
          submittedAt: new Date(),
          createdById,
        } as Prisma.AdmissionUncheckedCreateInput,
        select,
      });
      return toRecord(row);
    }, transactionOptions);
  },
  async update(admissionId, data) {
    return toRecord(await prisma.admission.update({ where: { id: admissionId }, data, select }));
  },
  async discardPhoto(admissionId, fileId) {
    return prisma.$transaction(async (transaction) => {
      await transaction.admission.update({
        where: { id: admissionId },
        data: { photoFileId: null },
      });
      const file = await transaction.storedFile.update({
        where: { id: fileId },
        data: { status: "DELETED", deletedAt: new Date() },
        select: { relativePath: true },
      });
      return file.relativePath;
    }, transactionOptions);
  },
  async transition(admissionId, from, to, remarks) {
    const result = await prisma.admission.updateMany({
      where: { id: admissionId, status: { in: [...from] } },
      data: {
        status: to,
        ...(to === "APPROVED" || to === "REJECTED" ? { reviewedAt: new Date() } : {}),
        ...(remarks === null ? {} : { reviewRemarks: remarks }),
      },
    });
    if (result.count === 0) {
      return null;
    }
    return toRecord(
      await prisma.admission.findUniqueOrThrow({ where: { id: admissionId }, select }),
    );
  },
  async enroll(plan) {
    return prisma.$transaction(async (transaction) => {
      // Claim the application first so two clerks cannot enroll it twice.
      const claimed = await transaction.admission.updateMany({
        where: { id: plan.admissionId, status: "APPROVED" },
        data: { status: "ENROLLED" },
      });
      if (claimed.count === 0) {
        return null;
      }

      const value = await nextSequenceValue(
        transaction,
        "STUDENT",
        plan.branchId,
        String(plan.sequenceYear),
      );
      const studentNumber = formatSequenceNumber(plan.branchCode, plan.sequenceYear, value);

      const student = await transaction.student.create({
        data: {
          branchId: plan.branchId,
          studentNumber,
          // The approved default uses one number for both student ID and admission number.
          admissionNo: studentNumber,
          admissionDate: plan.admissionDate,
          firstName: plan.student.fullName,
          lastName: null,
          ...plan.student,
          photoFileId: plan.photoFileId,
        },
        select: { id: true, studentNumber: true, fullName: true },
      });

      // The applicant photo becomes the student photo: same file, re-labelled,
      // never copied. The application releases it below.
      if (plan.photoFileId) {
        await transaction.storedFile.update({
          where: { id: plan.photoFileId },
          data: {
            category: "STUDENT_PHOTO",
            relatedEntity: "Student",
            relatedEntityId: student.id,
          },
        });
      }

      let reusedGuardianCount = 0;
      for (const entry of plan.guardians) {
        // A guardian with the same phone and name in this branch is treated as the
        // same person (for example a sibling's parent) and reused.
        const existing = entry.phone
          ? await transaction.guardian.findFirst({
              where: {
                branchId: plan.branchId,
                phone: entry.phone,
                name: { equals: entry.name, mode: "insensitive" },
              },
              select: { id: true },
            })
          : null;
        if (existing) {
          reusedGuardianCount += 1;
        }
        const guardianId =
          existing?.id ??
          (
            await transaction.guardian.create({
              data: { branchId: plan.branchId, name: entry.name, phone: entry.phone },
              select: { id: true },
            })
          ).id;
        await transaction.studentGuardian.create({
          data: {
            studentId: student.id,
            guardianId,
            relation: entry.relation,
            isPrimary: entry.isPrimary,
            isEmergency: entry.isPrimary,
          },
        });
      }

      await transaction.enrollment.create({
        data: {
          branchId: plan.branchId,
          studentId: student.id,
          academicYearId: plan.academicYearId,
          classId: plan.classId,
          sectionId: plan.sectionId,
          groupStreamId: plan.groupStreamId,
          rollNumber: plan.rollNumber,
          status: "ACTIVE",
          startDate: plan.startDate,
        },
      });

      const admission = await transaction.admission.update({
        where: { id: plan.admissionId },
        data: { studentId: student.id, photoFileId: null },
        select,
      });

      return { admission: toRecord(admission), student, reusedGuardianCount };
    }, transactionOptions);
  },
};

type InvalidField = Readonly<{ field: string; reason: string }>;

const notFound = () =>
  new AppError(404, "The requested admission application was not found", {
    code: "ADMISSION_NOT_FOUND",
  });
const invalidReferences = (fields: readonly InvalidField[]) =>
  new AppError(422, "The selected academic year, class, group, medium, or section is not usable", {
    code: "ADMISSION_REFERENCE_INVALID",
    details: { fields },
  });
const wrongStatus = (status: AdmissionStatus, action: string) =>
  new AppError(409, `An application with status ${status} cannot be ${action}`, {
    code: "ADMISSION_STATUS_INVALID",
    details: { status },
  });
const rollTaken = () =>
  new AppError(409, "This roll number is already used in the selected section", {
    code: "ENROLLMENT_ROLL_TAKEN",
  });
const dateOutsideYear = () =>
  new AppError(422, "The admission date is after the end of the academic year", {
    code: "ADMISSION_DATE_OUTSIDE_YEAR",
  });
const branchCodeMissing = () =>
  new AppError(500, "The branch code needed for the student ID is missing", {
    code: "BRANCH_CODE_MISSING",
  });

const birthCertificateEnrolled = (studentNumber: string) =>
  new AppError(
    409,
    `A student with this birth registration number is already enrolled (${studentNumber})`,
    { code: "ADMISSION_BIRTH_CERTIFICATE_ENROLLED", details: { studentNumber } },
  );
const birthCertificatePending = (applicationNo: string) =>
  new AppError(
    409,
    `Another open application already uses this birth registration number (${applicationNo})`,
    { code: "ADMISSION_BIRTH_CERTIFICATE_PENDING", details: { applicationNo } },
  );

// Purpose label for the keyed lookup hash of birth registration numbers.
const BIRTH_REGISTRATION = "birth-registration";

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

// Builds the guardian links for a new student from the application. The
// primary guardian (required) is merged into the father or mother entry when
// the relation says so, instead of being stored twice.
const buildGuardianPlan = (
  admission: Pick<
    AdmissionRecord,
    | "fatherName"
    | "fatherPhone"
    | "motherName"
    | "motherPhone"
    | "guardianName"
    | "guardianPhone"
    | "guardianRelation"
  >,
): GuardianPlanEntry[] => {
  const relation = admission.guardianRelation ?? "OTHER";
  const guardianName = admission.guardianName ?? "";
  const entries: GuardianPlanEntry[] = [];

  const parent = (
    parentRelation: "FATHER" | "MOTHER",
    parentName: string | null,
    parentPhone: string | null,
  ) => {
    const isGuardian = relation === parentRelation;
    if (parentName) {
      entries.push({
        relation: parentRelation,
        name: parentName,
        phone: parentPhone ?? (isGuardian ? admission.guardianPhone : null),
        isPrimary: isGuardian,
      });
    } else if (isGuardian) {
      entries.push({
        relation: parentRelation,
        name: guardianName,
        phone: admission.guardianPhone,
        isPrimary: true,
      });
    }
  };

  parent("FATHER", admission.fatherName, admission.fatherPhone);
  parent("MOTHER", admission.motherName, admission.motherPhone);
  if (relation !== "FATHER" && relation !== "MOTHER") {
    entries.push({
      relation,
      name: guardianName,
      phone: admission.guardianPhone,
      isPrimary: true,
    });
  }
  return entries;
};

const snapshot = (item: AdmissionRecord) => ({
  applicationNo: item.applicationNo,
  applicantName: item.applicantName,
  academicYear: item.academicYear?.name ?? null,
  appliedClass: item.appliedClass?.name ?? null,
  status: item.status,
});

const dhakaToday = (): Date =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}T00:00:00.000Z`,
  );

type AdmissionServiceOptions = Readonly<{
  repository?: AdmissionRepository;
  audit?: AuditServiceOptions;
  today?: () => Date;
  cipher?: FieldCipher;
  storage?: FileStorage;
}>;

type EnrollOutcome = Readonly<{
  admission: AdmissionRecord;
  student: Readonly<{ id: string; studentNumber: string; fullName: string }>;
  warnings: readonly string[];
}>;

const createAdmissionService = (options: AdmissionServiceOptions = {}) => {
  const repository = options.repository ?? prismaAdmissionRepository;
  const today = options.today ?? dhakaToday;
  const cipher = options.cipher ?? getFieldCipher();
  const storage = options.storage ?? getFileStorage();

  // Repository records hold the encrypted birth registration number; callers
  // receive it decrypted (single record) or masked (lists).
  const reveal = (item: AdmissionRecord): AdmissionRecord => ({
    ...item,
    birthCertificateNo: cipher.decryptOrNull(item.birthCertificateNo),
  });
  const masked = (item: AdmissionRecord): AdmissionRecord => ({
    ...item,
    birthCertificateNo: maskIdentifier(cipher.decryptOrNull(item.birthCertificateNo)),
  });

  const loadForBranch = async (admissionId: string, branchId: string) => {
    const item = await repository.findById(admissionId);
    if (!item || item.branchId !== branchId) {
      throw notFound();
    }
    return item;
  };

  const getForBranch = async (admissionId: string, branchId: string) =>
    reveal(await loadForBranch(admissionId, branchId));

  // The same child cannot be enrolled twice in a branch, nor have two open
  // applications. Matching uses the keyed hash, never the plain number.
  const ensureBirthCertificateFree = async (
    branchId: string,
    birthCertificateNo: string,
    excludeAdmissionId: string | null,
  ) => {
    const hash = cipher.lookupHash(BIRTH_REGISTRATION, birthCertificateNo);
    const student = await repository.findStudentByBirthCertificateHash(branchId, hash);
    if (student) {
      throw birthCertificateEnrolled(student.studentNumber);
    }
    const open = await repository.findOpenAdmissionByBirthCertificateHash(
      branchId,
      hash,
      excludeAdmissionId,
    );
    if (open) {
      throw birthCertificatePending(open.applicationNo);
    }
  };

  const audit = (
    action: string,
    item: AdmissionRecord,
    context: AdmissionAuditContext,
    data: Readonly<{ beforeData?: object; afterData?: object }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "admissions",
        branchId: item.branchId,
        entityType: "Admission",
        entityId: item.id,
        ...(data.beforeData ? { beforeData: { ...data.beforeData } } : {}),
        ...(data.afterData ? { afterData: { ...data.afterData } } : {}),
      },
      options.audit,
    );

  // References from another branch are reported as NOT_FOUND so IDs from other
  // branches are not confirmed. Group/stream and medium are organization-wide.
  const validateReferences = async (
    branchId: string,
    refs: Readonly<{
      academicYearId?: string | undefined;
      appliedClassId?: string | undefined;
      appliedGroupStreamId?: string | null | undefined;
      mediumId?: string | null | undefined;
    }>,
  ) => {
    const invalid: InvalidField[] = [];
    const branchRef = async (
      field: string,
      id: string | undefined,
      find: (value: string) => Promise<{ branchId: string; status: string } | null>,
    ) => {
      if (!id) return;
      const found = await find(id);
      if (!found || found.branchId !== branchId) {
        invalid.push({ field, reason: "NOT_FOUND" });
      } else if (found.status !== "ACTIVE") {
        invalid.push({ field, reason: "INACTIVE" });
      }
    };
    const globalRef = async (
      field: string,
      id: string | null | undefined,
      find: (value: string) => Promise<{ status: string } | null>,
    ) => {
      if (!id) return;
      const found = await find(id);
      if (!found) {
        invalid.push({ field, reason: "NOT_FOUND" });
      } else if (found.status !== "ACTIVE") {
        invalid.push({ field, reason: "INACTIVE" });
      }
    };
    await branchRef("academicYearId", refs.academicYearId, repository.findAcademicYear);
    await branchRef("appliedClassId", refs.appliedClassId, repository.findClass);
    await globalRef("appliedGroupStreamId", refs.appliedGroupStreamId, repository.findGroupStream);
    await globalRef("mediumId", refs.mediumId, repository.findMedium);
    if (invalid.length > 0) {
      throw invalidReferences(invalid);
    }
  };

  const toWriteData = (input: UpdateAdmissionInput): AdmissionWriteData => {
    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      if (value === undefined) continue;
      if (key === "birthCertificateNo") {
        const plain = value as string | null;
        data.birthCertificateNo = plain ? cipher.encrypt(plain) : null;
        data.birthCertificateHash = plain ? cipher.lookupHash(BIRTH_REGISTRATION, plain) : null;
      } else {
        data[key] = key === "documentChecklist" ? [...(value as string[])] : value;
      }
    }
    return data as AdmissionWriteData;
  };

  const createAdmission = async (
    input: CreateAdmissionInput,
    context: AdmissionAuditContext,
  ): Promise<AdmissionRecord> => {
    await validateReferences(input.branchId, input);
    if (input.birthCertificateNo) {
      await ensureBirthCertificateFree(input.branchId, input.birthCertificateNo, null);
    }
    const year = await repository.findAcademicYear(input.academicYearId);
    const { branchId, ...fields } = input;
    const item = await repository.create(
      branchId,
      (year?.startDate ?? today()).getUTCFullYear(),
      toWriteData(fields),
      context.actorId,
    );
    await audit("ADMISSION_CREATED", item, context, { afterData: snapshot(item) });
    return reveal(item);
  };

  const updateAdmission = async (
    admissionId: string,
    branchId: string,
    input: UpdateAdmissionInput,
    context: AdmissionAuditContext,
  ): Promise<AdmissionRecord> => {
    const before = await loadForBranch(admissionId, branchId);
    if (before.status !== "SUBMITTED") {
      throw wrongStatus(before.status, "edited");
    }
    if (input.birthCertificateNo) {
      await ensureBirthCertificateFree(branchId, input.birthCertificateNo, admissionId);
    }
    // Only newly chosen references are validated, so an unchanged class that
    // was later deactivated does not block fixing a typo.
    await validateReferences(branchId, {
      academicYearId:
        input.academicYearId !== before.academicYearId ? input.academicYearId : undefined,
      appliedClassId:
        input.appliedClassId !== before.appliedClassId ? input.appliedClassId : undefined,
      appliedGroupStreamId:
        input.appliedGroupStreamId !== before.appliedGroupStreamId
          ? input.appliedGroupStreamId
          : undefined,
      mediumId: input.mediumId !== before.mediumId ? input.mediumId : undefined,
    });
    const item = await repository.update(admissionId, toWriteData(input));
    await audit("ADMISSION_UPDATED", item, context, {
      beforeData: snapshot(before),
      afterData: {
        ...snapshot(item),
        changedFields: Object.keys(input).filter(
          (key) => input[key as keyof UpdateAdmissionInput] !== undefined,
        ),
      },
    });
    return reveal(item);
  };

  const transition = async (
    admissionId: string,
    branchId: string,
    from: readonly AdmissionStatus[],
    to: AdmissionStatus,
    action: string,
    remarks: string | null,
    context: AdmissionAuditContext,
  ): Promise<AdmissionRecord> => {
    const before = await loadForBranch(admissionId, branchId);
    if (!from.includes(before.status)) {
      throw wrongStatus(before.status, action);
    }
    const item = await repository.transition(admissionId, from, to, remarks);
    if (!item) {
      // Another request changed the status after it was read.
      const current = await loadForBranch(admissionId, branchId);
      throw wrongStatus(current.status, action);
    }
    // A child who was not admitted keeps no photo: the file record is marked
    // deleted with the application, then the file itself is removed.
    let photoDiscarded = false;
    if (item.photoFileId && (to === "REJECTED" || to === "CANCELLED")) {
      const relativePath = await repository.discardPhoto(admissionId, item.photoFileId);
      if (relativePath) {
        await storage.remove(relativePath);
      }
      photoDiscarded = true;
    }
    await audit(`ADMISSION_${to}`, item, context, {
      beforeData: snapshot(before),
      afterData: { ...snapshot(item), remarks, ...(photoDiscarded ? { photoDeleted: true } : {}) },
    });
    return reveal(photoDiscarded ? { ...item, photoFileId: null } : item);
  };

  const enrollAdmission = async (
    admissionId: string,
    branchId: string,
    input: EnrollAdmissionInput,
    context: AdmissionAuditContext,
  ): Promise<EnrollOutcome> => {
    const admission = await loadForBranch(admissionId, branchId);
    if (admission.status !== "APPROVED") {
      throw wrongStatus(admission.status, "enrolled");
    }
    if (!admission.academicYearId || !admission.appliedClassId) {
      throw invalidReferences([
        ...(admission.academicYearId ? [] : [{ field: "academicYearId", reason: "NOT_FOUND" }]),
        ...(admission.appliedClassId ? [] : [{ field: "appliedClassId", reason: "NOT_FOUND" }]),
      ]);
    }

    // The year and class must still be usable at the moment of enrollment.
    await validateReferences(branchId, {
      academicYearId: admission.academicYearId,
      appliedClassId: admission.appliedClassId,
    });
    const year = await repository.findAcademicYear(admission.academicYearId);
    if (!year) {
      throw invalidReferences([{ field: "academicYearId", reason: "NOT_FOUND" }]);
    }

    const sectionId = input.sectionId ?? null;
    const rollNumber = input.rollNumber ?? null;
    const warnings: string[] = [];
    if (sectionId) {
      const section = await repository.findSection(sectionId);
      if (
        !section ||
        section.branchId !== branchId ||
        section.classId !== admission.appliedClassId ||
        section.academicYearId !== admission.academicYearId
      ) {
        throw invalidReferences([{ field: "sectionId", reason: "NOT_FOUND" }]);
      }
      if (section.status !== "ACTIVE") {
        throw invalidReferences([{ field: "sectionId", reason: "INACTIVE" }]);
      }
      // Approved default: a full section only produces a warning.
      if (
        section.capacity !== null &&
        (await repository.countActiveEnrollments(sectionId)) >= section.capacity
      ) {
        warnings.push("SECTION_CAPACITY_EXCEEDED");
      }
      if (
        rollNumber &&
        (await repository.isRollTaken(sectionId, admission.academicYearId, rollNumber))
      ) {
        throw rollTaken();
      }
    }

    // Mid-year admission is allowed; the enrollment starts on the admission
    // date, or on the first day of the year for an early admission.
    const admissionDate = input.admissionDate ?? today();
    if (admissionDate > year.endDate) {
      throw dateOutsideYear();
    }
    const startDate = new Date(Math.max(admissionDate.getTime(), year.startDate.getTime()));

    const branchCode = await repository.findBranchCode(branchId);
    if (!branchCode) {
      throw branchCodeMissing();
    }

    // The stored ciphertext is copied as-is; only the lookup hash is recomputed.
    const birthCertificateNo = cipher.decryptOrNull(admission.birthCertificateNo);
    const birthCertificateHash = birthCertificateNo
      ? cipher.lookupHash(BIRTH_REGISTRATION, birthCertificateNo)
      : null;
    const duplicateStudent = birthCertificateHash
      ? await repository.findStudentByBirthCertificateHash(branchId, birthCertificateHash)
      : null;
    if (duplicateStudent) {
      throw birthCertificateEnrolled(duplicateStudent.studentNumber);
    }

    const plan: EnrollmentPlan = {
      admissionId,
      branchId,
      branchCode,
      academicYearId: admission.academicYearId,
      sequenceYear: year.startDate.getUTCFullYear(),
      classId: admission.appliedClassId,
      groupStreamId: admission.appliedGroupStreamId,
      sectionId,
      rollNumber,
      admissionDate,
      startDate,
      student: {
        fullName: admission.applicantName,
        fullNameBn: admission.applicantNameBn,
        dateOfBirth: admission.dateOfBirth
          ? new Date(`${admission.dateOfBirth}T00:00:00.000Z`)
          : null,
        gender: admission.gender,
        phone: admission.phone,
        email: admission.email,
        presentAddress: admission.presentAddress,
        previousSchool: admission.previousSchool,
        residentialStatus: admission.residentialStatus,
        isHifz: admission.isHifz,
        birthCertificateNo: admission.birthCertificateNo,
        birthCertificateHash,
      },
      guardians: buildGuardianPlan(admission),
      photoFileId: admission.photoFileId,
    };

    let result: Awaited<ReturnType<AdmissionRepository["enroll"]>>;
    try {
      result = await repository.enroll(plan);
    } catch (error) {
      // A concurrent request took the roll number or enrolled the same child.
      if (isUniqueConstraintError(error)) {
        const sameChild = birthCertificateHash
          ? await repository.findStudentByBirthCertificateHash(branchId, birthCertificateHash)
          : null;
        throw sameChild ? birthCertificateEnrolled(sameChild.studentNumber) : rollTaken();
      }
      throw error;
    }
    if (!result) {
      const current = await loadForBranch(admissionId, branchId);
      throw wrongStatus(current.status, "enrolled");
    }

    await audit("ADMISSION_ENROLLED", result.admission, context, {
      beforeData: snapshot(admission),
      afterData: { ...snapshot(result.admission), studentNumber: result.student.studentNumber },
    });
    await recordAuditEvent(
      {
        ...context,
        action: "STUDENT_ADMITTED",
        module: "students",
        branchId,
        entityType: "Student",
        entityId: result.student.id,
        afterData: {
          studentNumber: result.student.studentNumber,
          fullName: result.student.fullName,
          applicationNo: admission.applicationNo,
          sectionAssigned: sectionId !== null,
          reusedGuardianCount: result.reusedGuardianCount,
        },
      },
      options.audit,
    );

    return { admission: reveal(result.admission), student: result.student, warnings };
  };

  return {
    approveAdmission: (
      admissionId: string,
      branchId: string,
      remarks: string | null,
      context: AdmissionAuditContext,
    ) => transition(admissionId, branchId, ["SUBMITTED"], "APPROVED", "approved", remarks, context),
    rejectAdmission: (
      admissionId: string,
      branchId: string,
      remarks: string,
      context: AdmissionAuditContext,
    ) =>
      transition(
        admissionId,
        branchId,
        ["SUBMITTED", "APPROVED"],
        "REJECTED",
        "rejected",
        remarks,
        context,
      ),
    cancelAdmission: (
      admissionId: string,
      branchId: string,
      remarks: string | null,
      context: AdmissionAuditContext,
    ) =>
      transition(
        admissionId,
        branchId,
        ["SUBMITTED", "APPROVED"],
        "CANCELLED",
        "cancelled",
        remarks,
        context,
      ),
    createAdmission,
    enrollAdmission,
    getForBranch,
    listAdmissions: async (branchId: string, filters: AdmissionListFilters) => {
      const result = await repository.findMany(branchId, filters);
      return { total: result.total, items: result.items.map(masked) };
    },
    updateAdmission,
  };
};

const admissionService = createAdmissionService();

export { admissionService, buildGuardianPlan, createAdmissionService, prismaAdmissionRepository };
export type { AdmissionServiceOptions, EnrollOutcome };
