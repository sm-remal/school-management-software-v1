import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { Prisma } from "../../../generated/prisma/client";
import type {
  EmployeeRecord,
  EmployeeReference,
  EmployeeReferenceKind,
  EmployeeRepository,
} from "../../../src/modules/employees/employee.interface";
import { createEmployeeService } from "../../../src/modules/employees/employee.service";
import { createEmployeeSchema } from "../../../src/modules/employees/employee.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";
import { createFieldCipher } from "../../../src/utility/fieldEncryption";

const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const employeeId = "fc720b1a-bb59-4b34-8eaf-aa86d04edcf3";
const mugdaDepartmentId = "0b6c3a51-6a55-4d0f-9d71-8f0d1c2b3a11";
const narayanganjDepartmentId = "1c7d4b62-7b66-4e1a-8e82-9a1e2d3c4b22";
const globalDepartmentId = "2d8e5c73-8c77-4f2b-9f93-ab2f3e4d5c33";
const inactiveDesignationId = "3e9f6d84-9d88-4a3c-8aa4-bc304f5e6d44";
const globalShiftId = "4fa07e95-ae99-4b4d-9bb5-cd415a6f7e55";

const context = {
  actorId: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};

const references: Record<string, EmployeeReference> = {
  [mugdaDepartmentId]: { branchId: mugdaId, status: "ACTIVE" },
  [narayanganjDepartmentId]: { branchId: narayanganjId, status: "ACTIVE" },
  [globalDepartmentId]: { branchId: null, status: "ACTIVE" },
  [inactiveDesignationId]: { branchId: mugdaId, status: "INACTIVE" },
  [globalShiftId]: { branchId: null, status: "ACTIVE" },
};

const record = (overrides: Partial<EmployeeRecord> = {}): EmployeeRecord => ({
  id: employeeId,
  branchId: mugdaId,
  employeeNo: "T-1001",
  firstName: "Abdul",
  lastName: "Karim",
  fullName: "Abdul Karim",
  employeeType: "TEACHER",
  employmentType: null,
  departmentId: null,
  designationId: null,
  shiftId: null,
  department: null,
  designation: null,
  shift: null,
  phone: null,
  email: null,
  dateOfBirth: null,
  gender: null,
  address: null,
  joiningDate: null,
  leavingDate: null,
  photoFileId: null,
  bloodGroup: null,
  nationalId: null,
  bankName: null,
  bankBranchName: null,
  bankAccountName: null,
  bankAccountNo: null,
  teacherProfile: null,
  status: "ACTIVE",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  ...overrides,
});

const duplicateError = () =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "test",
  });

type RepositoryOptions = Readonly<{
  initial?: EmployeeRecord | null;
  failCreate?: boolean;
  teachingAssignments?: number;
  classTeacherSections?: number;
  // NID lookup hashes already used by other employees.
  takenHashes?: readonly string[];
}>;

