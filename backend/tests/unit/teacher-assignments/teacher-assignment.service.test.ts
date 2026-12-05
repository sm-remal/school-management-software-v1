import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { Prisma } from "../../../generated/prisma/client";
import type {
  AssignmentEmployee,
  AssignmentSection,
  AssignmentSubject,
  TeacherAssignmentCreateData,
  TeacherAssignmentRecord,
  TeacherAssignmentRepository,
} from "../../../src/modules/teacher-assignments/teacher-assignment.interface";
import { createTeacherAssignmentService } from "../../../src/modules/teacher-assignments/teacher-assignment.service";
import { listTeacherAssignmentsSchema } from "../../../src/modules/teacher-assignments/teacher-assignment.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const sectionId = "0b6c3a51-6a55-4d0f-9d71-8f0d1c2b3a11";
const subjectId = "1c7d4b62-7b66-4e1a-8e82-9a1e2d3c4b22";
const employeeId = "2d8e5c73-8c77-4f2b-9f93-ab2f3e4d5c33";
const classId = "3e9f6d84-9d88-4a3c-8aa4-bc304f5e6d44";
const academicYearId = "4fa07e95-ae99-4b4d-9bb5-cd415a6f7e55";
const assignmentId = "5ab18fa6-bfaa-4c5e-8cc6-de526b708f66";

const context = {
  actorId: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};

const input = { branchId: mugdaId, sectionId, subjectId, employeeId };

const toRecord = (data: TeacherAssignmentCreateData): TeacherAssignmentRecord => ({
  id: assignmentId,
  ...data,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  employee: { id: data.employeeId, employeeNo: "T-1", fullName: "Abdul Karim", status: "ACTIVE" },
  subject: { id: data.subjectId, name: "Mathematics", code: "MATH" },
  section: { id: data.sectionId, name: "A", class: { id: classId, name: "Two" } },
  academicYear: { id: data.academicYearId, name: "2026" },
});

type Fixture = Readonly<{
  section?: AssignmentSection | null;
  subject?: AssignmentSubject | null;
  employee?: AssignmentEmployee | null;
  offered?: boolean;
  duplicate?: boolean;
  existing?: TeacherAssignmentRecord | null;
}>;

const createRepository = (fixture: Fixture = {}) => {
  const created: TeacherAssignmentCreateData[] = [];
  const deleted: string[] = [];
  const repository: TeacherAssignmentRepository = {
    findMany: async () => [],
    findById: async (id) => (fixture.existing?.id === id ? fixture.existing : null),
    findSection: async () =>
      fixture.section === undefined
        ? {
            branchId: mugdaId,
            classId,
            academicYearId,
            status: "ACTIVE",
            academicYearStatus: "ACTIVE",
          }
        : fixture.section,
    findSubject: async () =>
      fixture.subject === undefined ? { branchId: mugdaId, status: "ACTIVE" } : fixture.subject,
    isSubjectOfferedInClass: async () => fixture.offered ?? true,
    findEmployee: async () =>
      fixture.employee === undefined
        ? { branchId: mugdaId, status: "ACTIVE", employeeType: "TEACHER" }
        : fixture.employee,
    listTeachers: async () => [],
    create: async (data) => {
      if (fixture.duplicate) {
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "test",
        });
      }
      created.push(data);
      return toRecord(data);
    },
    delete: async (id) => void deleted.push(id),
  };
  return { repository, created, deleted };
};

const rejectsWith =
  (code: string, field?: string, reason?: string) =>
  (error: unknown): boolean => {
    if (typeof error !== "object" || error === null || !("code" in error) || error.code !== code) {
      return false;
    }
    if (!field) {
      return true;
    }
    const fields = (error as { details?: { fields?: { field: string; reason: string }[] } }).details
      ?.fields;
    return fields?.some((entry) => entry.field === field && entry.reason === reason) ?? false;
  };

