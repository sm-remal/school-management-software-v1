import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { Prisma } from "../../../generated/prisma/client";
import type {
  AcademicYearRef,
  ExamDateRange,
  ExamTypeRepository,
  ExamTypeRow,
  SemesterRepository,
  SemesterRow,
} from "../../../src/modules/exams/exam.interface";
import {
  createExamTypeSchema,
  createSemesterSchema,
} from "../../../src/modules/exams/exam.validation";
import { createExamTypeService } from "../../../src/modules/exams/exam-type.service";
import { createSemesterService } from "../../../src/modules/exams/semester.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugda = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const uttara = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const yearId = "0b9c1f4e-7a3d-4e8b-9c11-2f6a8d4b5e01";
const context = { actorId: null, requestId: "r1", ipAddress: null, userAgent: null };
const d = (value: string) => new Date(`${value}T00:00:00.000Z`);

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const uniqueError = () =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "test",
  });

const year = (overrides: Partial<AcademicYearRef> = {}): AcademicYearRef => ({
  id: yearId,
  branchId: mugda,
  name: "2027",
  status: "ACTIVE",
  startDate: d("2027-01-01"),
  endDate: d("2027-12-31"),
  ...overrides,
});

const semester = (overrides: Partial<SemesterRow> = {}): SemesterRow => ({
  id: "5e000000-0000-4000-8000-000000000001",
  branchId: mugda,
  academicYearId: yearId,
  name: "1st Semester",
  sequence: 1,
  startDate: null,
  endDate: null,
  examCount: 0,
  ...overrides,
});

type Fixture = Readonly<{
  year?: AcademicYearRef | null;
  semesters?: SemesterRow[];
  examDates?: ExamDateRange[];
}>;

const createService = (fixture: Fixture = {}) => {
  const rows = [...(fixture.semesters ?? [])];
  const deleted: string[] = [];
  const events: PersistedAuditEvent[] = [];
  let next = 100;
  const repository: SemesterRepository = {
    findAcademicYear: async () => (fixture.year === undefined ? year() : fixture.year),
    findMany: async () => [...rows].sort((a, b) => a.sequence - b.sequence),
    findById: async (id) => rows.find((row) => row.id === id) ?? null,
    findExamDates: async () => fixture.examDates ?? [],
    create: async (data) => {
      if (rows.some((row) => row.name === data.name || row.sequence === data.sequence)) {
        throw uniqueError();
      }
      const row = { ...data, id: `5e000000-0000-4000-8000-000000000${next++}`, examCount: 0 };
      rows.push(row);
      return row;
    },
    update: async (id, data) => {
      const index = rows.findIndex((row) => row.id === id);
      const row = { ...(rows[index] as SemesterRow), ...data };
      rows[index] = row;
      return row;
    },
    delete: async (id) => {
      deleted.push(id);
    },
  };
  const service = createSemesterService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, rows, deleted, events };
};

describe("semester service", () => {
  it("creates a semester with dates inside the year and audits it", async () => {
    const { service, events } = createService();
    const created = await service.createSemester(
      mugda,
      {
        academicYearId: yearId,
        name: "1st Semester",
        sequence: 1,
        startDate: d("2027-01-01"),
        endDate: d("2027-04-30"),
      },
      context,
    );
    assert.equal(created.startDate, "2027-01-01");
    assert.equal(created.endDate, "2027-04-30");
    assert.equal(events[0]?.action, "SEMESTER_CREATED");
    assert.equal(events[0]?.module, "exams");
  });

  it("refuses a year from another branch, an inactive year and dates outside the year", async () => {
    await assert.rejects(
      () =>
        createService({ year: year({ branchId: uttara }) }).service.createSemester(
          mugda,
          { academicYearId: yearId, name: "1st Semester", sequence: 1 },
          context,
        ),
      hasCode("ACADEMIC_YEAR_NOT_FOUND"),
    );
    await assert.rejects(
      () =>
        createService({ year: year({ status: "INACTIVE" }) }).service.createSemester(
          mugda,
          { academicYearId: yearId, name: "1st Semester", sequence: 1 },
          context,
        ),
      hasCode("ACADEMIC_YEAR_INACTIVE"),
    );
    await assert.rejects(
      () =>
        createService().service.createSemester(
          mugda,
          { academicYearId: yearId, name: "1st Semester", sequence: 1, endDate: d("2028-01-10") },
          context,
        ),
      hasCode("SEMESTER_OUTSIDE_YEAR"),
    );
  });

  it("refuses overlapping dates and a repeated name or number", async () => {
    const existing = semester({ startDate: d("2027-01-01"), endDate: d("2027-04-30") });
    const { service } = createService({ semesters: [existing] });
    await assert.rejects(
      () =>
        service.createSemester(
          mugda,
          {
            academicYearId: yearId,
            name: "2nd Semester",
            sequence: 2,
            startDate: d("2027-04-15"),
            endDate: d("2027-08-31"),
          },
          context,
        ),
      hasCode("SEMESTER_DATES_OVERLAP"),
    );
    await assert.rejects(
      () =>
        service.createSemester(
          mugda,
          { academicYearId: yearId, name: "Another", sequence: 1 },
          context,
        ),
      hasCode("SEMESTER_EXISTS"),
    );
  });

  it("adds the three standard semesters and skips the ones already there", async () => {
    const { service, events } = createService({ semesters: [semester()] });
    const list = await service.createStandardSemesters(mugda, yearId, context);
    assert.deepEqual(
      list.map((row) => `${row.sequence}:${row.name}`),
      ["1:1st Semester", "2:2nd Semester", "3:Final Semester"],
    );
    assert.equal(events.length, 2);
  });

  it("does not let new dates leave an existing exam outside the semester", async () => {
    const { service } = createService({
      semesters: [semester()],
      examDates: [{ startDate: d("2027-03-01"), endDate: d("2027-03-10") }],
    });
    await assert.rejects(
      () =>
        service.updateSemester(
          semester().id,
          mugda,
          { startDate: d("2027-01-01"), endDate: d("2027-02-28") },
          context,
        ),
      hasCode("SEMESTER_EXAMS_OUTSIDE"),
    );
    const updated = await service.updateSemester(
      semester().id,
      mugda,
      { startDate: d("2027-01-01"), endDate: d("2027-04-30") },
      context,
    );
    assert.equal(updated.endDate, "2027-04-30");
  });

  it("deletes only a semester without exams, and hides other branches", async () => {
    const used = createService({ semesters: [semester({ examCount: 2 })] });
    await assert.rejects(
      () => used.service.deleteSemester(semester().id, mugda, context),
      hasCode("SEMESTER_IN_USE"),
    );
    await assert.rejects(
      () => used.service.deleteSemester(semester().id, uttara, context),
      hasCode("SEMESTER_NOT_FOUND"),
    );
    const free = createService({ semesters: [semester()] });
    await free.service.deleteSemester(semester().id, mugda, context);
    assert.deepEqual(free.deleted, [semester().id]);
    assert.equal(free.events[0]?.action, "SEMESTER_DELETED");
  });

  it("validates semester input", () => {
    const params = { branchId: mugda };
    assert.equal(
      createSemesterSchema.body.safeParse({
        academicYearId: yearId,
        name: "1st Semester",
        sequence: 1,
        startDate: "2027-05-01",
        endDate: "2027-04-01",
      }).success,
      false,
    );
    assert.equal(createSemesterSchema.params.safeParse(params).success, true);
  });
});

