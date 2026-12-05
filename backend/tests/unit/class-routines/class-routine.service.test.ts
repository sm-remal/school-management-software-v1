import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { Prisma } from "../../../generated/prisma/client";
import type {
  ClassRoutineCreateData,
  ClassRoutineRecord,
  ClassRoutineRepository,
  ClassRoutineUpdateData,
  RoutineConflict,
  RoutineEmployee,
  RoutinePeriod,
  RoutineSection,
  RoutineSlot,
  RoutineSubject,
} from "../../../src/modules/class-routines/class-routine.interface";
import { createClassRoutineService } from "../../../src/modules/class-routines/class-routine.service";
import { createClassRoutineSchema } from "../../../src/modules/class-routines/class-routine.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const sectionId = "0b6c3a51-6a55-4d0f-9d71-8f0d1c2b3a11";
const subjectId = "1c7d4b62-7b66-4e1a-8e82-9a1e2d3c4b22";
const teacherId = "2d8e5c73-8c77-4f2b-9f93-ab2f3e4d5c33";
const otherTeacherId = "6bc29ab7-c0bb-4d6f-9dd7-ef637c819077";
const classId = "3e9f6d84-9d88-4a3c-8aa4-bc304f5e6d44";
const academicYearId = "4fa07e95-ae99-4b4d-9bb5-cd415a6f7e55";
const periodId = "7cd3a1b2-1111-4c2d-8e3f-0a1b2c3d4e5f";
const routineId = "5ab18fa6-bfaa-4c5e-8cc6-de526b708f66";

const context = {
  actorId: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};

const input = {
  branchId: mugdaId,
  sectionId,
  dayOfWeek: "SUNDAY" as const,
  periodId,
  subjectId,
  teacherEmployeeId: teacherId,
};

const toRecord = (data: ClassRoutineCreateData): ClassRoutineRecord => ({
  id: routineId,
  ...data,
  subject: { id: data.subjectId, name: "Mathematics", code: "MATH" },
  period: { id: data.periodId, name: "1st", periodNo: 1, startTime: "08:00", endTime: "08:45" },
  teacher: data.teacherEmployeeId
    ? { id: data.teacherEmployeeId, employeeNo: "T-1", fullName: "Abdul Karim", status: "ACTIVE" }
    : null,
  section: { id: data.sectionId, name: "A", class: { id: classId, name: "Two" } },
  academicYear: { id: data.academicYearId, name: "2026" },
});

const existingRecord = (overrides: Partial<ClassRoutineCreateData> = {}) =>
  toRecord({
    branchId: mugdaId,
    academicYearId,
    classId,
    sectionId,
    subjectId,
    periodId,
    dayOfWeek: "SUNDAY",
    teacherEmployeeId: teacherId,
    room: null,
    ...overrides,
  });

type Fixture = Readonly<{
  section?: Partial<RoutineSection> | null;
  period?: RoutinePeriod | null;
  subject?: RoutineSubject | null;
  employee?: RoutineEmployee | null;
  offered?: boolean;
  sectionSlot?: RoutineConflict | null;
  teacherSlot?: RoutineConflict | null;
  duplicate?: boolean;
  existing?: ClassRoutineRecord | null;
}>;

const busy: RoutineConflict = { id: "other", className: "Five", sectionName: "B" };

