import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import { type FieldCipher, getFieldCipher, maskIdentifier } from "../../utility/fieldEncryption";
import type {
  CreateEmployeeInput,
  EmployeeAuditContext,
  EmployeeCreateData,
  EmployeeListFilters,
  EmployeeListResult,
  EmployeeRecord,
  EmployeeReferenceKind,
  EmployeeRepository,
  EmployeeUpdateData,
  EmployeeView,
  OptionalEmployeeFields,
  UpdateEmployeeInput,
} from "./employee.interface";

const select = {
  id: true,
  branchId: true,
  employeeNo: true,
  firstName: true,
  lastName: true,
  fullName: true,
  employeeType: true,
  employmentType: true,
  departmentId: true,
  designationId: true,
  shiftId: true,
  department: { select: { id: true, name: true } },
  designation: { select: { id: true, name: true } },
  shift: { select: { id: true, name: true, code: true } },
  teacherProfile: { select: { qualification: true, specialization: true } },
  phone: true,
  email: true,
  dateOfBirth: true,
  gender: true,
  bloodGroup: true,
  nationalId: true,
  bankName: true,
  bankBranchName: true,
  bankAccountName: true,
  bankAccountNo: true,
  address: true,
  joiningDate: true,
  leavingDate: true,
  photoFileId: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

type SelectedEmployee = Prisma.EmployeeGetPayload<{ select: typeof select }>;

const toRecord = (item: SelectedEmployee): EmployeeRecord => ({
  ...item,
  employeeType: item.employeeType as EmployeeRecord["employeeType"],
  employmentType: item.employmentType as EmployeeRecord["employmentType"],
  gender: item.gender as EmployeeRecord["gender"],
  status: item.status as EmployeeRecord["status"],
});

const buildWhere = (branchId: string, filters: EmployeeListFilters): Prisma.EmployeeWhereInput => ({
  branchId,
  ...(filters.status ? { status: filters.status } : {}),
  ...(filters.employeeType ? { employeeType: filters.employeeType } : {}),
  ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
  ...(filters.designationId ? { designationId: filters.designationId } : {}),
  ...(filters.shiftId ? { shiftId: filters.shiftId } : {}),
  ...(filters.gender ? { gender: filters.gender } : {}),
  ...(filters.search
    ? {
        OR: [
          { fullName: { contains: filters.search, mode: "insensitive" } },
          { employeeNo: { contains: filters.search, mode: "insensitive" } },
          { phone: { contains: filters.search } },
        ],
      }
    : {}),
});

const referenceSelect = { branchId: true, status: true } as const;

const prismaEmployeeRepository: EmployeeRepository = {
  async findMany(branchId, filters): Promise<EmployeeListResult> {
    const where = buildWhere(branchId, filters);
    // Count and page in parallel (one round trip); a list needs no transaction.
    const [total, items] = await Promise.all([
      prisma.employee.count({ where }),
      prisma.employee.findMany({
        where,
        select,
        orderBy: [{ fullName: "asc" }, { employeeNo: "asc" }],
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
    ]);
    return { total, items: items.map(toRecord) };
  },
  async findById(employeeId) {
    const item = await prisma.employee.findUnique({ where: { id: employeeId }, select });
    return item ? toRecord(item) : null;
  },
  async findReference(kind, id) {
    if (kind === "department") {
      return prisma.department.findUnique({ where: { id }, select: referenceSelect });
    }
    if (kind === "designation") {
      return prisma.designation.findUnique({ where: { id }, select: referenceSelect });
    }
    return prisma.shift.findUnique({ where: { id }, select: referenceSelect });
  },
  async create(data) {
    const { teacherProfile, ...fields } = data;
    return toRecord(
      await prisma.employee.create({
        data: {
          ...fields,
          ...(teacherProfile ? { teacherProfile: { create: teacherProfile } } : {}),
        },
        select,
      }),
    );
  },
  async update(employeeId, data) {
    const { teacherProfile, ...fields } = data;
    return toRecord(
      await prisma.employee.update({
        where: { id: employeeId },
        data: {
          ...fields,
          ...(teacherProfile
            ? { teacherProfile: { upsert: { create: teacherProfile, update: teacherProfile } } }
            : {}),
        },
        select,
      }),
    );
  },
  async setStatus(employeeId, status) {
    return toRecord(
      await prisma.employee.update({ where: { id: employeeId }, data: { status }, select }),
    );
  },
  async countTeachingAssignments(employeeId) {
    return prisma.teacherAssignment.count({ where: { employeeId } });
  },
  async countClassTeacherSections(employeeId) {
    return prisma.section.count({ where: { classTeacherId: employeeId } });
  },
  async findIdByNationalIdHash(hash) {
    const row = await prisma.employee.findUnique({
      where: { nationalIdHash: hash },
      select: { id: true },
    });
    return row?.id ?? null;
  },
};

// The lookup-hash purpose of an employee NID (fieldEncryption.ts).
const NATIONAL_ID = "employee-national-id";

const notFound = () =>
  new AppError(404, "The requested employee was not found", { code: "EMPLOYEE_NOT_FOUND" });
const duplicateNumber = () =>
  new AppError(409, "An employee with this employee number already exists for this branch", {
    code: "EMPLOYEE_NUMBER_EXISTS",
  });
const invalidReferences = (fields: readonly string[]) =>
  new AppError(
    422,
    "The selected department, designation, or shift must be active and belong to this branch",
    { code: "EMPLOYEE_REFERENCE_INVALID", details: { fields } },
  );
const invalidDateRange = () =>
  new AppError(400, "Leaving date must be on or after joining date", {
    code: "EMPLOYEE_DATE_RANGE_INVALID",
  });

const teacherProfileNotAllowed = () =>
  new AppError(422, "Qualification and specialization can only be set for teachers", {
    code: "EMPLOYEE_TEACHER_PROFILE_NOT_ALLOWED",
  });
const hasTeachingAssignments = () =>
  new AppError(
    409,
    "This teacher still has teaching assignments; remove them before changing the type to staff",
    { code: "EMPLOYEE_HAS_TEACHING_ASSIGNMENTS" },
  );
const isClassTeacher = () =>
  new AppError(
    409,
    "This teacher is the class teacher of a section; change the class teacher before changing the type to staff",
    { code: "EMPLOYEE_IS_CLASS_TEACHER" },
  );

const duplicateNationalId = () =>
  new AppError(409, "Another employee already has this NID", {
    code: "EMPLOYEE_NATIONAL_ID_EXISTS",
  });

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const buildFullName = (firstName: string, lastName: string | null): string =>
  [firstName, lastName].filter(Boolean).join(" ");

const toDateText = (value: Date | null): string | null =>
  value ? value.toISOString().slice(0, 10) : null;

// Audit data must be plain JSON, so dates are written as YYYY-MM-DD strings.
// The NID and account number are never written, only whether they are set.
const snapshot = (item: EmployeeRecord) => ({
  bankName: item.bankName,
  bankBranchName: item.bankBranchName,
  bankAccountName: item.bankAccountName,
  hasNationalId: item.nationalId !== null,
  hasBankAccountNo: item.bankAccountNo !== null,
  employeeNo: item.employeeNo,
  fullName: item.fullName,
  employeeType: item.employeeType,
  employmentType: item.employmentType,
  departmentId: item.departmentId,
  designationId: item.designationId,
  shiftId: item.shiftId,
  phone: item.phone,
  email: item.email,
  dateOfBirth: toDateText(item.dateOfBirth),
  gender: item.gender,
  bloodGroup: item.bloodGroup,
  address: item.address,
  joiningDate: toDateText(item.joiningDate),
  leavingDate: toDateText(item.leavingDate),
  qualification: item.teacherProfile?.qualification ?? null,
  specialization: item.teacherProfile?.specialization ?? null,
  status: item.status,
});

const referenceFields = [
  ["departmentId", "department"],
  ["designationId", "designation"],
  ["shiftId", "shift"],
] as const satisfies readonly (readonly [keyof OptionalEmployeeFields, EmployeeReferenceKind])[];

const updatableFields = [
  "employeeNo",
  "firstName",
  "lastName",
  "employeeType",
  "employmentType",
  "departmentId",
  "designationId",
  "shiftId",
  "phone",
  "email",
  "dateOfBirth",
  "gender",
  "bloodGroup",
  "bankName",
  "bankBranchName",
  "bankAccountName",
  "address",
  "joiningDate",
  "leavingDate",
] as const satisfies readonly (keyof UpdateEmployeeInput)[];

type EmployeeServiceOptions = Readonly<{
  repository?: EmployeeRepository;
  audit?: AuditServiceOptions;
  cipher?: FieldCipher;
}>;

const createEmployeeService = (options: EmployeeServiceOptions = {}) => {
  const repository = options.repository ?? prismaEmployeeRepository;
  const cipherOf = () => options.cipher ?? getFieldCipher();

  // The API view: decrypted for users who may change the employee (reveal),
  // otherwise the last four digits only.
  const viewOf = (item: EmployeeRecord, reveal: boolean): EmployeeView => {
    const cipher = cipherOf();
    const nationalId = cipher.decryptOrNull(item.nationalId);
    const bankAccountNo = cipher.decryptOrNull(item.bankAccountNo);
    return {
      ...item,
      nationalId: reveal ? nationalId : maskIdentifier(nationalId),
      bankAccountNo: reveal ? bankAccountNo : maskIdentifier(bankAccountNo),
      identifiersMasked: !reveal,
    };
  };

  // The encrypted columns for an NID and account number given in a request
  // (undefined = unchanged, null = clear). A repeated NID is refused.
  const identifierData = async (
    input: Readonly<{ nationalId?: string | null; bankAccountNo?: string | null }>,
    employeeId: string | null,
  ) => {
    const cipher = cipherOf();
    const data: Record<string, string | null> = {};
    if (input.nationalId !== undefined) {
      const hash = input.nationalId ? cipher.lookupHash(NATIONAL_ID, input.nationalId) : null;
      if (hash) {
        const owner = await repository.findIdByNationalIdHash(hash);
        if (owner && owner !== employeeId) throw duplicateNationalId();
      }
      data.nationalId = input.nationalId ? cipher.encrypt(input.nationalId) : null;
      data.nationalIdHash = hash;
    }
    if (input.bankAccountNo !== undefined) {
      data.bankAccountNo = input.bankAccountNo ? cipher.encrypt(input.bankAccountNo) : null;
    }
    return data;
  };

  const getForBranch = async (employeeId: string, branchId: string): Promise<EmployeeRecord> => {
    const item = await repository.findById(employeeId);
    if (!item || item.branchId !== branchId) {
      throw notFound();
    }
    return item;
  };

  // A newly linked department/designation/shift must exist, be ACTIVE, and
  // belong to the employee's branch. Department and designation may also be
  // organization-wide (branchId NULL), matching the database trigger. A link
  // that is unchanged on update is not re-validated, so deactivating a master
  // does not block unrelated edits to existing employees.
  const validateReferences = async (
    branchId: string,
    input: OptionalEmployeeFields,
    before?: EmployeeRecord,
  ): Promise<void> => {
    const invalidFields: string[] = [];

    for (const [field, kind] of referenceFields) {
      const id = input[field];
      if (id === undefined || id === null || id === before?.[field]) {
        continue;
      }

      const reference = await repository.findReference(kind, id);
      const inScope =
        reference !== null &&
        (reference.branchId === branchId || (reference.branchId === null && kind !== "shift"));

      if (!inScope || reference.status !== "ACTIVE") {
        invalidFields.push(field);
      }
    }

    if (invalidFields.length > 0) {
      throw invalidReferences(invalidFields);
    }
  };

  const assertDateRange = (joiningDate: Date | null, leavingDate: Date | null): void => {
    if (joiningDate && leavingDate && leavingDate < joiningDate) {
      throw invalidDateRange();
    }
  };

  // A unique clash is the employee number, or (when two saves race) the NID.
  const persist = async <T>(
    operation: () => Promise<T>,
    nationalIdHash: string | null = null,
    employeeId: string | null = null,
  ): Promise<T> => {
    try {
      return await operation();
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        if (nationalIdHash) {
          const owner = await repository.findIdByNationalIdHash(nationalIdHash);
          if (owner && owner !== employeeId) throw duplicateNationalId();
        }
        throw duplicateNumber();
      }
      throw error;
    }
  };

  const createEmployee = async (
    input: CreateEmployeeInput,
    context: EmployeeAuditContext,
  ): Promise<EmployeeRecord> => {
    await validateReferences(input.branchId, input);
    assertDateRange(input.joiningDate ?? null, input.leavingDate ?? null);
    const hasProfileValue = input.qualification != null || input.specialization != null;
    if (input.employeeType !== "TEACHER" && hasProfileValue) {
      throw teacherProfileNotAllowed();
    }

    const lastName = input.lastName ?? null;
    const identifiers = await identifierData(
      { nationalId: input.nationalId ?? null, bankAccountNo: input.bankAccountNo ?? null },
      null,
    );
    const data: EmployeeCreateData = {
      branchId: input.branchId,
      employeeNo: input.employeeNo,
      firstName: input.firstName,
      lastName,
      fullName: buildFullName(input.firstName, lastName),
      employeeType: input.employeeType,
      employmentType: input.employmentType ?? null,
      departmentId: input.departmentId ?? null,
      designationId: input.designationId ?? null,
      shiftId: input.shiftId ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      dateOfBirth: input.dateOfBirth ?? null,
      gender: input.gender ?? null,
      bloodGroup: input.bloodGroup ?? null,
      nationalId: identifiers.nationalId ?? null,
      nationalIdHash: identifiers.nationalIdHash ?? null,
      bankName: input.bankName ?? null,
      bankBranchName: input.bankBranchName ?? null,
      bankAccountName: input.bankAccountName ?? null,
      bankAccountNo: identifiers.bankAccountNo ?? null,
      address: input.address ?? null,
      joiningDate: input.joiningDate ?? null,
      leavingDate: input.leavingDate ?? null,
      teacherProfile: hasProfileValue
        ? {
            qualification: input.qualification ?? null,
            specialization: input.specialization ?? null,
          }
        : null,
    };

    const item = await persist(() => repository.create(data), data.nationalIdHash);
    await recordAuditEvent(
      {
        ...context,
        action: "EMPLOYEE_CREATED",
        module: "employees",
        branchId: item.branchId,
        entityType: "Employee",
        entityId: item.id,
        afterData: snapshot(item),
      },
      options.audit,
    );
    return item;
  };

  const updateEmployee = async (
    employeeId: string,
    branchId: string,
    input: UpdateEmployeeInput,
    context: EmployeeAuditContext,
  ): Promise<EmployeeRecord> => {
    const before = await getForBranch(employeeId, branchId);
    await validateReferences(branchId, input, before);
    assertDateRange(
      input.joiningDate === undefined ? before.joiningDate : input.joiningDate,
      input.leavingDate === undefined ? before.leavingDate : input.leavingDate,
    );

    const effectiveType = input.employeeType ?? before.employeeType;
    if (
      effectiveType !== "TEACHER" &&
      (input.qualification != null || input.specialization != null)
    ) {
      throw teacherProfileNotAllowed();
    }
    // A teacher with assignments cannot silently become staff.
    if (
      before.employeeType === "TEACHER" &&
      effectiveType !== "TEACHER" &&
      (await repository.countTeachingAssignments(employeeId)) > 0
    ) {
      throw hasTeachingAssignments();
    }
    if (
      before.employeeType === "TEACHER" &&
      effectiveType !== "TEACHER" &&
      (await repository.countClassTeacherSections(employeeId)) > 0
    ) {
      throw isClassTeacher();
    }

    const changes: Record<string, unknown> = {};
    for (const field of updatableFields) {
      if (input[field] !== undefined) {
        changes[field] = input[field];
      }
    }
    if (input.firstName !== undefined || input.lastName !== undefined) {
      changes.fullName = buildFullName(
        input.firstName ?? before.firstName,
        input.lastName === undefined ? before.lastName : input.lastName,
      );
    }

    if (
      effectiveType === "TEACHER" &&
      (input.qualification !== undefined || input.specialization !== undefined)
    ) {
      changes.teacherProfile = {
        qualification:
          input.qualification === undefined
            ? (before.teacherProfile?.qualification ?? null)
            : input.qualification,
        specialization:
          input.specialization === undefined
            ? (before.teacherProfile?.specialization ?? null)
            : input.specialization,
      };
    }

    // Which secret identifiers really change; their values never reach the log.
    const cipher = cipherOf();
    const sensitiveChanged = (["nationalId", "bankAccountNo"] as const).filter(
      (field) => input[field] !== undefined && input[field] !== cipher.decryptOrNull(before[field]),
    );
    const identifiers = await identifierData(
      {
        ...(sensitiveChanged.includes("nationalId")
          ? { nationalId: input.nationalId ?? null }
          : {}),
        ...(sensitiveChanged.includes("bankAccountNo")
          ? { bankAccountNo: input.bankAccountNo ?? null }
          : {}),
      },
      employeeId,
    );
    Object.assign(changes, identifiers);

    const item = await persist(
      () => repository.update(employeeId, changes as EmployeeUpdateData),
      identifiers.nationalIdHash ?? null,
      employeeId,
    );
    await recordAuditEvent(
      {
        ...context,
        action: "EMPLOYEE_UPDATED",
        module: "employees",
        branchId,
        entityType: "Employee",
        entityId: item.id,
        beforeData: snapshot(before),
        afterData: {
          ...snapshot(item),
          ...(sensitiveChanged.length > 0 ? { identifiersChanged: [...sensitiveChanged] } : {}),
        },
      },
      options.audit,
    );
    return item;
  };

  const setEmployeeStatus = async (
    employeeId: string,
    branchId: string,
    status: "ACTIVE" | "INACTIVE",
    context: EmployeeAuditContext,
  ): Promise<EmployeeRecord> => {
    const before = await getForBranch(employeeId, branchId);
    const item = await repository.setStatus(employeeId, status);
    await recordAuditEvent(
      {
        ...context,
        action: status === "ACTIVE" ? "EMPLOYEE_ACTIVATED" : "EMPLOYEE_DEACTIVATED",
        module: "employees",
        branchId,
        entityType: "Employee",
        entityId: item.id,
        beforeData: snapshot(before),
        afterData: snapshot(item),
      },
      options.audit,
    );
    return item;
  };

  return {
    createEmployee,
    getForBranch,
    listEmployees: (branchId: string, filters: EmployeeListFilters) =>
      repository.findMany(branchId, filters),
    setEmployeeStatus,
    updateEmployee,
    viewOf,
  };
};

const employeeService = createEmployeeService();

export { createEmployeeService, employeeService, prismaEmployeeRepository };
export type { EmployeeServiceOptions };