const type = (overrides: Partial<ExamTypeRow> = {}): ExamTypeRow => ({
  id: "7e000000-0000-4000-8000-000000000001",
  branchId: null,
  name: "Tutorial",
  code: "TUTORIAL",
  status: "ACTIVE",
  ...overrides,
});

const createTypeService = (rows: ExamTypeRow[]) => {
  const events: PersistedAuditEvent[] = [];
  const repository: ExamTypeRepository = {
    findMany: async (branchId) =>
      rows.filter((row) => row.branchId === null || row.branchId === branchId),
    findById: async (id) => rows.find((row) => row.id === id) ?? null,
    findByCode: async (branchId, code) =>
      rows.find(
        (row) => row.code === code && (row.branchId === null || row.branchId === branchId),
      ) ?? null,
    create: async (data) => {
      const row = {
        ...data,
        id: "7e000000-0000-4000-8000-000000000099",
        status: "ACTIVE" as const,
      };
      rows.push(row);
      return row;
    },
    update: async (id, data) => {
      const index = rows.findIndex((row) => row.id === id);
      const row = { ...(rows[index] as ExamTypeRow), ...data };
      rows[index] = row;
      return row;
    },
  };
  const service = createExamTypeService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, events };
};

describe("exam type service", () => {
  const branchType = type({
    id: "7e000000-0000-4000-8000-000000000002",
    branchId: mugda,
    name: "Monthly test",
    code: "MONTHLY",
  });
  const otherBranchType = type({
    id: "7e000000-0000-4000-8000-000000000003",
    branchId: uttara,
    name: "Weekly",
    code: "WEEKLY",
  });

  it("lists organization-wide types first, then the branch's own, without other branches", async () => {
    const { service } = createTypeService([branchType, type(), otherBranchType]);
    const list = await service.listExamTypes(mugda);
    assert.deepEqual(
      list.map((row) => [row.code, row.isGlobal]),
      [
        ["TUTORIAL", true],
        ["MONTHLY", false],
      ],
    );
  });

  it("adds a branch type but refuses a code already used, including an organization-wide one", async () => {
    const { service, events } = createTypeService([type()]);
    await assert.rejects(
      () => service.createExamType(mugda, { name: "Tutorial 2", code: "TUTORIAL" }, context),
      hasCode("EXAM_TYPE_CODE_EXISTS"),
    );
    const created = await service.createExamType(
      mugda,
      { name: "Monthly test", code: "MONTHLY" },
      context,
    );
    assert.equal(created.isGlobal, false);
    assert.equal(events[0]?.action, "EXAM_TYPE_CREATED");
  });

  it("changes only the branch's own types", async () => {
    const { service } = createTypeService([type(), branchType, otherBranchType]);
    await assert.rejects(
      () => service.updateExamType(type().id, mugda, { name: "Class test" }, context),
      hasCode("EXAM_TYPE_GLOBAL"),
    );
    await assert.rejects(
      () => service.updateExamType(otherBranchType.id, mugda, { status: "INACTIVE" }, context),
      hasCode("EXAM_TYPE_NOT_FOUND"),
    );
    const updated = await service.updateExamType(
      branchType.id,
      mugda,
      { status: "INACTIVE" },
      context,
    );
    assert.equal(updated.status, "INACTIVE");
  });

  it("normalizes the code to capitals", () => {
    const parsed = createExamTypeSchema.body.parse({ name: "Monthly", code: "monthly_test" });
    assert.equal(parsed.code, "MONTHLY_TEST");
    assert.equal(createExamTypeSchema.body.safeParse({ name: "X", code: "a b" }).success, false);
  });
});
