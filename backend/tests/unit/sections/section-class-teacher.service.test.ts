import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  ClassTeacherCandidate,
  ClassTeacherSection,
  SectionClassTeacherRepository,
  SectionRecord,
} from "../../../src/modules/sections/section.interface";
import { createSectionClassTeacherService } from "../../../src/modules/sections/section-class-teacher.service";
import { setClassTeacherSchema } from "../../../src/modules/sections/section.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const sectionId = "0b6c3a51-6a55-4d0f-9d71-8f0d1c2b3a11";
const employeeId = "2d8e5c73-8c77-4f2b-9f93-ab2f3e4d5c33";
const otherEmployeeId = "6bc29ab7-c0bb-4d6f-9dd7-ef637c819077";

const context = {
  actorId: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};

const teachers: Record<string, { employeeNo: string; fullName: string } | undefined> = {
  [employeeId]: { employeeNo: "T-1", fullName: "Abdul Karim" },
  [otherEmployeeId]: { employeeNo: "T-2", fullName: "Rahim Uddin" },
};

const record = (classTeacherId: string | null): SectionRecord => ({
  id: sectionId,
  branchId: mugdaId,
  classId: "3e9f6d84-9d88-4a3c-8aa4-bc304f5e6d44",
  academicYearId: "4fa07e95-ae99-4b4d-9bb5-cd415a6f7e55",
  name: "A",
  code: null,
  capacity: null,
  status: "ACTIVE",
  classTeacher: classTeacherId
    ? {
        id: classTeacherId,
        status: "ACTIVE",
        employeeNo: teachers[classTeacherId]?.employeeNo ?? "",
        fullName: teachers[classTeacherId]?.fullName ?? "",
      }
    : null,
});

type Fixture = Readonly<{
  section?: Partial<ClassTeacherSection> | null;
  employee?: ClassTeacherCandidate | null;
}>;

const createRepository = (fixture: Fixture = {}) => {
  let classTeacherId = fixture.section?.classTeacherId ?? null;
  const writes: (string | null)[] = [];
  const repository: SectionClassTeacherRepository = {
    findSection: async () =>
      fixture.section === null
        ? null
        : {
            branchId: mugdaId,
            status: "ACTIVE",
            academicYearStatus: "ACTIVE",
            classTeacherId,
            ...fixture.section,
          },
    findEmployee: async () =>
      fixture.employee === undefined
        ? { branchId: mugdaId, status: "ACTIVE", employeeType: "TEACHER" }
        : fixture.employee,
    findRecord: async () => record(classTeacherId),
    setClassTeacher: async (_id, value) => {
      writes.push(value);
      classTeacherId = value;
      return record(value);
    },
  };
  return { repository, writes };
};

const createService = (fixture: Fixture = {}) => {
  const { repository, writes } = createRepository(fixture);
  const events: PersistedAuditEvent[] = [];
  const service = createSectionClassTeacherService({
    repository,
    audit: {
      repository: {
        create: async (event) => {
          events.push(event);
        },
      },
    },
  });
  return { service, writes, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const fieldsOf = (error: unknown) => (error as { details?: { fields?: unknown } }).details?.fields;

describe("section class teacher service", () => {
  it("assigns an active teacher and writes an audit event", async () => {
    const { service, writes, events } = createService();
    const section = await service.setClassTeacher(sectionId, mugdaId, employeeId, context);

    assert.equal(section.classTeacher?.id, employeeId);
    assert.deepEqual(writes, [employeeId]);
    assert.equal(events[0]?.action, "SECTION_CLASS_TEACHER_ASSIGNED");
    assert.deepEqual(events[0]?.afterData, {
      section: "A",
      classTeacher: { employeeNo: "T-1", teacher: "Abdul Karim" },
    });
  });

  it("replaces the class teacher and keeps the previous one in the audit", async () => {
    const { service, events } = createService({ section: { classTeacherId: otherEmployeeId } });
    await service.setClassTeacher(sectionId, mugdaId, employeeId, context);

    assert.deepEqual(events[0]?.beforeData, {
      section: "A",
      classTeacher: { employeeNo: "T-2", teacher: "Rahim Uddin" },
    });
  });

  it("removes the class teacher even when the section is inactive", async () => {
    const { service, writes, events } = createService({
      section: { classTeacherId: employeeId, status: "INACTIVE" },
    });
    const section = await service.setClassTeacher(sectionId, mugdaId, null, context);

    assert.equal(section.classTeacher, null);
    assert.deepEqual(writes, [null]);
    assert.equal(events[0]?.action, "SECTION_CLASS_TEACHER_REMOVED");
  });

  it("does nothing when the same teacher is already the class teacher", async () => {
    const { service, writes, events } = createService({ section: { classTeacherId: employeeId } });
    await service.setClassTeacher(sectionId, mugdaId, employeeId, context);

    assert.deepEqual(writes, []);
    assert.deepEqual(events, []);
  });

  it("hides sections from another branch", async () => {
    const { service } = createService({ section: { branchId: narayanganjId } });
    await assert.rejects(
      () => service.setClassTeacher(sectionId, mugdaId, employeeId, context),
      hasCode("SECTION_NOT_FOUND"),
    );
  });

  it("rejects an inactive section or academic year", async () => {
    const { service } = createService({ section: { academicYearStatus: "INACTIVE" } });
    await assert.rejects(
      () => service.setClassTeacher(sectionId, mugdaId, employeeId, context),
      (error) =>
        hasCode("SECTION_CLASS_TEACHER_INVALID")(error) &&
        JSON.stringify(fieldsOf(error)) ===
          JSON.stringify([{ field: "sectionId", reason: "INACTIVE" }]),
    );
  });

  it.each([
    [{ branchId: narayanganjId, status: "ACTIVE", employeeType: "TEACHER" }, "NOT_FOUND"],
    [null, "NOT_FOUND"],
    [{ branchId: mugdaId, status: "ACTIVE", employeeType: "STAFF" }, "NOT_A_TEACHER"],
    [{ branchId: mugdaId, status: "INACTIVE", employeeType: "TEACHER" }, "INACTIVE"],
  ] as const)("rejects an unusable employee (%j → %s)", async (employee, reason) => {
    const { service, writes } = createService({ employee });
    await assert.rejects(
      () => service.setClassTeacher(sectionId, mugdaId, employeeId, context),
      (error) =>
        hasCode("SECTION_CLASS_TEACHER_INVALID")(error) &&
        JSON.stringify(fieldsOf(error)) === JSON.stringify([{ field: "employeeId", reason }]),
    );
    assert.deepEqual(writes, []);
  });

  it("validates the request body", () => {
    assert.equal(setClassTeacherSchema.body.safeParse({ employeeId: null }).success, true);
    assert.equal(setClassTeacherSchema.body.safeParse({ employeeId: employeeId }).success, true);
    assert.equal(setClassTeacherSchema.body.safeParse({ employeeId: "abc" }).success, false);
    assert.equal(setClassTeacherSchema.body.safeParse({}).success, false);
  });
});
