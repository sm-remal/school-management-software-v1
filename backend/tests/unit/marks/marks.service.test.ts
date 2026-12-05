import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  HistoryEntry,
  MarkRow,
  MarksExam,
  MarksRepository,
  MarksSection,
  MarksSubject,
  RosterStudent,
  StatusChange,
} from "../../../src/modules/marks/marks.interface";
import {
  closedReasonOf,
  createMarksService,
  sheetStatusOf,
  sheetStudents,
  valuesFor,
} from "../../../src/modules/marks/marks.service";
import { saveSheetSchema } from "../../../src/modules/marks/marks.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const branchId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const examId = "e0000000-0000-4000-8000-000000000001";
const sectionA = "5a000000-0000-4000-8000-00000000000a";
const sectionB = "5a000000-0000-4000-8000-00000000000b";
const bangla = "50000000-0000-4000-8000-000000000001";
const higherMath = "50000000-0000-4000-8000-000000000002";
const teacher = "u-teacher";
const classTeacher = "u-class-teacher";
const admin = "u-admin";
const context = { actorId: null, requestId: "r1", ipAddress: null, userAgent: null };
const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const key = { examId, sectionId: sectionA, subjectId: bangla };

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const exam: MarksExam = {
  id: examId,
  branchId,
  academicYearId: "y1",
  classId: "c9",
  name: "Half-yearly",
  status: "SCHEDULED",
  className: "Class 9",
};

const subject = (overrides: Partial<MarksSubject> = {}): MarksSubject => ({
  subjectId: bangla,
  name: "Bangla",
  code: "BAN",
  role: "COMPULSORY",
  examDate: d("2027-06-01"),
  cqFullMarks: 70,
  mcqFullMarks: 30,
  fullMarks: 100,
  passMarks: 33,
  ...overrides,
});

const sections: MarksSection[] = [
  { id: sectionA, name: "A", classTeacherUserId: classTeacher, classTeacherName: "Rahima" },
  { id: sectionB, name: "B", classTeacherUserId: null, classTeacherName: null },
];

const student = (
  id: string,
  roll: string,
  overrides: Partial<RosterStudent> = {},
): RosterStudent => ({
  studentId: id,
  sectionId: sectionA,
  name: `Student ${roll}`,
  studentNumber: `S-${roll}`,
  rollNumber: roll,
  chosenSubjectIds: [],
  ...overrides,
});

const roster = [
  student("s10", "10"),
  student("s2", "2"),
  student("s3", "3", { chosenSubjectIds: [higherMath] }),
  student("s9", "1", { sectionId: sectionB }),
];

const grants: Record<string, string[]> = {
  [teacher]: ["marks.read", "marks.create"],
  [classTeacher]: ["marks.read", "marks.approve"],
  [admin]: ["marks.read", "marks.update", "marks.revoke"],
  other: ["marks.read", "marks.create", "marks.approve"],
};

const createService = (options: { today?: string; examStatus?: MarksExam["status"] } = {}) => {
  const marks: MarkRow[] = [];
  const history: (HistoryEntry & { actorId: string })[] = [];
  const events: PersistedAuditEvent[] = [];
  const repository: MarksRepository = {
    findExam: async (id) =>
      id === examId ? { ...exam, status: options.examStatus ?? exam.status } : null,
    findSubjects: async () => [
      subject(),
      subject({
        subjectId: higherMath,
        name: "Higher Math",
        role: "FOURTH",
        mcqFullMarks: null,
        cqFullMarks: 100,
      }),
    ],
    findSections: async () => sections,
    findRoster: async () => roster,
    findMarks: async (_examId, subjectId) =>
      marks.filter((mark) => !subjectId || mark.subjectId === subjectId),
    findAssignments: async (userId) =>
      userId === teacher ? [{ sectionId: sectionA, subjectId: bangla }] : [],
    saveMarks: async (_exam, subjectId, writes, entries, actorId) => {
      for (const write of writes) {
        const row: MarkRow = {
          id: write.id,
          studentId: write.studentId,
          subjectId,
          ...write.values,
          status: "DRAFT",
          enteredByName: actorId,
          verifiedByName: null,
          lockedAt: null,
        };
        const index = marks.findIndex((mark) => mark.id === write.id);
        if (index >= 0) marks[index] = { ...(marks[index] as MarkRow), ...write.values };
        else marks.push(row);
      }
      history.push(...entries.map((entry) => ({ ...entry, actorId })));
    },
    changeStatus: async (_exam, ids, change: StatusChange, entries, actorId) => {
      for (const [index, mark] of marks.entries()) {
        if (ids.includes(mark.id)) {
          marks[index] = {
            ...mark,
            status: change.status,
            lockedAt: change.lockedAt,
            verifiedByName: change.verifiedById,
          };
        }
      }
      history.push(...entries.map((entry) => ({ ...entry, actorId })));
    },
  };
  const service = createMarksService({
    repository,
    access: {
      scopeFor: async () => ({ kind: "all", branchIds: [] }),
      permissionsAt: async (actorId) => new Set(grants[actorId] ?? []),
    },
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => d(options.today ?? "2027-06-02"),
    now: () => new Date("2027-06-03T10:00:00.000Z"),
  });
  return { service, marks, history, events };
};

