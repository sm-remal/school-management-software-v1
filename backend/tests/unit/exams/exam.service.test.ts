import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { Prisma } from "../../../generated/prisma/client";
import type {
  AcademicYearRef,
  ClassRef,
  ExamCreateData,
  ExamRepository,
  ExamRow,
  ExamTypeRow,
  SemesterRef,
} from "../../../src/modules/exams/exam.interface";
import { createExamService } from "../../../src/modules/exams/exam.service";
import { createExamSchema } from "../../../src/modules/exams/exam.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugda = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const uttara = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const yearId = "0b9c1f4e-7a3d-4e8b-9c11-2f6a8d4b5e01";
const otherYearId = "0b9c1f4e-7a3d-4e8b-9c11-2f6a8d4b5e02";
const semesterId = "5e000000-0000-4000-8000-000000000001";
const typeId = "7e000000-0000-4000-8000-000000000001";
const classSix = "c1000000-0000-4000-8000-000000000006";
const classSeven = "c1000000-0000-4000-8000-000000000007";
const examId = "e0000000-0000-4000-8000-000000000001";
const context = { actorId: null, requestId: "r1", ipAddress: null, userAgent: null };
const d = (value: string) => new Date(`${value}T00:00:00.000Z`);

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const uniqueError = () =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "test",
  });

const year: AcademicYearRef = {
  id: yearId,
  branchId: mugda,
  name: "2027",
  status: "ACTIVE",
  startDate: d("2027-01-01"),
  endDate: d("2027-12-31"),
};

const semester: SemesterRef = {
  id: semesterId,
  branchId: mugda,
  academicYearId: yearId,
  name: "1st Semester",
  startDate: d("2027-01-01"),
  endDate: d("2027-04-30"),
};

const examType: ExamTypeRow = {
  id: typeId,
  branchId: null,
  name: "Tutorial",
  code: "TUTORIAL",
  status: "ACTIVE",
};

const classes: ClassRef[] = [
  { id: classSix, branchId: mugda, name: "Six", status: "ACTIVE" },
  { id: classSeven, branchId: mugda, name: "Seven", status: "ACTIVE" },
];

const classOrder: Record<string, number> = { [classSix]: 6, [classSeven]: 7 };

const rowFrom = (id: string, data: ExamCreateData): ExamRow => ({
  ...data,
  id,
  status: "DRAFT",
  createdAt: d("2027-01-05"),
  academicYear: { id: yearId, name: "2027" },
  semester: data.semesterId ? { id: semesterId, name: "1st Semester", sequence: 1 } : null,
  class: {
    id: data.classId,
    name: classes.find((item) => item.id === data.classId)?.name ?? "?",
    displayOrder: classOrder[data.classId] ?? 0,
  },
  examType: { id: typeId, name: "Tutorial", code: "TUTORIAL" },
  subjectCount: 0,
});

const exam = (overrides: Partial<ExamRow> = {}): ExamRow => ({
  ...rowFrom(examId, {
    branchId: mugda,
    academicYearId: yearId,
    semesterId,
    classId: classSix,
    examTypeId: typeId,
    name: "1st Tutorial",
    startDate: null,
    endDate: null,
  }),
  ...overrides,
});

type Fixture = Readonly<{
  year?: AcademicYearRef | null;
  semester?: SemesterRef | null;
  examType?: ExamTypeRow | null;
  classes?: ClassRef[];
  clashes?: string[];
  existing?: ExamRow | null;
  dependents?: number;
  raceOnCreate?: boolean;
  subjects?: { name: string; examDate: Date | null }[];
}>;

const createService = (fixture: Fixture = {}) => {
  const created: ExamCreateData[] = [];
  const deleted: string[] = [];
  const events: PersistedAuditEvent[] = [];
  let current = fixture.existing === undefined ? exam() : fixture.existing;
  const repository: ExamRepository = {
    findAcademicYear: async (id) => {
      const found = fixture.year === undefined ? year : fixture.year;
      return found?.id === id ? found : null;
    },
    findSemester: async () => (fixture.semester === undefined ? semester : fixture.semester),
    findExamType: async () => (fixture.examType === undefined ? examType : fixture.examType),
    findClasses: async (ids) =>
      (fixture.classes ?? classes).filter((item) => ids.includes(item.id)),
    findNameClashes: async () => fixture.clashes ?? [],
    findMany: async () => (current ? [current] : []),
    findById: async (id) => (current?.id === id ? current : null),
    countDependents: async () => fixture.dependents ?? 0,
    findSubjectDates: async () =>
      fixture.subjects ?? [{ name: "Bangla", examDate: d("2027-02-10") }],
    createMany: async (data) => {
      if (fixture.raceOnCreate) throw uniqueError();
      created.push(...data);
      return data.map((item, index) =>
        rowFrom(`e0000000-0000-4000-8000-00000000010${index}`, item),
      );
    },
    update: async (_id, data) => {
      current = { ...(current ?? exam()), ...data } as ExamRow;
      return current;
    },
    delete: async (id) => {
      deleted.push(id);
    },
  };
  const service = createExamService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, created, deleted, events };
};

