import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  ClassSubjectRef,
  ExamContext,
  ExamSubjectData,
  ExamSubjectRepository,
  ExamSubjectRow,
} from "../../../src/modules/exams/exam.interface";
import {
  addExamSubjectSchema,
  updateExamSubjectSchema,
} from "../../../src/modules/exams/exam.validation";
import {
  createExamSubjectService,
  defaultPassMarks,
} from "../../../src/modules/exams/exam-subject.service";
import type { HolidayRule } from "../../../src/modules/holidays/holiday.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const mugda = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const uttara = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const examId = "e0000000-0000-4000-8000-000000000001";
const bangla = "50b00000-0000-4000-8000-000000000001";
const english = "50b00000-0000-4000-8000-000000000002";
const math = "50b00000-0000-4000-8000-000000000003";
const religion = "50b00000-0000-4000-8000-000000000004";
const context = { actorId: null, requestId: "r1", ipAddress: null, userAgent: null };
const d = (value: string) => new Date(`${value}T00:00:00.000Z`);

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const exam = (overrides: Partial<ExamContext> = {}): ExamContext => ({
  id: examId,
  branchId: mugda,
  academicYearId: "0b9c1f4e-7a3d-4e8b-9c11-2f6a8d4b5e01",
  classId: "c1000000-0000-4000-8000-000000000006",
  name: "1st Tutorial",
  status: "DRAFT",
  startDate: d("2027-02-06"),
  endDate: d("2027-02-18"),
  className: "Six",
  yearStartDate: d("2027-01-01"),
  yearEndDate: d("2027-12-31"),
  ...overrides,
});

const classSubjects: ClassSubjectRef[] = [
  { subjectId: bangla, name: "Bangla", code: "BAN", role: "COMPULSORY", status: "ACTIVE" },
  { subjectId: english, name: "English", code: "ENG", role: "COMPULSORY", status: "ACTIVE" },
  { subjectId: math, name: "Higher Math", code: "HMATH", role: "FOURTH", status: "ACTIVE" },
  { subjectId: religion, name: "Old subject", code: "OLD", role: "OPTIONAL", status: "INACTIVE" },
];

const names: Record<string, [string, string]> = {
  [bangla]: ["Bangla", "BAN"],
  [english]: ["English", "ENG"],
  [math]: ["Higher Math", "HMATH"],
};

const row = (
  id: string,
  subjectId: string,
  data: Partial<ExamSubjectData> = {},
): ExamSubjectRow => ({
  id,
  examId,
  subjectId,
  examDate: null,
  startTime: null,
  endTime: null,
  room: null,
  cqFullMarks: 100,
  mcqFullMarks: null,
  fullMarks: 100,
  passMarks: 33,
  ...data,
  subject: {
    id: subjectId,
    name: names[subjectId]?.[0] ?? "?",
    code: names[subjectId]?.[1] ?? "?",
  },
});

type Fixture = Readonly<{
  exam?: ExamContext | null;
  rows?: ExamSubjectRow[];
  marks?: number;
  holidays?: HolidayRule[];
}>;