const createRepository = ({
  initial = record(),
  failCreate = false,
  teachingAssignments = 0,
  classTeacherSections = 0,
  takenHashes = [],
}: RepositoryOptions = {}) => {
  let item = initial;
  const lookups: [EmployeeReferenceKind, string][] = [];
  const repository: EmployeeRepository = {
    findMany: async (branchId) => ({
      items: item && item.branchId === branchId ? [item] : [],
      total: item && item.branchId === branchId ? 1 : 0,
    }),
    findById: async (id) => (item?.id === id ? item : null),
    findReference: async (kind, id) => {
      lookups.push([kind, id]);
      return references[id] ?? null;
    },
    create: async (data) => {
      if (failCreate) {
        throw duplicateError();
      }
      item = record({ ...data });
      return item;
    },
    update: async (_id, data) => {
      assert.ok(item);
      item = { ...item, ...data };
      return item;
    },
    setStatus: async (_id, status) => {
      assert.ok(item);
      item = { ...item, status };
      return item;
    },
    countTeachingAssignments: async () => teachingAssignments,
    countClassTeacherSections: async () => classTeacherSections,
    findIdByNationalIdHash: async (hash) =>
      takenHashes.includes(hash)
        ? "someone-else"
        : (item as { nationalIdHash?: string } | null)?.nationalIdHash === hash
          ? (item?.id ?? null)
          : null,
  };
  return { repository, lookups };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const newEmployee = {
  branchId: mugdaId,
  employeeNo: "T-2002",
  firstName: "Fatema",
  employeeType: "TEACHER" as const,
};

describe("employee service", () => {
  it("does not disclose an employee from another branch", async () => {
    const service = createEmployeeService({ repository: createRepository().repository });
    await assert.rejects(
      () => service.getForBranch(employeeId, narayanganjId),
      hasCode("EMPLOYEE_NOT_FOUND"),
    );
  });

  it("rejects a department that belongs to another branch", async () => {
    const service = createEmployeeService({ repository: createRepository().repository });
    await assert.rejects(
      () =>
        service.createEmployee({ ...newEmployee, departmentId: narayanganjDepartmentId }, context),
      (error: unknown) =>
        hasCode("EMPLOYEE_REFERENCE_INVALID")(error) &&
        JSON.stringify((error as { details?: unknown }).details).includes("departmentId"),
    );
  });

  it("rejects an inactive designation and an organization-wide shift", async () => {
    const service = createEmployeeService({ repository: createRepository().repository });
    await assert.rejects(
      () =>
        service.createEmployee(
          { ...newEmployee, designationId: inactiveDesignationId, shiftId: globalShiftId },
          context,
        ),
      (error: unknown) => {
        const details = JSON.stringify((error as { details?: unknown }).details);
        return (
          hasCode("EMPLOYEE_REFERENCE_INVALID")(error) &&
          details.includes("designationId") &&
          details.includes("shiftId")
        );
      },
    );
  });

  it("creates, derives the full name, accepts an organization-wide department, and audits", async () => {
    const auditEvents: PersistedAuditEvent[] = [];
    const service = createEmployeeService({
      repository: createRepository({ initial: null }).repository,
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });
    const employee = await service.createEmployee(
      {
        ...newEmployee,
        lastName: "Begum",
        departmentId: globalDepartmentId,
        joiningDate: new Date("2026-02-01T00:00:00.000Z"),
      },
      context,
    );

    assert.equal(employee.fullName, "Fatema Begum");
    assert.equal(employee.departmentId, globalDepartmentId);
    assert.equal(auditEvents[0]?.action, "EMPLOYEE_CREATED");
    assert.equal(auditEvents[0]?.module, "employees");
    assert.equal(auditEvents[0]?.branchId, mugdaId);
    assert.equal(auditEvents[0]?.afterData?.joiningDate, "2026-02-01");
  });

  it("maps a duplicate employee number to a conflict", async () => {
    const service = createEmployeeService({
      repository: createRepository({ initial: null, failCreate: true }).repository,
    });
    await assert.rejects(
      () => service.createEmployee(newEmployee, context),
      hasCode("EMPLOYEE_NUMBER_EXISTS"),
    );
  });

  it("does not re-validate an unchanged link and recomputes the full name", async () => {
    const { repository, lookups } = createRepository({
      initial: record({ designationId: inactiveDesignationId }),
    });
    const service = createEmployeeService({
      repository,
      audit: { repository: { create: async () => undefined } },
    });
    const employee = await service.updateEmployee(
      employeeId,
      mugdaId,
      { designationId: inactiveDesignationId, lastName: null },
      context,
    );

    assert.equal(lookups.length, 0);
    assert.equal(employee.fullName, "Abdul");
  });

  it("rejects a leaving date before the stored joining date", async () => {
    const service = createEmployeeService({
      repository: createRepository({
        initial: record({ joiningDate: new Date("2026-03-01T00:00:00.000Z") }),
      }).repository,
    });
    await assert.rejects(
      () =>
        service.updateEmployee(
          employeeId,
          mugdaId,
          { leavingDate: new Date("2026-02-01T00:00:00.000Z") },
          context,
        ),
      hasCode("EMPLOYEE_DATE_RANGE_INVALID"),
    );
  });

  it("records before and after status when deactivated", async () => {
    const auditEvents: PersistedAuditEvent[] = [];
    const service = createEmployeeService({
      repository: createRepository().repository,
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });
    const employee = await service.setEmployeeStatus(employeeId, mugdaId, "INACTIVE", context);

    assert.equal(employee.status, "INACTIVE");
    assert.equal(auditEvents[0]?.action, "EMPLOYEE_DEACTIVATED");
    assert.equal(auditEvents[0]?.beforeData?.status, "ACTIVE");
    assert.equal(auditEvents[0]?.afterData?.status, "INACTIVE");
  });
});

describe("employee teacher profile", () => {
  it("creates a teacher profile for a teacher and audits it", async () => {
    const auditEvents: PersistedAuditEvent[] = [];
    const service = createEmployeeService({
      repository: createRepository({ initial: null }).repository,
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });
    const employee = await service.createEmployee(
      { ...newEmployee, qualification: "M.A. (Arabic)", specialization: "Hifz" },
      context,
    );

    assert.deepEqual(employee.teacherProfile, {
      qualification: "M.A. (Arabic)",
      specialization: "Hifz",
    });
    assert.equal(auditEvents[0]?.afterData?.qualification, "M.A. (Arabic)");
  });

  it("does not create an empty profile when no teacher fields are given", async () => {
    const service = createEmployeeService({
      repository: createRepository({ initial: null }).repository,
      audit: { repository: { create: async () => undefined } },
    });
    const employee = await service.createEmployee(newEmployee, context);
    assert.equal(employee.teacherProfile, null);
  });

  it("rejects teacher fields for staff", async () => {
    const service = createEmployeeService({ repository: createRepository().repository });
    await assert.rejects(
      () =>
        service.createEmployee(
          { ...newEmployee, employeeType: "STAFF", qualification: "B.Com" },
          context,
        ),
      hasCode("EMPLOYEE_TEACHER_PROFILE_NOT_ALLOWED"),
    );
  });

  it("updates one profile field and keeps the other", async () => {
    const service = createEmployeeService({
      repository: createRepository({
        initial: record({ teacherProfile: { qualification: "B.A.", specialization: "Bangla" } }),
      }).repository,
      audit: { repository: { create: async () => undefined } },
    });
    const employee = await service.updateEmployee(
      employeeId,
      mugdaId,
      { qualification: "M.A." },
      context,
    );
    assert.deepEqual(employee.teacherProfile, { qualification: "M.A.", specialization: "Bangla" });
  });

  it("blocks changing a teacher with assignments to staff", async () => {
    const service = createEmployeeService({
      repository: createRepository({ teachingAssignments: 2 }).repository,
    });
    await assert.rejects(
      () => service.updateEmployee(employeeId, mugdaId, { employeeType: "STAFF" }, context),
      hasCode("EMPLOYEE_HAS_TEACHING_ASSIGNMENTS"),
    );
  });

  it("blocks changing a class teacher to staff", async () => {
    const service = createEmployeeService({
      repository: createRepository({ classTeacherSections: 1 }).repository,
    });
    await assert.rejects(
      () => service.updateEmployee(employeeId, mugdaId, { employeeType: "STAFF" }, context),
      hasCode("EMPLOYEE_IS_CLASS_TEACHER"),
    );
  });

  it("allows changing a teacher without assignments to staff", async () => {
    const service = createEmployeeService({
      repository: createRepository().repository,
      audit: { repository: { create: async () => undefined } },
    });
    const employee = await service.updateEmployee(
      employeeId,
      mugdaId,
      { employeeType: "STAFF" },
      context,
    );
    assert.equal(employee.employeeType, "STAFF");
  });
});

describe("employee create validation", () => {
  const parse = (body: Record<string, unknown>) => createEmployeeSchema.body.safeParse(body);

  it("normalizes employee number, email, and empty optional text", () => {
    const result = parse({
      employeeNo: "t-3003",
      firstName: "  Rahim ",
      employeeType: "STAFF",
      email: "Rahim@Example.COM",
      lastName: "",
      phone: "",
    });

    assert.ok(result.success);
    assert.equal(result.data.employeeNo, "T-3003");
    assert.equal(result.data.firstName, "Rahim");
    assert.equal(result.data.email, "rahim@example.com");
    assert.equal(result.data.lastName, null);
    assert.equal(result.data.phone, null);
  });

  it("rejects an invalid phone, invalid type, and reversed dates", () => {
    assert.equal(
      parse({ employeeNo: "S-1", firstName: "A", employeeType: "STAFF", phone: "abc" }).success,
      false,
    );
    assert.equal(
      parse({ employeeNo: "S-1", firstName: "A", employeeType: "ADMIN" }).success,
      false,
    );
    assert.equal(
      parse({
        employeeNo: "S-1",
        firstName: "A",
        employeeType: "STAFF",
        joiningDate: "2026-05-01",
        leavingDate: "2026-04-01",
      }).success,
      false,
    );
  });
});

describe("employee NID and bank account", () => {
  const cipher = createFieldCipher(Buffer.alloc(32, 7));
  const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };

  it("encrypts the NID and account number, masks them unless revealed, and keeps them out of the audit", async () => {
    const { repository } = createRepository({ initial: null });
    const auditEvents: PersistedAuditEvent[] = [];
    const service = createEmployeeService({
      repository,
      cipher,
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });
    const item = await service.createEmployee(
      {
        ...newEmployee,
        nationalId: "1234567890",
        bankName: "Islami Bank",
        bankAccountNo: "20501230123456",
      },
      context,
    );
    assert.match(item.nationalId ?? "", /^v1:/);
    assert.match(item.bankAccountNo ?? "", /^v1:/);
    assert.equal(
      (item as { nationalIdHash?: string }).nationalIdHash,
      cipher.lookupHash("employee-national-id", "1234567890"),
    );

    const shown = service.viewOf(item, true);
    assert.equal(shown.nationalId, "1234567890");
    assert.equal(shown.bankAccountNo, "20501230123456");
    assert.equal(shown.identifiersMasked, false);
    const masked = service.viewOf(item, false);
    assert.equal(masked.nationalId, "••••••7890");
    assert.equal(masked.bankAccountNo, "••••••••••3456");
    assert.equal(masked.bankName, "Islami Bank");

    const logged = JSON.stringify(auditEvents);
    assert.equal(logged.includes("1234567890"), false);
    assert.equal(logged.includes("20501230123456"), false);
    assert.equal(auditEvents[0]?.afterData?.hasNationalId, true);

    await service.updateEmployee(item.id, item.branchId, { nationalId: "1234567890" }, context);
    assert.equal(auditEvents[1]?.afterData?.identifiersChanged, undefined);
    await service.updateEmployee(item.id, item.branchId, { bankAccountNo: null }, context);
    assert.deepEqual(auditEvents[2]?.afterData?.identifiersChanged, ["bankAccountNo"]);
    assert.equal(
      service.viewOf(await service.getForBranch(item.id, item.branchId), true).bankAccountNo,
      null,
    );
  });

  it("refuses an NID that another employee has", async () => {
    const taken = cipher.lookupHash("employee-national-id", "1234567890123");
    const service = createEmployeeService({
      repository: createRepository({ takenHashes: [taken] }).repository,
      cipher,
      audit: { repository: { create: async () => undefined } },
    });
    await assert.rejects(
      () => service.updateEmployee(employeeId, mugdaId, { nationalId: "1234567890123" }, context),
      hasCode("EMPLOYEE_NATIONAL_ID_EXISTS"),
    );
  });

  it("accepts only 10, 13 or 17 digit NIDs and 5 to 20 digit account numbers", () => {
    const parse = (body: Record<string, unknown>) =>
      createEmployeeSchema.body.safeParse({ ...newEmployee, ...body });
    const nid = parse({ nationalId: "1234 567 890", bankAccountNo: "2050-123" });
    assert.ok(nid.success);
    assert.equal(nid.data.nationalId, "1234567890");
    assert.equal(nid.data.bankAccountNo, "2050123");
    assert.equal(parse({ nationalId: "" }).data?.nationalId, null);
    assert.equal(parse({ nationalId: "12345678901" }).success, false);
    assert.equal(parse({ nationalId: "••••••7890" }).success, false);
    assert.equal(parse({ bankAccountNo: "1234" }).success, false);
  });
});