const input = {
  academicYearId: yearId,
  semesterId,
  examTypeId: typeId,
  name: "1st Tutorial",
  classIds: [classSeven, classSix, classSix],
  startDate: d("2027-02-10"),
  endDate: d("2027-02-15"),
};

describe("exam service: create", () => {
  it("creates one draft exam per class, in class order, and audits each", async () => {
    const { service, created, events } = createService();
    const exams = await service.createExams(mugda, input, context);

    assert.equal(created.length, 2, "duplicate class ids are ignored");
    assert.deepEqual(
      exams.map((item) => item.class.name),
      ["Six", "Seven"],
    );
    assert.equal(exams[0]?.status, "DRAFT");
    assert.equal(exams[0]?.startDate, "2027-02-10");
    assert.equal(created[0]?.branchId, mugda);
    assert.deepEqual(
      events.map((event) => event.action),
      ["EXAM_CREATED", "EXAM_CREATED"],
    );
  });

  it("allows a year-level exam without a semester", async () => {
    const { service, created } = createService();
    await service.createExams(
      mugda,
      { ...input, semesterId: null, name: "Annual", startDate: d("2027-11-20"), endDate: null },
      context,
    );
    assert.equal(created[0]?.semesterId, null);
  });

  it("refuses an academic year of another branch or an inactive year", async () => {
    await assert.rejects(
      () =>
        createService({ year: { ...year, branchId: uttara } }).service.createExams(
          mugda,
          input,
          context,
        ),
      hasCode("ACADEMIC_YEAR_NOT_FOUND"),
    );
    await assert.rejects(
      () =>
        createService({ year: { ...year, status: "INACTIVE" } }).service.createExams(
          mugda,
          input,
          context,
        ),
      hasCode("ACADEMIC_YEAR_INACTIVE"),
    );
  });

  it("reports every invalid reference together", async () => {
    const { service } = createService({
      semester: { ...semester, academicYearId: otherYearId },
      examType: { ...examType, status: "INACTIVE" },
      classes: [
        { id: classSix, branchId: uttara, name: "Six", status: "ACTIVE" },
        { id: classSeven, branchId: mugda, name: "Seven", status: "INACTIVE" },
      ],
    });
    await assert.rejects(
      () => service.createExams(mugda, input, context),
      (error: unknown) => {
        assert.ok(hasCode("EXAM_CONTEXT_INVALID")(error));
        const fields = (error as { details: { fields: { field: string; reason: string }[] } })
          .details.fields;
        assert.deepEqual(
          fields.map((item) => `${item.field}:${item.reason}`),
          [
            "semesterId:OTHER_YEAR",
            "examTypeId:INACTIVE",
            "classIds:INACTIVE",
            "classIds:NOT_FOUND",
          ],
        );
        return true;
      },
    );
  });

  it("refuses an exam type of another branch", async () => {
    const { service } = createService({ examType: { ...examType, branchId: uttara } });
    await assert.rejects(
      () => service.createExams(mugda, input, context),
      hasCode("EXAM_CONTEXT_INVALID"),
    );
  });

  it("keeps dates inside the academic year and the semester", async () => {
    const { service } = createService();
    await assert.rejects(
      () =>
        service.createExams(
          mugda,
          { ...input, semesterId: null, startDate: d("2028-01-05"), endDate: d("2028-01-06") },
          context,
        ),
      hasCode("EXAM_OUTSIDE_YEAR"),
    );
    await assert.rejects(
      () =>
        service.createExams(
          mugda,
          { ...input, startDate: d("2027-05-02"), endDate: d("2027-05-05") },
          context,
        ),
      hasCode("EXAM_OUTSIDE_SEMESTER"),
    );
  });

  it("names the classes that already have an exam with this name", async () => {
    const { service } = createService({ clashes: ["Seven"] });
    await assert.rejects(
      () => service.createExams(mugda, input, context),
      (error: unknown) =>
        hasCode("EXAM_ALREADY_EXISTS")(error) && (error as Error).message.includes("Seven"),
    );
  });

  it("turns a database clash from a parallel request into EXAM_ALREADY_EXISTS", async () => {
    const { service } = createService({ raceOnCreate: true });
    await assert.rejects(
      () => service.createExams(mugda, input, context),
      hasCode("EXAM_ALREADY_EXISTS"),
    );
  });

  it("validates the request body", () => {
    const body = {
      ...input,
      startDate: "2027-02-10",
      endDate: "2027-02-09",
    };
    assert.equal(createExamSchema.body.safeParse(body).success, false);
    assert.equal(
      createExamSchema.body.safeParse({ ...body, endDate: "2027-02-15", classIds: [] }).success,
      false,
    );
    assert.equal(createExamSchema.body.safeParse({ ...body, endDate: "2027-02-15" }).success, true);
  });
});