const full = [
  { studentId: "s2", cqMarks: 50, mcqMarks: 20, isAbsent: false },
  { studentId: "s3", cqMarks: null, mcqMarks: null, isAbsent: true },
  { studentId: "s10", cqMarks: 60.5, mcqMarks: 25, isAbsent: false },
];

describe("marks helpers", () => {
  it("puts students of the section in roll order, and only choosers in an optional subject", () => {
    assert.deepEqual(
      sheetStudents(roster, sectionA, subject()).map((entry) => entry.studentId),
      ["s2", "s3", "s10"],
    );
    assert.deepEqual(
      sheetStudents(roster, sectionA, subject({ subjectId: higherMath, role: "FOURTH" })).map(
        (entry) => entry.studentId,
      ),
      ["s3"],
    );
  });

  it("checks entered marks against the split", () => {
    const split = subject();
    assert.deepEqual(
      valuesFor({ studentId: "s", cqMarks: 50, mcqMarks: 20.5, isAbsent: false }, split, null),
      {
        cqMarks: 50,
        mcqMarks: 20.5,
        totalMarks: 70.5,
        isAbsent: false,
        remarks: null,
      },
    );
    assert.equal(
      valuesFor({ studentId: "s", cqMarks: 71, mcqMarks: 0, isAbsent: false }, split, null),
      "CQ marks cannot be more than 70",
    );
    assert.equal(
      valuesFor({ studentId: "s", cqMarks: 70, mcqMarks: 31, isAbsent: false }, split, null),
      "MCQ marks cannot be more than 30",
    );
    assert.equal(
      valuesFor({ studentId: "s", cqMarks: 70, mcqMarks: null, isAbsent: false }, split, null),
      "Enter the MCQ marks too",
    );
    assert.equal(
      valuesFor({ studentId: "s", cqMarks: null, mcqMarks: 5, isAbsent: false }, split, null),
      "Enter the CQ marks too",
    );
    assert.equal(
      valuesFor(
        { studentId: "s", cqMarks: 50, mcqMarks: 5, isAbsent: false },
        subject({ mcqFullMarks: null }),
        null,
      ),
      "This subject has no MCQ part",
    );
    assert.deepEqual(
      valuesFor({ studentId: "s", cqMarks: 50, mcqMarks: 5, isAbsent: true }, split, "sick"),
      {
        cqMarks: null,
        mcqMarks: null,
        totalMarks: null,
        isAbsent: true,
        remarks: "sick",
      },
    );
  });

  it("opens entry on the exam day of a scheduled exam", () => {
    assert.equal(closedReasonOf(exam, subject(), d("2027-06-01")), null);
    assert.match(closedReasonOf(exam, subject(), d("2027-05-31")) ?? "", /from 2027-06-01/);
    assert.match(
      closedReasonOf({ ...exam, status: "DRAFT" }, subject(), d("2027-06-01")) ?? "",
      /not scheduled/,
    );
    assert.match(
      closedReasonOf({ ...exam, status: "CANCELLED" }, subject(), d("2027-06-01")) ?? "",
      /cancelled/,
    );
    assert.match(
      closedReasonOf(exam, subject({ examDate: null }), d("2027-06-01")) ?? "",
      /no exam date/,
    );
  });

  it("takes the lowest status of the sheet", () => {
    const mark = (status: MarkRow["status"]) => ({ status }) as MarkRow;
    assert.equal(sheetStatusOf([]), "NOT_STARTED");
    assert.equal(sheetStatusOf([mark("LOCKED"), mark("DRAFT")]), "DRAFT");
    assert.equal(sheetStatusOf([mark("LOCKED"), mark("SUBMITTED")]), "SUBMITTED");
    assert.equal(sheetStatusOf([mark("LOCKED")]), "LOCKED");
  });

  it("validates the save body", () => {
    const parse = (entries: unknown) => saveSheetSchema.body.safeParse({ entries });
    const rows = full.map((row, index) => ({
      ...row,
      studentId: `0b9c1f4e-7a3d-4e8b-9c11-2f6a8d4b5e0${index}`,
    }));
    assert.equal(parse(rows).success, true);
    assert.equal(parse([...rows, rows[0]]).success, false);
    assert.equal(parse([{ studentId: "x", cqMarks: 1, mcqMarks: null }]).success, false);
    assert.equal(
      parse([
        { studentId: "0b9c1f4e-7a3d-4e8b-9c11-2f6a8d4b5e01", cqMarks: 10.555, mcqMarks: null },
      ]).success,
      false,
    );
  });
});