const createService = (fixture: Fixture = {}) => {
  const rows = [...(fixture.rows ?? [])];
  const events: PersistedAuditEvent[] = [];
  let next = 10;
  const repository: ExamSubjectRepository = {
    findExam: async () => (fixture.exam === undefined ? exam() : fixture.exam),
    findClassSubjects: async () => classSubjects,
    findMany: async () => [...rows],
    findById: async (id) => rows.find((item) => item.id === id) ?? null,
    countMarks: async () => fixture.marks ?? 0,
    createMany: async (_examId, data) =>
      data.map(({ subjectId, ...rest }) => {
        const created = row(`es-${next++}`, subjectId, rest);
        rows.push(created);
        return created;
      }),
    update: async (id, data) => {
      const index = rows.findIndex((item) => item.id === id);
      const updated = { ...(rows[index] as ExamSubjectRow), ...data };
      rows[index] = updated;
      return updated;
    },
    delete: async (id) => {
      rows.splice(
        rows.findIndex((item) => item.id === id),
        1,
      );
    },
  };
  const service = createExamSubjectService({
    repository,
    holidayRules: async () => fixture.holidays ?? [],
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, rows, events };
};

describe("exam subjects: adding", () => {
  it("defaults pass marks to 33% of full marks, rounded up", () => {
    assert.equal(defaultPassMarks(100), 33);
    assert.equal(defaultPassMarks(50), 17);
  });

  it("adds a CQ + MCQ subject with its routine and audits it", async () => {
    const { service, events } = createService();
    const added = await service.addSubject(
      examId,
      mugda,
      {
        subjectId: bangla,
        cqFullMarks: 70,
        mcqFullMarks: 30,
        examDate: d("2027-02-07"),
        startTime: "10:00",
        endTime: "13:00",
        room: "Hall 1",
      },
      context,
    );
    assert.equal(added.fullMarks, 100);
    assert.equal(added.passMarks, 33);
    assert.equal(added.role, "COMPULSORY");
    assert.equal(added.examDate, "2027-02-07");
    assert.equal(events[0]?.action, "EXAM_SUBJECT_ADDED");
    assert.equal(events[0]?.entityType, "ExamSubject");
  });

  it("refuses a subject that is not assigned to the class, inactive, or already added", async () => {
    const { service } = createService({ rows: [row("es-1", bangla)] });
    await assert.rejects(
      () =>
        service.addSubject(
          examId,
          mugda,
          { subjectId: "50b00000-0000-4000-8000-000000000099", cqFullMarks: 100 },
          context,
        ),
      hasCode("EXAM_SUBJECT_NOT_IN_CLASS"),
    );
    await assert.rejects(
      () => service.addSubject(examId, mugda, { subjectId: religion, cqFullMarks: 100 }, context),
      hasCode("EXAM_SUBJECT_INACTIVE"),
    );
    await assert.rejects(
      () => service.addSubject(examId, mugda, { subjectId: bangla, cqFullMarks: 100 }, context),
      hasCode("EXAM_SUBJECT_EXISTS"),
    );
  });

  it("refuses pass marks above full marks", async () => {
    const { service } = createService();
    await assert.rejects(
      () =>
        service.addSubject(
          examId,
          mugda,
          { subjectId: bangla, cqFullMarks: 50, passMarks: 60 },
          context,
        ),
      hasCode("EXAM_SUBJECT_PASS_MARKS_INVALID"),
    );
  });

  it("hides exams of another branch, and refuses changes to a published exam", async () => {
    await assert.rejects(
      () => createService({ exam: exam({ branchId: uttara }) }).service.listSubjects(examId, mugda),
      hasCode("EXAM_NOT_FOUND"),
    );
    await assert.rejects(
      () =>
        createService({ exam: exam({ status: "PUBLISHED" }) }).service.addSubject(
          examId,
          mugda,
          { subjectId: bangla, cqFullMarks: 100 },
          context,
        ),
      hasCode("EXAM_NOT_EDITABLE"),
    );
  });

  it("adds all active class subjects that are missing, and lists the routine by date", async () => {
    const { service, events } = createService({
      rows: [row("es-1", english, { examDate: d("2027-02-08") })],
    });
    const list = await service.addAllSubjects(examId, mugda, { cqFullMarks: 100 }, context);
    assert.deepEqual(
      list.subjects.map((item) => item.subject.name),
      ["English", "Bangla", "Higher Math"],
    );
    assert.equal(list.subjects[2]?.role, "FOURTH");
    assert.deepEqual(list.notAdded, []);
    assert.equal(events.length, 2);
  });

  it("lists the class subjects still missing from the exam", async () => {
    const { service } = createService({ rows: [row("es-1", bangla)] });
    const list = await service.listSubjects(examId, mugda);
    assert.deepEqual(
      list.notAdded.map((item) => item.code),
      ["ENG", "HMATH"],
    );
    assert.equal(list.exam.class.name, "Six");
  });
});

describe("exam subjects: routine", () => {
  it("keeps the date inside the exam dates", async () => {
    const { service } = createService();
    await assert.rejects(
      () =>
        service.addSubject(
          examId,
          mugda,
          { subjectId: bangla, cqFullMarks: 100, examDate: d("2027-03-01") },
          context,
        ),
      hasCode("EXAM_SUBJECT_DATE_OUTSIDE"),
    );
  });

  it("refuses a Friday and a calendar holiday", async () => {
    // 2027-02-12 is a Friday.
    await assert.rejects(
      () =>
        createService().service.addSubject(
          examId,
          mugda,
          { subjectId: bangla, cqFullMarks: 100, examDate: d("2027-02-12") },
          context,
        ),
      hasCode("EXAM_SUBJECT_ON_HOLIDAY"),
    );
    const holiday: HolidayRule = {
      id: "h1",
      title: "Sports day",
      startDate: d("2027-02-10"),
      endDate: d("2027-02-10"),
      isRecurring: false,
      appliesToStudents: true,
      appliesToTeachers: true,
      appliesToStaff: true,
    };
    await assert.rejects(
      () =>
        createService({ holidays: [holiday] }).service.addSubject(
          examId,
          mugda,
          { subjectId: bangla, cqFullMarks: 100, examDate: d("2027-02-10") },
          context,
        ),
      hasCode("EXAM_SUBJECT_ON_HOLIDAY"),
    );
  });

  it("refuses two subjects of the exam at overlapping times on the same day", async () => {
    const { service } = createService({
      rows: [
        row("es-1", english, { examDate: d("2027-02-07"), startTime: "10:00", endTime: "13:00" }),
      ],
    });
    await assert.rejects(
      () =>
        service.addSubject(
          examId,
          mugda,
          {
            subjectId: bangla,
            cqFullMarks: 100,
            examDate: d("2027-02-07"),
            startTime: "12:00",
            endTime: "14:00",
          },
          context,
        ),
      hasCode("EXAM_SUBJECT_TIME_CLASH"),
    );
    // The afternoon slot on the same day is fine.
    const added = await service.addSubject(
      examId,
      mugda,
      {
        subjectId: bangla,
        cqFullMarks: 100,
        examDate: d("2027-02-07"),
        startTime: "14:00",
        endTime: "16:00",
      },
      context,
    );
    assert.equal(added.startTime, "14:00");
  });

  it("needs a date for every subject of a scheduled exam", async () => {
    const scheduled = exam({ status: "SCHEDULED" });
    await assert.rejects(
      () =>
        createService({ exam: scheduled }).service.addSubject(
          examId,
          mugda,
          { subjectId: bangla, cqFullMarks: 100 },
          context,
        ),
      hasCode("EXAM_SUBJECT_DATES_REQUIRED"),
    );
    await assert.rejects(
      () =>
        createService({
          exam: scheduled,
          rows: [row("es-1", bangla, { examDate: d("2027-02-07") })],
        }).service.updateSubject(examId, mugda, "es-1", { examDate: null }, context),
      hasCode("EXAM_SUBJECT_DATES_REQUIRED"),
    );
  });
});

describe("exam subjects: editing and removing", () => {
  it("recalculates full and pass marks when the split changes", async () => {
    const { service, events } = createService({ rows: [row("es-1", bangla)] });
    const updated = await service.updateSubject(
      examId,
      mugda,
      "es-1",
      { cqFullMarks: 50, mcqFullMarks: 25 },
      context,
    );
    assert.equal(updated.fullMarks, 75);
    assert.equal(updated.passMarks, 25);
    assert.equal(events[0]?.action, "EXAM_SUBJECT_UPDATED");
  });

  it("keeps custom pass marks when only the split changes and the total stays the same", async () => {
    const { service } = createService({ rows: [row("es-1", bangla, { passMarks: 40 })] });
    const updated = await service.updateSubject(
      examId,
      mugda,
      "es-1",
      { cqFullMarks: 70, mcqFullMarks: 30 },
      context,
    );
    assert.equal(updated.passMarks, 40);
  });

  it("locks the marks split and removal once marks are entered, but not the routine", async () => {
    const { service } = createService({ rows: [row("es-1", bangla)], marks: 5 });
    await assert.rejects(
      () => service.updateSubject(examId, mugda, "es-1", { cqFullMarks: 80 }, context),
      hasCode("EXAM_SUBJECT_HAS_MARKS"),
    );
    await assert.rejects(
      () => service.removeSubject(examId, mugda, "es-1", context),
      hasCode("EXAM_SUBJECT_HAS_MARKS"),
    );
    const moved = await service.updateSubject(examId, mugda, "es-1", { room: "Room 5" }, context);
    assert.equal(moved.room, "Room 5");
  });

  it("removes a subject and audits it; a subject of another exam is not found", async () => {
    const { service, rows, events } = createService({ rows: [row("es-1", bangla)] });
    await assert.rejects(
      () => service.removeSubject(examId, mugda, "es-404", context),
      hasCode("EXAM_SUBJECT_NOT_FOUND"),
    );
    await service.removeSubject(examId, mugda, "es-1", context);
    assert.equal(rows.length, 0);
    assert.equal(events[0]?.action, "EXAM_SUBJECT_REMOVED");
  });

  it("validates times and marks in the request", () => {
    const params = { branchId: mugda, examId };
    assert.equal(
      addExamSubjectSchema.body.safeParse({
        subjectId: bangla,
        cqFullMarks: 100,
        startTime: "10:00",
      }).success,
      false,
      "both times are needed",
    );
    assert.equal(
      addExamSubjectSchema.body.safeParse({
        subjectId: bangla,
        cqFullMarks: 100,
        startTime: "13:00",
        endTime: "10:00",
      }).success,
      false,
    );
    assert.equal(
      addExamSubjectSchema.body.safeParse({ subjectId: bangla, cqFullMarks: 0 }).success,
      false,
    );
    assert.equal(
      updateExamSubjectSchema.body.safeParse({ endTime: "12:00" }).success,
      false,
      "a time change sends both times",
    );
    assert.equal(
      updateExamSubjectSchema.params.safeParse({ ...params, examSubjectId: examId }).success,
      true,
    );
  });
});