describe("exam service: edit, status and delete", () => {
  it("edits a draft and audits before and after", async () => {
    const { service, events } = createService({
      subjects: [{ name: "Bangla", examDate: d("2027-03-02") }],
    });
    const updated = await service.updateExam(
      examId,
      mugda,
      { name: "First Tutorial", startDate: d("2027-03-01"), endDate: d("2027-03-05") },
      context,
    );
    assert.equal(updated.name, "First Tutorial");
    assert.equal(events[0]?.action, "EXAM_UPDATED");
    assert.ok(events[0]?.beforeData);
  });

  it("hides exams of another branch", async () => {
    const { service } = createService({ existing: exam({ branchId: uttara }) });
    await assert.rejects(() => service.getExam(examId, mugda), hasCode("EXAM_NOT_FOUND"));
  });

  it("does not edit a cancelled exam, or clear the dates of a scheduled one", async () => {
    await assert.rejects(
      () =>
        createService({ existing: exam({ status: "CANCELLED" }) }).service.updateExam(
          examId,
          mugda,
          { name: "X" },
          context,
        ),
      hasCode("EXAM_NOT_EDITABLE"),
    );
    const scheduled = exam({
      status: "SCHEDULED",
      startDate: d("2027-02-10"),
      endDate: d("2027-02-15"),
    });
    await assert.rejects(
      () =>
        createService({ existing: scheduled }).service.updateExam(
          examId,
          mugda,
          { endDate: null },
          context,
        ),
      hasCode("EXAM_DATES_REQUIRED"),
    );
  });

  it("schedules only an exam with dates", async () => {
    await assert.rejects(
      () => createService().service.changeStatus(examId, mugda, "SCHEDULED", context),
      hasCode("EXAM_DATES_REQUIRED"),
    );
    const { service, events } = createService({
      existing: exam({ startDate: d("2027-02-10"), endDate: d("2027-02-15") }),
    });
    const scheduled = await service.changeStatus(examId, mugda, "SCHEDULED", context);
    assert.equal(scheduled.status, "SCHEDULED");
    assert.equal(events[0]?.action, "EXAM_STATUS_CHANGED");
  });

  it("schedules only an exam whose subjects all have a date", async () => {
    const dated = exam({ startDate: d("2027-02-10"), endDate: d("2027-02-15") });
    await assert.rejects(
      () =>
        createService({ existing: dated, subjects: [] }).service.changeStatus(
          examId,
          mugda,
          "SCHEDULED",
          context,
        ),
      hasCode("EXAM_SUBJECTS_REQUIRED"),
    );
    await assert.rejects(
      () =>
        createService({
          existing: dated,
          subjects: [
            { name: "Bangla", examDate: d("2027-02-10") },
            { name: "English", examDate: null },
          ],
        }).service.changeStatus(examId, mugda, "SCHEDULED", context),
      (error: unknown) =>
        hasCode("EXAM_SUBJECT_DATES_REQUIRED")(error) &&
        (error as Error).message.includes("English"),
    );
  });

  it("keeps the subject routine inside new exam dates", async () => {
    const { service } = createService({ subjects: [{ name: "Math", examDate: d("2027-02-14") }] });
    await assert.rejects(
      () =>
        service.updateExam(
          examId,
          mugda,
          { startDate: d("2027-02-10"), endDate: d("2027-02-12") },
          context,
        ),
      hasCode("EXAM_SUBJECT_DATES_OUTSIDE"),
    );
  });

  it("allows only the agreed status moves", async () => {
    await assert.rejects(
      () =>
        createService({ existing: exam({ status: "CANCELLED" }) }).service.changeStatus(
          examId,
          mugda,
          "SCHEDULED",
          context,
        ),
      hasCode("EXAM_STATUS_CHANGE_INVALID"),
    );
    await assert.rejects(
      () =>
        createService({ existing: exam({ status: "PUBLISHED" }) }).service.changeStatus(
          examId,
          mugda,
          "CANCELLED",
          context,
        ),
      hasCode("EXAM_STATUS_CHANGE_INVALID"),
    );
    const reopened = await createService({
      existing: exam({ status: "CANCELLED" }),
    }).service.changeStatus(examId, mugda, "DRAFT", context);
    assert.equal(reopened.status, "DRAFT");
  });

  it("deletes only an unused draft or cancelled exam", async () => {
    await assert.rejects(
      () =>
        createService({ existing: exam({ status: "SCHEDULED" }) }).service.deleteExam(
          examId,
          mugda,
          context,
        ),
      hasCode("EXAM_NOT_DELETABLE"),
    );
    await assert.rejects(
      () => createService({ dependents: 3 }).service.deleteExam(examId, mugda, context),
      hasCode("EXAM_IN_USE"),
    );
    const { service, deleted, events } = createService();
    await service.deleteExam(examId, mugda, context);
    assert.deepEqual(deleted, [examId]);
    assert.equal(events[0]?.action, "EXAM_DELETED");
  });
});
