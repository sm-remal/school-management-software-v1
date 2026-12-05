import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { GradingScaleRow } from "../../../src/modules/exams/exam.interface";
import { withMaxPercent } from "../../../src/modules/exams/grading-scale.service";
import type {
  MarkRow,
  MarksSection,
  MarksSubject,
} from "../../../src/modules/marks/marks.interface";
import * as controller from "../../../src/modules/results/result.controller";
import type {
  ComputedResult,
  ResultExam,
  ResultRepository,
  ResultStudent,
  SavedResult,
} from "../../../src/modules/results/result.interface";
import router from "../../../src/modules/results/result.routes";
import {
  computeResults,
  createResultService,
  letterFor,
  readinessProblems,
} from "../../../src/modules/results/result.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: null, requestId: "r1", ipAddress: null, userAgent: null };
const branchId = "b1";
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const bands = withMaxPercent([
  { grade: "A+", minPercent: 80, gradePoint: 5 },
  { grade: "A", minPercent: 70, gradePoint: 4 },
  { grade: "A-", minPercent: 60, gradePoint: 3.5 },
  { grade: "B", minPercent: 50, gradePoint: 3 },
  { grade: "C", minPercent: 40, gradePoint: 2 },
  { grade: "D", minPercent: 33, gradePoint: 1 },
  { grade: "F", minPercent: 0, gradePoint: 0 },
]);

const subject = (
  id: string,
  role: MarksSubject["role"] = "COMPULSORY",
  passMarks = 33,
): MarksSubject => ({
  subjectId: id,
  name: id,
  code: null,
  role,
  examDate: d("2027-06-01"),
  cqFullMarks: 100,
  mcqFullMarks: null,
  fullMarks: 100,
  passMarks,
});

// Bangla, English, Math compulsory; Higher Math optional (main or 4th).
const subjects = [subject("ban"), subject("eng"), subject("math"), subject("hm", "OPTIONAL")];
const sections: MarksSection[] = [
  { id: "A", name: "A", classTeacherUserId: null, classTeacherName: null },
  { id: "B", name: "B", classTeacherUserId: null, classTeacherName: null },
];

const student = (
  id: string,
  roll: string,
  sectionId = "A",
  fourth: string | null = "hm",
): ResultStudent => ({
  studentId: id,
  sectionId,
  name: id,
  studentNumber: id,
  rollNumber: roll,
  choices: new Map(fourth ? [[fourth, "FOURTH" as const]] : []),
});

let next = 0;
const mark = (
  studentId: string,
  subjectId: string,
  total: number | "absent" | null,
  status: MarkRow["status"] = "LOCKED",
): MarkRow => ({
  id: `m${++next}`,
  studentId,
  subjectId,
  cqMarks: typeof total === "number" ? total : null,
  mcqMarks: null,
  totalMarks: typeof total === "number" ? total : null,
  isAbsent: total === "absent",
  remarks: null,
  status,
  enteredByName: null,
  verifiedByName: null,
  lockedAt: null,
});

const marksFor = (studentId: string, totals: Record<string, number | "absent">) =>
  Object.entries(totals).map(([subjectId, total]) => mark(studentId, subjectId, total));

const byId = (results: readonly ComputedResult[], id: string) =>
  results.find((result) => result.studentId === id) as ComputedResult;