const createService = (fixture: Fixture = {}) => {
  const created: ClassRoutineCreateData[] = [];
  const updates: ClassRoutineUpdateData[] = [];
  const deleted: string[] = [];
  const teacherSlotQueries: RoutineSlot[] = [];
  const events: PersistedAuditEvent[] = [];
  const repository: ClassRoutineRepository = {
    findMany: async () => [],
    findById: async (id) => (fixture.existing?.id === id ? fixture.existing : null),
    findSection: async () =>
      fixture.section === null
        ? null
        : {
            branchId: mugdaId,
            classId,
            academicYearId,
            status: "ACTIVE",
            academicYearStatus: "ACTIVE",
            ...fixture.section,
          },
    findPeriod: async () =>
      fixture.period === undefined ? { branchId: mugdaId, isBreak: false } : fixture.period,
    findSubject: async () =>
      fixture.subject === undefined ? { branchId: mugdaId, status: "ACTIVE" } : fixture.subject,
    isSubjectOfferedInClass: async () => fixture.offered ?? true,
    findEmployee: async () =>
      fixture.employee === undefined
        ? { branchId: mugdaId, status: "ACTIVE", employeeType: "TEACHER" }
        : fixture.employee,
    findSectionSlot: async () => fixture.sectionSlot ?? null,
    findTeacherSlot: async (_employeeId, slot) => {
      teacherSlotQueries.push(slot);
      return fixture.teacherSlot ?? null;
    },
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
    update: async (_id, data) => {
      updates.push(data);
      return { ...(fixture.existing ?? existingRecord()), ...data };
    },
    delete: async (id) => {
      deleted.push(id);
    },
  };
  const service = createClassRoutineService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, created, updates, deleted, teacherSlotQueries, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const hasField = (field: string, reason: string) => (error: unknown) =>
  hasCode("CLASS_ROUTINE_CONTEXT_INVALID")(error) &&
  JSON.stringify((error as { details?: { fields?: unknown } }).details?.fields).includes(
    JSON.stringify({ field, reason }),
  );

describe("class routine service", () => {
  it("derives year and class from the section and audits the entry", async () => {
    const { service, created, events } = createService();
    await service.createRoutine(input, context);

    assert.equal(created[0]?.academicYearId, academicYearId);
    assert.equal(created[0]?.classId, classId);
    assert.equal(created[0]?.room, null);
    assert.equal(events[0]?.action, "CLASS_ROUTINE_CREATED");
  });

  it("refuses classes on the weekly holiday (Friday)", async () => {
    const { service, created } = createService();
    await assert.rejects(
      () => service.createRoutine({ ...input, dayOfWeek: "FRIDAY" }, context),
      hasCode("CLASS_ROUTINE_WEEKLY_HOLIDAY"),
    );
    assert.deepEqual(created, []);
  });

  it("lists the working days without Friday", () => {
    const { service } = createService();
    assert.deepEqual(service.workingDays(), [
      "SATURDAY",
      "SUNDAY",
      "MONDAY",
      "TUESDAY",
      "WEDNESDAY",
      "THURSDAY",
    ]);
  });

  it("allows an entry without a teacher", async () => {
    const { service, created, teacherSlotQueries } = createService();
    await service.createRoutine({ ...input, teacherEmployeeId: null }, context);

    assert.equal(created[0]?.teacherEmployeeId, null);
    assert.deepEqual(teacherSlotQueries, []);
  });

  it("rejects a section slot that is already taken", async () => {
    const { service, created } = createService({ sectionSlot: busy });
    await assert.rejects(
      () => service.createRoutine(input, context),
      hasCode("CLASS_ROUTINE_SECTION_SLOT_TAKEN"),
    );
    assert.deepEqual(created, []);
  });

  it("rejects a teacher who already teaches another class in that period", async () => {
    const { service } = createService({ teacherSlot: busy });
    await assert.rejects(
      () => service.createRoutine(input, context),
      (error) =>
        hasCode("CLASS_ROUTINE_TEACHER_BUSY")(error) &&
        (error as Error).message.includes("Five (B)"),
    );
  });

  it("maps a concurrent unique-index violation to a conflict", async () => {
    const { service } = createService({ duplicate: true });
    await assert.rejects(
      () => service.createRoutine(input, context),
      hasCode("CLASS_ROUTINE_SLOT_CONFLICT"),
    );
  });

  it.each([
    ["a break period", { period: { branchId: mugdaId, isBreak: true } }, "periodId", "IS_BREAK"],
    [
      "a period of another branch",
      { period: { branchId: narayanganjId, isBreak: false } },
      "periodId",
      "NOT_FOUND",
    ],
    [
      "a section of another branch",
      { section: { branchId: narayanganjId } },
      "sectionId",
      "NOT_FOUND",
    ],
    [
      "an inactive academic year",
      { section: { academicYearStatus: "INACTIVE" } },
      "sectionId",
      "INACTIVE",
    ],
    [
      "a subject not offered in the class",
      { offered: false },
      "subjectId",
      "NOT_ASSIGNED_TO_CLASS",
    ],
    [
      "a staff member",
      { employee: { branchId: mugdaId, status: "ACTIVE", employeeType: "STAFF" } },
      "teacherEmployeeId",
      "NOT_A_TEACHER",
    ],
    [
      "an inactive teacher",
      { employee: { branchId: mugdaId, status: "INACTIVE", employeeType: "TEACHER" } },
      "teacherEmployeeId",
      "INACTIVE",
    ],
  ] as const)("rejects %s", async (_label, fixture, field, reason) => {
    const { service, created } = createService(fixture as Fixture);
    await assert.rejects(() => service.createRoutine(input, context), hasField(field, reason));
    assert.deepEqual(created, []);
  });

  it("checks a new teacher for conflicts while ignoring the entry itself", async () => {
    const { service, updates, teacherSlotQueries } = createService({ existing: existingRecord() });
    await service.updateRoutine(routineId, mugdaId, { teacherEmployeeId: otherTeacherId }, context);

    assert.equal(teacherSlotQueries[0]?.excludeRoutineId, routineId);
    assert.deepEqual(updates, [{ teacherEmployeeId: otherTeacherId }]);
  });

  it("does not re-validate an unchanged teacher when editing the room", async () => {
    const { service, updates, teacherSlotQueries } = createService({
      existing: existingRecord(),
      employee: { branchId: mugdaId, status: "INACTIVE", employeeType: "TEACHER" },
    });
    await service.updateRoutine(
      routineId,
      mugdaId,
      { teacherEmployeeId: teacherId, room: "R-101" },
      context,
    );

    assert.deepEqual(teacherSlotQueries, []);
    assert.deepEqual(updates, [{ room: "R-101" }]);
  });

  it("hides routine entries from another branch", async () => {
    const { service } = createService({
      existing: existingRecord({ branchId: narayanganjId }),
    });
    await assert.rejects(
      () => service.deleteRoutine(routineId, mugdaId, context),
      hasCode("CLASS_ROUTINE_NOT_FOUND"),
    );
  });

  it("deletes an entry and keeps a snapshot in the audit log", async () => {
    const { service, deleted, events } = createService({ existing: existingRecord() });
    await service.deleteRoutine(routineId, mugdaId, context);

    assert.deepEqual(deleted, [routineId]);
    assert.equal(events[0]?.action, "CLASS_ROUTINE_DELETED");
    assert.deepEqual(events[0]?.beforeData, {
      academicYear: "2026",
      class: "Two",
      section: "A",
      dayOfWeek: "SUNDAY",
      periodNo: 1,
      subjectCode: "MATH",
      teacherEmployeeNo: "T-1",
      room: null,
    });
  });

  it("does not accept the academic year from the client", () => {
    const parsed = createClassRoutineSchema.body.parse({
      sectionId,
      dayOfWeek: "SUNDAY",
      periodId,
      subjectId,
      academicYearId,
    });
    assert.equal("academicYearId" in parsed, false);
    assert.equal(
      createClassRoutineSchema.body.safeParse({
        sectionId,
        dayOfWeek: "FUNDAY",
        periodId,
        subjectId,
      }).success,
      false,
    );
  });
});