describe("teacher assignment service", () => {
  it("derives the academic year from the section and audits the assignment", async () => {
    const auditEvents: PersistedAuditEvent[] = [];
    const { repository, created } = createRepository();
    const service = createTeacherAssignmentService({
      repository,
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });

    const assignment = await service.createAssignment(input, context);

    assert.equal(created[0]?.academicYearId, academicYearId);
    assert.equal(assignment.branchId, mugdaId);
    assert.equal(auditEvents[0]?.action, "TEACHER_ASSIGNED");
    assert.equal(auditEvents[0]?.afterData?.teacher, "Abdul Karim");
  });

  it("does not accept a section from another branch", async () => {
    const service = createTeacherAssignmentService({
      repository: createRepository({
        section: {
          branchId: narayanganjId,
          classId,
          academicYearId,
          status: "ACTIVE",
          academicYearStatus: "ACTIVE",
        },
      }).repository,
    });
    await assert.rejects(
      () => service.createAssignment(input, context),
      rejectsWith("TEACHER_ASSIGNMENT_CONTEXT_INVALID", "sectionId", "NOT_FOUND"),
    );
  });

  it("rejects a section in an inactive academic year", async () => {
    const service = createTeacherAssignmentService({
      repository: createRepository({
        section: {
          branchId: mugdaId,
          classId,
          academicYearId,
          status: "ACTIVE",
          academicYearStatus: "INACTIVE",
        },
      }).repository,
    });
    await assert.rejects(
      () => service.createAssignment(input, context),
      rejectsWith("TEACHER_ASSIGNMENT_CONTEXT_INVALID", "sectionId", "INACTIVE"),
    );
  });

  it("rejects a subject that is not assigned to the class for that year", async () => {
    const service = createTeacherAssignmentService({
      repository: createRepository({ offered: false }).repository,
    });
    await assert.rejects(
      () => service.createAssignment(input, context),
      rejectsWith("TEACHER_ASSIGNMENT_CONTEXT_INVALID", "subjectId", "NOT_ASSIGNED_TO_CLASS"),
    );
  });

  it("rejects staff and inactive teachers", async () => {
    const staff = createTeacherAssignmentService({
      repository: createRepository({
        employee: { branchId: mugdaId, status: "ACTIVE", employeeType: "STAFF" },
      }).repository,
    });
    await assert.rejects(
      () => staff.createAssignment(input, context),
      rejectsWith("TEACHER_ASSIGNMENT_CONTEXT_INVALID", "employeeId", "NOT_A_TEACHER"),
    );

    const inactive = createTeacherAssignmentService({
      repository: createRepository({
        employee: { branchId: mugdaId, status: "INACTIVE", employeeType: "TEACHER" },
      }).repository,
    });
    await assert.rejects(
      () => inactive.createAssignment(input, context),
      rejectsWith("TEACHER_ASSIGNMENT_CONTEXT_INVALID", "employeeId", "INACTIVE"),
    );
  });

  it("maps a repeated assignment to a conflict", async () => {
    const service = createTeacherAssignmentService({
      repository: createRepository({ duplicate: true }).repository,
    });
    await assert.rejects(
      () => service.createAssignment(input, context),
      rejectsWith("TEACHER_ASSIGNMENT_EXISTS"),
    );
  });

  it("removes an assignment in the same branch and audits it", async () => {
    const auditEvents: PersistedAuditEvent[] = [];
    const existing = toRecord({
      branchId: mugdaId,
      academicYearId,
      sectionId,
      subjectId,
      employeeId,
    });
    const { repository, deleted } = createRepository({ existing });
    const service = createTeacherAssignmentService({
      repository,
      audit: { repository: { create: async (event) => void auditEvents.push(event) } },
    });

    await service.removeAssignment(assignmentId, mugdaId, context);

    assert.deepEqual(deleted, [assignmentId]);
    assert.equal(auditEvents[0]?.action, "TEACHER_ASSIGNMENT_REMOVED");
    assert.equal(auditEvents[0]?.beforeData?.subjectCode, "MATH");
  });

  it("does not remove or disclose an assignment from another branch", async () => {
    const existing = toRecord({
      branchId: narayanganjId,
      academicYearId,
      sectionId,
      subjectId,
      employeeId,
    });
    const { repository, deleted } = createRepository({ existing });
    const service = createTeacherAssignmentService({ repository });

    await assert.rejects(
      () => service.removeAssignment(assignmentId, mugdaId, context),
      rejectsWith("TEACHER_ASSIGNMENT_NOT_FOUND"),
    );
    assert.equal(deleted.length, 0);
  });
});

describe("teacher assignment list validation", () => {
  it("requires a section or teacher filter", () => {
    const query = listTeacherAssignmentsSchema.query;
    assert.equal(query.safeParse({}).success, false);
    assert.equal(query.safeParse({ sectionId }).success, true);
    assert.equal(query.safeParse({ employeeId }).success, true);
  });
});