describe("result calculation", () => {
  it("applies the board 4th-subject rule and the 5.00 cap", () => {
    const results = computeResults(
      [student("s1", "1"), student("s2", "2"), student("s3", "3", "A", null)],
      subjects,
      [
        // A, A-, B and 4th A+: (4 + 3.5 + 3 + (5 - 2)) / 3 = 4.50
        ...marksFor("s1", { ban: 75, eng: 65, math: 55, hm: 90 }),
        // All A+, 4th A+: (15 + 3) / 3 = 6 -> capped at 5.00
        ...marksFor("s2", { ban: 90, eng: 85, math: 95, hm: 80 }),
        // No 4th subject: (4 + 3.5 + 3) / 3 = 3.50
        ...marksFor("s3", { ban: 75, eng: 65, math: 55 }),
      ],
      bands,
    );
    assert.equal(byId(results, "s1").gpa, 4.5);
    assert.equal(byId(results, "s1").grade, "A");
    assert.equal(byId(results, "s2").gpa, 5);
    assert.equal(byId(results, "s2").grade, "A+");
    assert.equal(byId(results, "s3").gpa, 3.5);
    assert.equal(byId(results, "s3").grade, "A-");
    assert.equal(byId(results, "s1").totalMarks, 285);
  });

  it("adds nothing for a 4th subject at 2.00 or below, and ignores a failed 4th subject", () => {
    const results = computeResults(
      [student("s1", "1"), student("s2", "2")],
      subjects,
      [
        ...marksFor("s1", { ban: 75, eng: 75, math: 75, hm: 45 }),
        ...marksFor("s2", { ban: 75, eng: 75, math: 75, hm: 10 }),
      ],
      bands,
    );
    assert.equal(byId(results, "s1").gpa, 4);
    assert.equal(byId(results, "s2").gpa, 4);
    assert.equal(byId(results, "s2").outcome, "PASSED");
    assert.equal(
      byId(results, "s2").subjects.find((entry) => entry.subjectId === "hm")?.grade,
      "F",
    );
  });

  it("fails the result for a failed or absent main subject, and uses the subject's pass marks", () => {
    const strict = [subject("ban", "COMPULSORY", 40), subject("eng")];
    const results = computeResults(
      [student("s1", "1", "A", null), student("s2", "2", "A", null), student("s3", "3", "A", null)],
      strict,
      [
        // 35 is a D by the scale but below Bangla's pass marks of 40.
        ...marksFor("s1", { ban: 35, eng: 80 }),
        ...marksFor("s2", { ban: "absent", eng: 80 }),
        ...marksFor("s3", { ban: "absent", eng: "absent" }),
      ],
      bands,
    );
    assert.equal(byId(results, "s1").outcome, "FAILED");
    assert.equal(byId(results, "s1").gpa, 0);
    assert.equal(byId(results, "s1").grade, "F");
    assert.equal(byId(results, "s1").subjects[0]?.grade, "F");
    assert.equal(byId(results, "s2").outcome, "FAILED");
    assert.equal(byId(results, "s3").outcome, "ABSENT");
    assert.equal(byId(results, "s1").classRank, null);
  });

  it("treats an optional subject taken as main like any main subject", () => {
    const main = student("s1", "1");
    const asMain: ResultStudent = { ...main, choices: new Map([["hm", "OPTIONAL" as const]]) };
    const results = computeResults(
      [asMain],
      subjects,
      marksFor("s1", { ban: 80, eng: 80, math: 80, hm: 20 }),
      bands,
    );
    assert.equal(results[0]?.outcome, "FAILED");
  });

  it("ranks passed students by GPA, then total, then roll, per class and section", () => {
    const results = computeResults(
      [
        student("a", "3"),
        student("b", "1"),
        student("c", "2", "B"),
        student("d", "4", "B"),
        student("e", "5"),
      ],
      subjects,
      [
        ...marksFor("a", { ban: 85, eng: 85, math: 85, hm: 85 }), // 5.00, total 340
        ...marksFor("b", { ban: 81, eng: 81, math: 81, hm: 81 }), // 5.00, total 324
        ...marksFor("c", { ban: 81, eng: 81, math: 81, hm: 81 }), // 5.00, total 324, roll 2
        ...marksFor("d", { ban: 75, eng: 75, math: 75, hm: 75 }), // (12 + 2) / 3 = 4.67, total 300
        ...marksFor("e", { ban: 10, eng: 85, math: 85, hm: 85 }), // failed
      ],
      bands,
    );
    const rank = (id: string) => [byId(results, id).classRank, byId(results, id).sectionRank];
    assert.deepEqual(rank("a"), [1, 1]);
    assert.deepEqual(rank("b"), [2, 2]);
    assert.deepEqual(rank("c"), [3, 1]);
    assert.deepEqual(rank("d"), [4, 2]);
    assert.deepEqual(rank("e"), [null, null]);
  });

  it("maps a GPA to its letter", () => {
    assert.equal(letterFor(bands, 5), "A+");
    assert.equal(letterFor(bands, 4.99), "A");
    assert.equal(letterFor(bands, 3.5), "A-");
    assert.equal(letterFor(bands, 1), "D");
    assert.equal(letterFor(bands, 0.5), "F");
  });

  it("lists the sheets that stop calculation", () => {
    const students = [student("s1", "1"), student("s2", "2", "B", null)];
    const problems = readinessProblems(students, sections, subjects, [
      ...marksFor("s1", { ban: 50, eng: 50, math: 50 }),
      mark("s1", "hm", 50, "SUBMITTED"),
      mark("s2", "ban", 50),
      mark("s2", "eng", null, "DRAFT"),
    ]);
    assert.deepEqual(problems, [
      "Section A — hm: 1 not locked",
      "Section B — eng: 1 without marks",
      "Section B — math: 1 without marks",
    ]);
    assert.deepEqual(readinessProblems(students, sections, [], []), ["The exam has no subjects."]);
  });
});

