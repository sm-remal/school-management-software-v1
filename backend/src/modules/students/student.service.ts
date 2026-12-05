import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import { type FieldCipher, getFieldCipher } from "../../utility/fieldEncryption";
import { toDateText } from "../../utility/fieldSchemas";
import type {
  AddGuardianInput,
  GuardianFields,
  StudentAuditContext,
  StudentDetail,
  StudentEnrollment,
  StudentListFilters,
  StudentRepository,
  StudentSummary,
  UpdateEnrollmentInput,
  UpdateGuardianInput,
  UpdateStudentInput,
} from "./student.interface";

const namedRef = { select: { id: true, name: true } } as const;

const enrollmentSelect = {
  id: true,
  status: true,
  academicYear: namedRef,
  class: namedRef,
  section: namedRef,
  groupStream: namedRef,
  rollNumber: true,
  startDate: true,
  endDate: true,
} as const;

const summarySelect = {
  id: true,
  branchId: true,
  studentNumber: true,
  admissionNo: true,
  legacyStudentNo: true,
  fullName: true,
  fullNameBn: true,
  dateOfBirth: true,
  gender: true,
  phone: true,
  residentialStatus: true,
  isHifz: true,
  status: true,
  admissionDate: true,
  photoFileId: true,
  enrollments: { where: { status: "ACTIVE" as const }, select: enrollmentSelect, take: 1 },
  guardians: {
    where: { isPrimary: true },
    select: { relation: true, guardian: { select: { name: true, phone: true } } },
    take: 1,
  },
} as const;

const detailSelect = {
  ...summarySelect,
  birthCertificateNo: true,
  email: true,
  bloodGroup: true,
  religion: true,
  nationality: true,
  presentAddress: true,
  permanentAddress: true,
  previousSchool: true,
  enrollments: { select: enrollmentSelect, orderBy: { startDate: "desc" as const } },
  guardians: {
    select: {
      relation: true,
      isPrimary: true,
      isEmergency: true,
      guardian: {
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          occupation: true,
          address: true,
        },
      },
    },
    orderBy: { isPrimary: "desc" as const },
  },
} as const;

type EnrollmentRow = Prisma.EnrollmentGetPayload<{ select: typeof enrollmentSelect }>;
type SummaryRow = Prisma.StudentGetPayload<{ select: typeof summarySelect }>;
type DetailRow = Prisma.StudentGetPayload<{ select: typeof detailSelect }>;

const toEnrollment = (row: EnrollmentRow): StudentEnrollment => ({
  ...row,
  startDate: toDateText(row.startDate) ?? "",
  endDate: toDateText(row.endDate),
});

const toSummary = (row: SummaryRow): StudentSummary => {
  const { enrollments, guardians, ...fields } = row;
  const active = enrollments[0];
  const primary = guardians[0];
  return {
    ...fields,
    dateOfBirth: toDateText(row.dateOfBirth),
    admissionDate: toDateText(row.admissionDate),
    currentEnrollment: active ? toEnrollment(active) : null,
    primaryGuardian: primary
      ? { name: primary.guardian.name, phone: primary.guardian.phone, relation: primary.relation }
      : null,
  };
};

const toDetail = (row: DetailRow): StudentDetail => {
  const { enrollments, guardians, ...fields } = row;
  const enrollmentRecords = enrollments.map(toEnrollment);
  const primary = guardians.find((link) => link.isPrimary);
  return {
    ...fields,
    dateOfBirth: toDateText(row.dateOfBirth),
    admissionDate: toDateText(row.admissionDate),
    currentEnrollment: enrollmentRecords.find((item) => item.status === "ACTIVE") ?? null,
    primaryGuardian: primary
      ? { name: primary.guardian.name, phone: primary.guardian.phone, relation: primary.relation }
      : null,
    enrollments: enrollmentRecords,
    guardians: guardians.map((link) => ({
      guardianId: link.guardian.id,
      relation: link.relation,
      isPrimary: link.isPrimary,
      isEmergency: link.isEmergency,
      name: link.guardian.name,
      phone: link.guardian.phone,
      email: link.guardian.email,
      occupation: link.guardian.occupation,
      address: link.guardian.address,
    })),
  };
};

