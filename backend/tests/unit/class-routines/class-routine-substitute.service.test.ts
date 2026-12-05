import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { Prisma } from "../../../generated/prisma/client";
import type {
  ClassRoutineRecord,
  RoutineEmployee,
  SubstituteCreateData,
  SubstituteRecord,
  SubstituteRepository,
  TeacherAbsence,
} from "../../../src/modules/class-routines/class-routine.interface";
import { createSubstituteService } from "../../../src/modules/class-routines/class-routine-substitute.service";
import type { HolidayRule } from "../../../src/modules/holidays/holiday.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugda = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const uttara = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
// 2026-11-23 is a Monday.
const today = day("2026-11-23");
const nextMonday = day("2026-11-30");
const context = { actorId: "admin", requestId: "r1", ipAddress: "127.0.0.1", userAgent: "Vitest" };

const teacher = (id: string, name: string) => ({
  id,
  employeeNo: id.toUpperCase(),
  fullName: name,
});
const T1 = teacher("t1", "Abdul Karim");
const T2 = teacher("t2", "Rahima Khatun");
const T3 = teacher("t3", "Nurul Islam");
const T4 = teacher("t4", "Fatema Begum");
const T5 = teacher("t5", "Jamal Uddin");

const routine = (
  id: string,
  section: string,
  periodNo: number,
  regular: ReturnType<typeof teacher> | null,
  overrides: Partial<ClassRoutineRecord> = {},
): ClassRoutineRecord => ({
  id,
  branchId: mugda,
  academicYearId: "y26",
  classId: "c2",
  sectionId: `sec-${section}`,
  subjectId: "math",
  periodId: `p${periodNo}`,
  dayOfWeek: "MONDAY",
  teacherEmployeeId: regular?.id ?? null,
  room: "101",
  subject: { id: "math", name: "Mathematics", code: "MATH" },
  period: {
    id: `p${periodNo}`,
    name: `Period ${periodNo}`,
    periodNo,
    startTime: "08:00",
    endTime: "08:45",
  },
  teacher: regular ? { ...regular, status: "ACTIVE" } : null,
  section: { id: `sec-${section}`, name: section, class: { id: "c2", name: "Two" } },
  academicYear: { id: "y26", name: "2026" },
  ...overrides,
});

// Monday: T1 (on leave) teaches A in period 1; T2 teaches B in period 1;
// T3 teaches A in period 2. T4 is free all day; T5 is absent with no classes.
const R1 = routine("r1", "A", 1, T1);
const R2 = routine("r2", "B", 1, T2);
const R3 = routine("r3", "A", 2, T3);

const substitute = (
  id: string,
  section: string,
  periodNo: number,
  by: ReturnType<typeof teacher>,
  date = nextMonday,
  forTeacher: ReturnType<typeof teacher> | null = null,
): SubstituteRecord => ({
  id,
  branchId: mugda,
  sectionId: `sec-${section}`,
  periodId: `p${periodNo}`,
  substituteDate: date,
  teacher: by,
  substituteFor: forTeacher,
});

const absences: readonly TeacherAbsence[] = [
  { employeeId: "t1", reason: "ON_LEAVE", leaveType: "Casual leave" },
  { employeeId: "t5", reason: "ABSENT", leaveType: null },
];

type Fixture = Readonly<{
  routines?: readonly ClassRoutineRecord[];
  substitutes?: readonly SubstituteRecord[];
  rules?: readonly HolidayRule[];
  employee?: RoutineEmployee | null;
  createError?: unknown;
}>;