const exam: ResultExam = {
  id: "x1",
  branchId,
  academicYearId: "y1",
  classId: "c1",
  name: "Half-yearly",
  status: "SCHEDULED",
  className: "Class 9",
  startDate: d("2027-06-01"),
  publishedAt: null,
};

const scale: GradingScaleRow = {
  id: "scale",
  name: "Board",
  effectiveFrom: null,
  effectiveTo: null,
  bands,
  resultCount: 0,
};

const createService = (marks: MarkRow[]) => {
  const state = { exam: { ...exam }, saved: [] as SavedResult[], publishedAt: null as Date | null };
  const events: PersistedAuditEvent[] = [];
  const repository: ResultRepository = {
    findExam: async (id) => (id === "x1" ? state.exam : null),
    findSubjects: async () => subjects.slice(0, 2),
    findSections: async () => sections,
    findStudents: async () => [student("s1", "1", "A", null), student("s2", "2", "A", null)],
    findMarks: async () => marks,
    findScales: async () => [scale],
    findResults: async () => state.saved,
    saveResults: async (_exam, scaleId, results, publishAt) => {
      assert.equal(scaleId, "scale");
      state.saved = results.map((result) => ({
        studentId: result.studentId,
        totalMarks: result.totalMarks,
        averageMarks: result.averageMarks,
        gpa: result.gpa,
        grade: result.grade,
        outcome: result.outcome,
        classRank: result.classRank,
        sectionRank: result.sectionRank,
        status: publishAt ? "PUBLISHED" : "DRAFT",
        scaleName: "Board",
      }));
      if (publishAt) state.exam = { ...state.exam, status: "PUBLISHED", publishedAt: publishAt };
    },
    unpublish: async () => {
      state.exam = { ...state.exam, status: "SCHEDULED", publishedAt: null };
      state.saved = state.saved.map((entry) => ({ ...entry, status: "DRAFT" }));
    },
    findGradedMarks: async () =>
      marks.map((entry) => ({
        studentId: entry.studentId,
        subjectId: entry.subjectId,
        cqMarks: entry.cqMarks,
        mcqMarks: entry.mcqMarks,
        totalMarks: entry.totalMarks,
        isAbsent: entry.isAbsent,
        grade: state.saved.length > 0 ? "G" : null,
        gradePoint: state.saved.length > 0 ? 1 : null,
      })),
    annualPublished: async () => false,
    findHeader: async () => ({
      organizationName: "School Management System",
      branchName: "Mugda",
      branchAddress: null,
    }),
  };
  const service = createResultService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    now: () => new Date("2027-06-10T10:00:00.000Z"),
  });
  return { service, state, events };
};

const lockedMarks = () => [
  ...marksFor("s1", { ban: 80, eng: 70 }),
  ...marksFor("s2", { ban: 60, eng: 20 }),
];