const buildWhere = (branchId: string, filters: StudentListFilters): Prisma.StudentWhereInput => {
  const enrollment: Prisma.EnrollmentWhereInput = {
    ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
    ...(filters.classId ? { classId: filters.classId } : {}),
    ...(filters.sectionId ? { sectionId: filters.sectionId } : {}),
  };
  return {
    branchId,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.gender ? { gender: filters.gender } : {}),
    ...(filters.residentialStatus ? { residentialStatus: filters.residentialStatus } : {}),
    ...(filters.isHifz === undefined ? {} : { isHifz: filters.isHifz }),
    ...(Object.keys(enrollment).length > 0
      ? { enrollments: { some: { status: "ACTIVE", ...enrollment } } }
      : {}),
    ...(filters.search
      ? {
          OR: [
            { fullName: { contains: filters.search, mode: "insensitive" } },
            { fullNameBn: { contains: filters.search, mode: "insensitive" } },
            { studentNumber: { contains: filters.search, mode: "insensitive" } },
            { legacyStudentNo: { contains: filters.search, mode: "insensitive" } },
            { phone: { contains: filters.search } },
            { guardians: { some: { guardian: { phone: { contains: filters.search } } } } },
          ],
        }
      : {}),
  };
};

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const prismaStudentRepository: StudentRepository = {
  async findMany(branchId, filters) {
    const where = buildWhere(branchId, filters);
    // Count and page in parallel (one round trip); a list needs no transaction.
    const [total, rows] = await Promise.all([
      prisma.student.count({ where }),
      prisma.student.findMany({
        where,
        select: summarySelect,
        orderBy: [{ fullName: "asc" }, { studentNumber: "asc" }],
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
    ]);
    return { total, items: rows.map(toSummary) };
  },
  async findById(studentId) {
    const row = await prisma.student.findUnique({ where: { id: studentId }, select: detailSelect });
    return row ? toDetail(row) : null;
  },
  async updateProfile(studentId, data) {
    await prisma.student.update({ where: { id: studentId }, data });
  },
  async findStudentByBirthCertificateHash(branchId, hash) {
    return prisma.student.findFirst({
      where: { branchId, birthCertificateHash: hash },
      select: { id: true, studentNumber: true },
    });
  },
  async findGuardianByPhoneAndName(branchId, phone, name) {
    const found = await prisma.guardian.findFirst({
      where: { branchId, phone, name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    return found?.id ?? null;
  },
  async addGuardian(studentId, branchId, existingGuardianId, input) {
    await prisma.$transaction(async (transaction) => {
      const guardianId =
        existingGuardianId ??
        (
          await transaction.guardian.create({
            data: {
              branchId,
              name: input.name,
              phone: input.phone,
              email: input.email ?? null,
              occupation: input.occupation ?? null,
              address: input.address ?? null,
            },
            select: { id: true },
          })
        ).id;
      if (input.isPrimary) {
        await transaction.studentGuardian.updateMany({
          where: { studentId },
          data: { isPrimary: false },
        });
      }
      await transaction.studentGuardian.create({
        data: {
          studentId,
          guardianId,
          relation: input.relation,
          isPrimary: input.isPrimary ?? false,
          isEmergency: input.isPrimary ?? false,
        },
      });
    }, transactionOptions);
  },
  async updateGuardian(studentId, guardianId, guardian, link) {
    await prisma.$transaction(async (transaction) => {
      if (Object.keys(guardian).length > 0) {
        await transaction.guardian.update({ where: { id: guardianId }, data: guardian });
      }
      if (link.isPrimary === true) {
        await transaction.studentGuardian.updateMany({
          where: { studentId, guardianId: { not: guardianId } },
          data: { isPrimary: false },
        });
      }
      if (link.relation !== undefined || link.isPrimary !== undefined) {
        await transaction.studentGuardian.update({
          where: { studentId_guardianId: { studentId, guardianId } },
          data: link,
        });
      }
    }, transactionOptions);
  },
  async findActiveEnrollment(studentId) {
    return prisma.enrollment.findFirst({
      where: { studentId, status: "ACTIVE" },
      select: { id: true, academicYearId: true, classId: true, sectionId: true, rollNumber: true },
    });
  },
  async findSection(sectionId) {
    return prisma.section.findUnique({
      where: { id: sectionId },
      select: { branchId: true, classId: true, academicYearId: true, status: true, capacity: true },
    });
  },
  async countActiveEnrollments(sectionId, excludeEnrollmentId) {
    return prisma.enrollment.count({
      where: { sectionId, status: "ACTIVE", id: { not: excludeEnrollmentId } },
    });
  },
  async isRollTaken(sectionId, academicYearId, rollNumber, excludeEnrollmentId) {
    const found = await prisma.enrollment.findFirst({
      where: { sectionId, academicYearId, rollNumber, id: { not: excludeEnrollmentId } },
      select: { id: true },
    });
    return found !== null;
  },
  async updateEnrollment(enrollmentId, data) {
    await prisma.enrollment.update({ where: { id: enrollmentId }, data });
  },
};

const notFound = () =>
  new AppError(404, "The requested student was not found", { code: "STUDENT_NOT_FOUND" });
const guardianNotFound = () =>
  new AppError(404, "The requested guardian is not linked to this student", {
    code: "STUDENT_GUARDIAN_NOT_FOUND",
  });
const guardianAlreadyLinked = () =>
  new AppError(409, "This guardian is already linked to the student", {
    code: "STUDENT_GUARDIAN_EXISTS",
  });
const primaryRequired = () =>
  new AppError(409, "Choose another primary guardian before removing this one as primary", {
    code: "STUDENT_PRIMARY_GUARDIAN_REQUIRED",
  });
const birthCertificateExists = (studentNumber: string | null) =>
  new AppError(
    409,
    studentNumber
      ? `Another student in this branch already has this birth registration number (${studentNumber})`
      : "Another student in this branch already has this birth registration number",
    { code: "STUDENT_BIRTH_CERTIFICATE_EXISTS", details: { studentNumber } },
  );
const legacyNumberExists = () =>
  new AppError(409, "Another student in this branch already has this previous-system ID", {
    code: "STUDENT_LEGACY_NO_EXISTS",
  });
const noActiveEnrollment = () =>
  new AppError(409, "This student has no active enrollment", {
    code: "STUDENT_NO_ACTIVE_ENROLLMENT",
  });
const invalidSection = (reason: string) =>
  new AppError(422, "The selected section cannot be used for this enrollment", {
    code: "ENROLLMENT_SECTION_INVALID",
    details: { fields: [{ field: "sectionId", reason }] },
  });
const rollWithoutSection = () =>
  new AppError(422, "Select a section before giving a roll number", {
    code: "ENROLLMENT_ROLL_REQUIRES_SECTION",
  });
const rollTaken = () =>
  new AppError(409, "This roll number is already used in the selected section", {
    code: "ENROLLMENT_ROLL_TAKEN",
  });

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

type StudentServiceOptions = Readonly<{
  repository?: StudentRepository;
  audit?: AuditServiceOptions;
  cipher?: FieldCipher;
}>;

// Purpose label shared with the admission service for the lookup hash.
const BIRTH_REGISTRATION = "birth-registration";

const createStudentService = (options: StudentServiceOptions = {}) => {
  const repository = options.repository ?? prismaStudentRepository;
  const cipher = options.cipher ?? getFieldCipher();

  // The repository returns the encrypted value; the profile shows it decrypted.
  const getForBranch = async (studentId: string, branchId: string): Promise<StudentDetail> => {
    const item = await repository.findById(studentId);
    if (!item || item.branchId !== branchId) {
      throw notFound();
    }
    return { ...item, birthCertificateNo: cipher.decryptOrNull(item.birthCertificateNo) };
  };

  const audit = (
    action: string,
    student: StudentDetail,
    context: StudentAuditContext,
    data: Readonly<{ beforeData?: object; afterData?: object }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "students",
        branchId: student.branchId,
        entityType: "Student",
        entityId: student.id,
        ...(data.beforeData ? { beforeData: { ...data.beforeData } } : {}),
        ...(data.afterData ? { afterData: { ...data.afterData } } : {}),
      },
      options.audit,
    );

  const changedKeys = (input: object): string[] =>
    Object.entries(input)
      .filter(([, value]) => value !== undefined)
      .map(([key]) => key);

  const updateStudent = async (
    studentId: string,
    branchId: string,
    input: UpdateStudentInput,
    context: StudentAuditContext,
  ): Promise<StudentDetail> => {
    const before = await getForBranch(studentId, branchId);
    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      if (value !== undefined && key !== "birthCertificateNo") {
        data[key] = value;
      }
    }
    let birthCertificateHash: string | null = null;
    if (input.birthCertificateNo !== undefined) {
      const plain = input.birthCertificateNo;
      birthCertificateHash = plain ? cipher.lookupHash(BIRTH_REGISTRATION, plain) : null;
      if (birthCertificateHash) {
        const other = await repository.findStudentByBirthCertificateHash(
          branchId,
          birthCertificateHash,
        );
        if (other && other.id !== studentId) {
          throw birthCertificateExists(other.studentNumber);
        }
      }
      data.birthCertificateNo = plain ? cipher.encrypt(plain) : null;
      data.birthCertificateHash = birthCertificateHash;
    }
    // A single name field is used; first/last are kept in sync for the schema.
    if (input.fullName !== undefined) {
      data.firstName = input.fullName;
      data.lastName = null;
    }
    try {
      await repository.updateProfile(studentId, data);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        // A concurrent change took the birth registration number or legacy ID.
        const other = birthCertificateHash
          ? await repository.findStudentByBirthCertificateHash(branchId, birthCertificateHash)
          : null;
        throw other && other.id !== studentId
          ? birthCertificateExists(other.studentNumber)
          : legacyNumberExists();
      }
      throw error;
    }
    const item = await getForBranch(studentId, branchId);
    // Personal values are not copied into the audit log; only what changed.
    await audit("STUDENT_UPDATED", item, context, {
      beforeData: { studentNumber: before.studentNumber, fullName: before.fullName },
      afterData: {
        studentNumber: item.studentNumber,
        fullName: item.fullName,
        changedFields: changedKeys(input),
      },
    });
    return item;
  };

  const addGuardian = async (
    studentId: string,
    branchId: string,
    input: AddGuardianInput,
    context: StudentAuditContext,
  ): Promise<StudentDetail> => {
    const before = await getForBranch(studentId, branchId);
    // The same person (same phone and name in the branch) is reused, so a
    // sibling's parent is one guardian record.
    const existingGuardianId = await repository.findGuardianByPhoneAndName(
      branchId,
      input.phone,
      input.name,
    );
    if (
      existingGuardianId &&
      before.guardians.some((link) => link.guardianId === existingGuardianId)
    ) {
      throw guardianAlreadyLinked();
    }
    const isPrimary = input.isPrimary === true || before.guardians.length === 0;
    await repository.addGuardian(studentId, branchId, existingGuardianId, {
      ...input,
      isPrimary,
    });
    const item = await getForBranch(studentId, branchId);
    await audit("STUDENT_GUARDIAN_ADDED", item, context, {
      afterData: {
        studentNumber: item.studentNumber,
        relation: input.relation,
        isPrimary,
        reusedExistingGuardian: existingGuardianId !== null,
      },
    });
    return item;
  };

  const updateGuardian = async (
    studentId: string,
    branchId: string,
    guardianId: string,
    input: UpdateGuardianInput,
    context: StudentAuditContext,
  ): Promise<StudentDetail> => {
    const before = await getForBranch(studentId, branchId);
    const link = before.guardians.find((item) => item.guardianId === guardianId);
    if (!link) {
      throw guardianNotFound();
    }
    // At least one primary guardian (the SMS contact) must remain.
    if (input.isPrimary === false && link.isPrimary) {
      throw primaryRequired();
    }

    const guardian: Partial<GuardianFields> = {};
    for (const key of ["name", "phone", "email", "occupation", "address"] as const) {
      const value = input[key];
      if (value !== undefined) {
        (guardian as Record<string, unknown>)[key] = value;
      }
    }
    await repository.updateGuardian(studentId, guardianId, guardian, {
      ...(input.relation === undefined ? {} : { relation: input.relation }),
      ...(input.isPrimary === undefined ? {} : { isPrimary: input.isPrimary }),
    });
    const item = await getForBranch(studentId, branchId);
    await audit("STUDENT_GUARDIAN_UPDATED", item, context, {
      afterData: {
        studentNumber: item.studentNumber,
        guardianId,
        changedFields: changedKeys(input),
      },
    });
    return item;
  };

  const updateEnrollment = async (
    studentId: string,
    branchId: string,
    input: UpdateEnrollmentInput,
    context: StudentAuditContext,
  ): Promise<Readonly<{ student: StudentDetail; warnings: readonly string[] }>> => {
    const before = await getForBranch(studentId, branchId);
    const enrollment = await repository.findActiveEnrollment(studentId);
    if (!enrollment) {
      throw noActiveEnrollment();
    }

    const sectionId = input.sectionId === undefined ? enrollment.sectionId : input.sectionId;
    // Moving to another section clears the old roll unless a new one is given.
    const sectionChanged = sectionId !== enrollment.sectionId;
    const rollNumber =
      input.rollNumber !== undefined
        ? input.rollNumber
        : sectionChanged
          ? null
          : enrollment.rollNumber;

    if (rollNumber && !sectionId) {
      throw rollWithoutSection();
    }

    const warnings: string[] = [];
    if (sectionId && sectionChanged) {
      const section = await repository.findSection(sectionId);
      if (
        !section ||
        section.branchId !== branchId ||
        section.classId !== enrollment.classId ||
        section.academicYearId !== enrollment.academicYearId
      ) {
        throw invalidSection("NOT_FOUND");
      }
      if (section.status !== "ACTIVE") {
        throw invalidSection("INACTIVE");
      }
      // Approved default: a full section only produces a warning.
      if (
        section.capacity !== null &&
        (await repository.countActiveEnrollments(sectionId, enrollment.id)) >= section.capacity
      ) {
        warnings.push("SECTION_CAPACITY_EXCEEDED");
      }
    }
    if (
      sectionId &&
      rollNumber &&
      (await repository.isRollTaken(
        sectionId,
        enrollment.academicYearId,
        rollNumber,
        enrollment.id,
      ))
    ) {
      throw rollTaken();
    }

    try {
      await repository.updateEnrollment(enrollment.id, { sectionId, rollNumber });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw rollTaken();
      }
      throw error;
    }

    const item = await getForBranch(studentId, branchId);
    await audit("STUDENT_ENROLLMENT_UPDATED", item, context, {
      beforeData: {
        studentNumber: before.studentNumber,
        section: before.currentEnrollment?.section?.name ?? null,
        rollNumber: before.currentEnrollment?.rollNumber ?? null,
      },
      afterData: {
        studentNumber: item.studentNumber,
        section: item.currentEnrollment?.section?.name ?? null,
        rollNumber: item.currentEnrollment?.rollNumber ?? null,
      },
    });
    return { student: item, warnings };
  };

  return {
    addGuardian,
    getForBranch,
    listStudents: (branchId: string, filters: StudentListFilters) =>
      repository.findMany(branchId, filters),
    updateEnrollment,
    updateGuardian,
    updateStudent,
  };
};

const studentService = createStudentService();

export { createStudentService, prismaStudentRepository, studentService };
export type { StudentServiceOptions };