const createService = (fixture: Fixture = {}) => {
  const events: PersistedAuditEvent[] = [];
  const created: SubstituteCreateData[] = [];
  const deleted: string[] = [];
  const routines = fixture.routines ?? [R1, R2, R3];
  const substitutes = fixture.substitutes ?? [];
  const repository: SubstituteRepository = {
    findDayRoutines: async (_branchId, dayOfWeek) =>
      routines.filter((entry) => entry.dayOfWeek === dayOfWeek),
    findSubstitutes: async (_branchId, date) =>
      substitutes.filter((entry) => entry.substituteDate.getTime() === date.getTime()),
    findSubstitute: async (id) => substitutes.find((entry) => entry.id === id) ?? null,
    findAbsences: async () => absences,
    findActiveTeachers: async () => [T1, T2, T3, T4, T5],
    findRoutineContext: async (id) => {
      const found = routines.find((entry) => entry.id === id);
      return found
        ? {
            routine: found,
            sectionStatus: "ACTIVE",
            yearStatus: "ACTIVE",
            yearStart: day("2026-01-01"),
            yearEnd: day("2026-12-31"),
          }
        : null;
    },
    findEmployee: async () =>
      fixture.employee === undefined
        ? { branchId: mugda, status: "ACTIVE", employeeType: "TEACHER" }
        : fixture.employee,
    create: async (data) => {
      if (fixture.createError) throw fixture.createError;
      created.push(data);
      return {
        id: "s-new",
        branchId: data.branchId,
        sectionId: data.sectionId,
        periodId: data.periodId,
        substituteDate: data.substituteDate,
        teacher: T4,
        substituteFor: T1,
      };
    },
    delete: async (id) => void deleted.push(id),
  };
  const service = createSubstituteService({
    repository,
    holidayRules: async () => fixture.rules ?? [],
    today: () => today,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, events, created, deleted };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const assignInput = (
  overrides: Partial<{ routineId: string; date: Date; teacherEmployeeId: string }> = {},
) => ({
  routineId: "r1",
  date: nextMonday,
  teacherEmployeeId: "t4",
  ...overrides,
});

describe("substitute day view", () => {
  it("lists the day's classes by period and flags classes whose teacher is away", async () => {
    const { service } = createService();
    const result = await service.getDay(mugda, nextMonday);
    assert.equal(result.dayOfWeek, "MONDAY");
    assert.equal(result.canAssign, true);
    assert.deepEqual(
      result.slots.map((slot) => [slot.routineId, slot.needsCover]),
      [
        ["r1", true],
        ["r2", false],
        ["r3", false],
      ],
    );
    assert.deepEqual(result.slots[0]?.teacherAbsence, {
      reason: "ON_LEAVE",
      leaveType: "Casual leave",
    });
    // T5 is absent but has no classes, so is not listed.
    assert.deepEqual(
      result.absentTeachers.map((entry) => entry.teacher.id),
      ["t1"],
    );
    assert.deepEqual(result.summary, { classes: 3, needsCover: 1, covered: 0 });
  });

  it("shows an existing substitute and counts the class as covered", async () => {
    const { service } = createService({
      substitutes: [substitute("s1", "A", 1, T4, nextMonday, T1)],
    });
    const result = await service.getDay(mugda, nextMonday);
    assert.equal(result.slots[0]?.substitute?.teacher?.id, "t4");
    assert.equal(result.slots[0]?.needsCover, false);
    assert.deepEqual(result.summary, { classes: 3, needsCover: 0, covered: 1 });
  });

  it("shows no classes on a holiday, and is read-only for past dates", async () => {
    const holiday: HolidayRule = {
      id: "h1",
      title: "Victory Day",
      startDate: nextMonday,
      endDate: nextMonday,
      isRecurring: false,
      appliesToStudents: true,
      appliesToTeachers: true,
      appliesToStaff: true,
    };
    const onHoliday = await createService({ rules: [holiday] }).service.getDay(mugda, nextMonday);
    assert.equal(onHoliday.isHoliday, true);
    assert.deepEqual(onHoliday.holidays, ["Victory Day"]);
    assert.equal(onHoliday.slots.length, 0);
    assert.equal(onHoliday.canAssign, false);

    const past = await createService().service.getDay(mugda, day("2026-11-16"));
    assert.equal(past.canAssign, false);
  });
});

describe("teachers available to cover a class", () => {
  it("leaves out the regular teacher and lists free teachers first, by lightest day", async () => {
    const { service } = createService();
    const rows = await service.availableTeachers(mugda, nextMonday, "r1");
    assert.deepEqual(
      rows.map((row) => [row.teacher.id, row.available, row.reason]),
      [
        ["t4", true, null],
        ["t3", true, null],
        ["t5", false, "Absent"],
        ["t2", false, "Two (B)"],
      ],
    );
    assert.equal(rows[1]?.classesThatDay, 1);
  });

  it("treats a teacher whose own class is covered by someone else as free", async () => {
    const { service } = createService({
      substitutes: [substitute("s1", "B", 1, T4, nextMonday, T2)],
    });
    const rows = await service.availableTeachers(mugda, nextMonday, "r1");
    const t2 = rows.find((row) => row.teacher.id === "t2");
    const t4 = rows.find((row) => row.teacher.id === "t4");
    assert.equal(t2?.available, true);
    // T4 is already covering B in period 1.
    assert.equal(t4?.reason, "Two (B) as a substitute");
  });
});

describe("assigning a substitute", () => {
  it("creates a one-day entry copied from the routine, and audits why", async () => {
    const { service, created, events } = createService();
    const result = await service.assign(mugda, assignInput(), context);
    assert.equal(result.date, "2026-11-30");
    assert.deepEqual(created[0], {
      branchId: mugda,
      academicYearId: "y26",
      classId: "c2",
      sectionId: "sec-A",
      subjectId: "math",
      periodId: "p1",
      dayOfWeek: "MONDAY",
      room: "101",
      teacherEmployeeId: "t4",
      substituteForEmployeeId: "t1",
      substituteDate: nextMonday,
    });
    assert.equal(events[0]?.action, "CLASS_ROUTINE_SUBSTITUTE_ASSIGNED");
    assert.equal((events[0]?.afterData as { reason?: string })?.reason, "ON_LEAVE");
  });

  it("allows cover for a teacher who is not away (manual), and for today", async () => {
    const { service, events } = createService();
    await service.assign(mugda, assignInput({ routineId: "r3", date: today }), context);
    assert.equal((events[0]?.afterData as { reason?: string })?.reason, "MANUAL");
  });

  it("refuses dates in the past, on the wrong weekday, or on a holiday", async () => {
    await assert.rejects(
      () =>
        createService().service.assign(mugda, assignInput({ date: day("2026-11-16") }), context),
      hasCode("SUBSTITUTE_DATE_PAST"),
    );
    await assert.rejects(
      () =>
        createService().service.assign(mugda, assignInput({ date: day("2026-12-01") }), context),
      hasCode("SUBSTITUTE_DAY_MISMATCH"),
    );
    const holiday: HolidayRule = {
      id: "h1",
      title: "Exam break",
      startDate: nextMonday,
      endDate: nextMonday,
      isRecurring: false,
      appliesToStudents: true,
      appliesToTeachers: false,
      appliesToStaff: false,
    };
    await assert.rejects(
      () => createService({ rules: [holiday] }).service.assign(mugda, assignInput(), context),
      hasCode("SUBSTITUTE_ON_HOLIDAY"),
    );
  });

  it("refuses the regular teacher, a non-teacher, and another branch's routine", async () => {
    await assert.rejects(
      () =>
        createService().service.assign(mugda, assignInput({ teacherEmployeeId: "t1" }), context),
      hasCode("SUBSTITUTE_SAME_TEACHER"),
    );
    await assert.rejects(
      () =>
        createService({
          employee: { branchId: mugda, status: "ACTIVE", employeeType: "STAFF" },
        }).service.assign(mugda, assignInput(), context),
      hasCode("SUBSTITUTE_TEACHER_INVALID"),
    );
    await assert.rejects(
      () => createService().service.assign(uttara, assignInput(), context),
      hasCode("CLASS_ROUTINE_NOT_FOUND"),
    );
  });

  it("refuses an away or busy teacher, and a class that is already covered", async () => {
    await assert.rejects(
      () =>
        createService().service.assign(mugda, assignInput({ teacherEmployeeId: "t5" }), context),
      hasCode("SUBSTITUTE_TEACHER_AWAY"),
    );
    await assert.rejects(
      () =>
        createService().service.assign(mugda, assignInput({ teacherEmployeeId: "t2" }), context),
      hasCode("SUBSTITUTE_TEACHER_BUSY"),
    );
    await assert.rejects(
      () =>
        createService({
          substitutes: [substitute("s1", "A", 1, T3, nextMonday, T1)],
        }).service.assign(mugda, assignInput(), context),
      hasCode("SUBSTITUTE_ALREADY_ASSIGNED"),
    );
  });

  it("reports a clash caught by the database as a conflict", async () => {
    const duplicate = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
      code: "P2002",
      clientVersion: "test",
    });
    await assert.rejects(
      () => createService({ createError: duplicate }).service.assign(mugda, assignInput(), context),
      hasCode("SUBSTITUTE_CONFLICT"),
    );
  });
});

describe("removing a substitute", () => {
  it("removes today's or a future substitute and audits it", async () => {
    const { service, deleted, events } = createService({
      substitutes: [substitute("s1", "A", 1, T4, today, T1)],
    });
    await service.remove(mugda, "s1", context);
    assert.deepEqual(deleted, ["s1"]);
    assert.equal(events[0]?.action, "CLASS_ROUTINE_SUBSTITUTE_REMOVED");
  });

  it("keeps past substitutes and hides other branches' entries", async () => {
    await assert.rejects(
      () =>
        createService({
          substitutes: [substitute("s1", "A", 1, T4, day("2026-11-16"), T1)],
        }).service.remove(mugda, "s1", context),
      hasCode("SUBSTITUTE_PAST"),
    );
    await assert.rejects(
      () =>
        createService({
          substitutes: [substitute("s1", "A", 1, T4, nextMonday, T1)],
        }).service.remove(uttara, "s1", context),
      hasCode("SUBSTITUTE_NOT_FOUND"),
    );
  });
});