describe("result service", () => {
  it("refuses to calculate until every sheet is locked", async () => {
    const { service } = createService([
      ...marksFor("s1", { ban: 80, eng: 70 }),
      mark("s2", "ban", 60, "SUBMITTED"),
    ]);
    await assert.rejects(
      service.calculate(branchId, "x1", context),
      (error: { code?: string; details?: unknown }) =>
        error.code === "RESULT_MARKS_NOT_READY" &&
        JSON.stringify(error.details).includes("not locked"),
    );
    const sheet = await service.getResults(branchId, "x1");
    assert.equal(sheet.calculated, false);
    assert.equal(sheet.problems.length, 2);
    assert.equal(sheet.rows[0]?.gpa, null);
  });

  it("calculates, publishes and unpublishes with audit", async () => {
    const { service, state, events } = createService(lockedMarks());
    const calculated = await service.calculate(branchId, "x1", context);
    assert.equal(calculated.calculated, true);
    assert.deepEqual(calculated.summary, { students: 2, passed: 1, failed: 1, absent: 0 });
    assert.equal(calculated.rows[0]?.studentId, "s1");
    assert.equal(calculated.rows[0]?.subjects.ban?.grade, "A+");
    assert.equal(calculated.rows[0]?.classRank, 1);

    const published = await service.publish(branchId, "x1", context);
    assert.equal(published.exam.status, "PUBLISHED");
    assert.equal(state.saved[0]?.status, "PUBLISHED");
    await assert.rejects(service.calculate(branchId, "x1", context), hasCode("RESULT_PUBLISHED"));

    const unpublished = await service.unpublish(branchId, "x1", "Wrong marks in English", context);
    assert.equal(unpublished.exam.status, "SCHEDULED");
    await assert.rejects(
      service.unpublish(branchId, "x1", "again", context),
      hasCode("RESULT_NOT_PUBLISHED"),
    );
    assert.deepEqual(
      events.map((event) => event.action),
      ["RESULTS_CALCULATED", "RESULTS_PUBLISHED", "RESULTS_UNPUBLISHED"],
    );
    assert.equal(events[2]?.module, "results");
  });

  it("refuses draft or cancelled exams and other branches", async () => {
    const { service, state } = createService(lockedMarks());
    state.exam = { ...state.exam, status: "DRAFT" };
    await assert.rejects(
      service.calculate(branchId, "x1", context),
      hasCode("RESULT_EXAM_NOT_READY"),
    );
    await assert.rejects(service.getResults("other", "x1"), hasCode("RESULT_EXAM_NOT_FOUND"));
  });

  it("returns the tabulation only after calculation", async () => {
    const { service } = createService(lockedMarks());
    await assert.rejects(service.getTabulation(branchId, "x1"), hasCode("RESULT_NOT_CALCULATED"));
    await service.calculate(branchId, "x1", context);
    const tabulation = await service.getTabulation(branchId, "x1");
    assert.equal(tabulation.header.branchName, "Mugda");
    assert.equal(tabulation.calculated, true);
    assert.deepEqual(tabulation.grades, ["A+", "A", "A-", "B", "C", "D", "F"]);
    assert.deepEqual(
      tabulation.rows.map((row) => [row.studentId, row.section, row.outcome, row.classRank]),
      [
        ["s1", "A", "PASSED", 1],
        ["s2", "A", "FAILED", null],
      ],
    );
    assert.deepEqual(tabulation.rows[0]?.subjects.ban, {
      cqMarks: 80,
      mcqMarks: null,
      totalMarks: 80,
      grade: "G",
      gradePoint: 1,
      isAbsent: false,
      isFourth: false,
    });
    assert.equal(tabulation.subjects[0]?.passMarks, 33);
  });
});

describe("result routes", () => {
  it("wire each route to its own controller handler, last", () => {
    const exam = "/branches/:branchId/exams/:examId";
    const expected: Record<string, string> = {
      [`GET ${exam}`]: "getExamResults",
      [`POST ${exam}/calculate`]: "calculateExamResults",
      [`POST ${exam}/publish`]: "publishExamResults",
      [`POST ${exam}/unpublish`]: "unpublishExamResults",
      [`GET ${exam}/tabulation`]: "getExamTabulation",
    };
    const handlers = new Map<unknown, string>(
      Object.entries(controller).map(([name, handler]) => [handler, name]),
    );
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const seen: string[] = [];
    for (const layer of (router as unknown as { stack: Layer[] }).stack) {
      if (!layer.route) continue;
      const key = `${Object.keys(layer.route.methods)[0]?.toUpperCase()} ${layer.route.path}`;
      seen.push(key);
      const names = layer.route.stack.map((entry) => handlers.get(entry.handle)).filter(Boolean);
      assert.deepEqual(names, [expected[key]], key);
    }
    assert.deepEqual(seen.sort(), Object.keys(expected).sort());
  });
});