describe("marks service", () => {
  it("shows every section and subject with the user's rights", async () => {
    const { service } = createService();
    const overview = await service.overview(teacher, branchId, examId);
    assert.deepEqual(
      overview.sheets.map((sheet) => [
        sheet.section.name,
        sheet.subject.name,
        sheet.students,
        sheet.status,
        sheet.canEnter,
        sheet.canLock,
      ]),
      [
        ["A", "Bangla", 3, "NOT_STARTED", true, false],
        ["A", "Higher Math", 1, "NOT_STARTED", false, false],
        ["B", "Bangla", 1, "NOT_STARTED", false, false],
        ["B", "Higher Math", 0, "NOT_STARTED", false, false],
      ],
    );
    const forClassTeacher = await service.overview(classTeacher, branchId, examId);
    assert.deepEqual(
      forClassTeacher.sheets.map((sheet) => sheet.canLock),
      [true, true, false, false],
    );
    await assert.rejects(
      service.overview(teacher, "other-branch", examId),
      hasCode("MARKS_EXAM_NOT_FOUND"),
    );
  });

  it("lets only the subject teacher (or marks.update) enter marks", async () => {
    const { service } = createService();
    await assert.rejects(
      service.saveSheet("other", branchId, key, full, context),
      hasCode("MARKS_NOT_YOUR_SUBJECT"),
    );
    await assert.rejects(
      service.saveSheet(classTeacher, branchId, key, full, context),
      hasCode("MARKS_NOT_YOUR_SUBJECT"),
    );
    const sheet = await service.saveSheet(admin, branchId, key, full, context);
    assert.equal(sheet.entered, 3);
  });

  it("refuses entry before the exam day and on a cancelled exam", async () => {
    await assert.rejects(
      createService({ today: "2027-05-31" }).service.saveSheet(
        teacher,
        branchId,
        key,
        full,
        context,
      ),
      hasCode("MARKS_ENTRY_CLOSED"),
    );
    await assert.rejects(
      createService({ examStatus: "CANCELLED" }).service.saveSheet(
        teacher,
        branchId,
        key,
        full,
        context,
      ),
      hasCode("MARKS_ENTRY_CLOSED"),
    );
  });

  it("saves marks with history, skips unchanged rows, and reports bad rows", async () => {
    const { service, history, events } = createService();
    const first = await service.saveSheet(teacher, branchId, key, full.slice(0, 2), context);
    assert.equal(first.status, "DRAFT");
    assert.deepEqual(
      first.rows.map((row) => [row.studentId, row.totalMarks, row.isAbsent, row.entered]),
      [
        ["s2", 70, false, true],
        ["s3", null, true, true],
        ["s10", null, false, false],
      ],
    );
    await service.saveSheet(
      teacher,
      branchId,
      key,
      [
        { ...full[0], cqMarks: 55, mcqMarks: 20, isAbsent: false, studentId: "s2" },
        full[1] as never,
      ],
      context,
    );
    assert.deepEqual(
      history.map((entry) => entry.action),
      ["ENTERED", "ENTERED", "UPDATED"],
    );
    assert.deepEqual(history[2]?.beforeData?.cqMarks, 50);
    assert.deepEqual(
      events.map((event) => event.action),
      ["MARKS_SAVED", "MARKS_SAVED"],
    );

    await assert.rejects(
      service.saveSheet(
        teacher,
        branchId,
        key,
        [{ studentId: "s9", cqMarks: 1, mcqMarks: 1, isAbsent: false }],
        context,
      ),
      (error: { code?: string; details?: unknown }) =>
        error.code === "MARKS_INVALID" &&
        JSON.stringify(error.details).includes("not in this sheet"),
    );
  });

  it("runs submit, return, lock and unlock with the right people", async () => {
    const { service, history, events } = createService();
    await service.saveSheet(teacher, branchId, key, full.slice(0, 2), context);
    await assert.rejects(
      service.submitSheet(teacher, branchId, key, context),
      hasCode("MARKS_SHEET_INCOMPLETE"),
    );
    await service.saveSheet(teacher, branchId, key, full, context);
    await assert.rejects(
      service.lockSheet(classTeacher, branchId, key, context),
      hasCode("MARKS_SHEET_NOT_SUBMITTED"),
    );

    const submitted = await service.submitSheet(teacher, branchId, key, context);
    assert.equal(submitted.status, "SUBMITTED");
    await assert.rejects(
      service.saveSheet(teacher, branchId, key, full, context),
      hasCode("MARKS_SHEET_NOT_EDITABLE"),
    );
    await assert.rejects(
      service.lockSheet(teacher, branchId, key, context),
      hasCode("MARKS_NOT_CLASS_TEACHER"),
    );

    const returned = await service.returnSheet(
      classTeacher,
      branchId,
      key,
      "Check roll 10",
      context,
    );
    assert.equal(returned.status, "DRAFT");
    await service.submitSheet(teacher, branchId, key, context);
    const locked = await service.lockSheet(classTeacher, branchId, key, context);
    assert.equal(locked.status, "LOCKED");
    assert.equal(locked.verifiedByName, classTeacher);
    assert.ok(locked.lockedAt);

    await assert.rejects(
      service.unlockSheet(classTeacher, branchId, key, "typo", context),
      hasCode("MARKS_UNLOCK_FORBIDDEN"),
    );
    const unlocked = await service.unlockSheet(
      admin,
      branchId,
      key,
      "Roll 2 marks were wrong",
      context,
    );
    assert.equal(unlocked.status, "DRAFT");
    assert.equal(unlocked.lockedAt, null);
    await assert.rejects(
      service.unlockSheet(admin, branchId, key, "again", context),
      hasCode("MARKS_SHEET_NOT_LOCKED"),
    );

    const reasons = history
      .filter((entry) => entry.reason)
      .map((entry) => [entry.action, entry.reason]);
    assert.deepEqual(reasons[0], ["RETURNED", "Check roll 10"]);
    assert.deepEqual(reasons.at(-1), ["UNLOCKED", "Roll 2 marks were wrong"]);
    assert.deepEqual(
      events.map((event) => event.action).filter((action) => action !== "MARKS_SAVED"),
      ["MARKS_SUBMITTED", "MARKS_RETURNED", "MARKS_SUBMITTED", "MARKS_LOCKED", "MARKS_UNLOCKED"],
    );
    assert.equal(events[0]?.module, "marks");
  });

  it("refuses an unknown section or subject", async () => {
    const { service } = createService();
    await assert.rejects(
      service.getSheet(teacher, branchId, { ...key, subjectId: "missing" }),
      hasCode("MARKS_SHEET_NOT_FOUND"),
    );
  });
});
