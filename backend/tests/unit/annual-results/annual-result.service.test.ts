import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/annual-results/annual-result.controller";
import type {
  AnnualClass,
  AnnualRepository,
  AnnualSemester,
  ComputedAnnual,
  FinalExam,
  PromotionDecisionRow,
  SavedAnnual,
  Term,
} from "../../../src/modules/annual-results/annual-result.interface";
import router from "../../../src/modules/annual-results/annual-result.routes";
import {
  annualSubject,
  attendanceMarksFor,
  computeAnnual,
  createAnnualResultService,
  planTerms,
  promotionOf,
} from "../../../src/modules/annual-results/annual-result.service";
import { withMaxPercent } from "../../../src/modules/exams/grading-scale.service";
import type { MarkRow, MarksSubject } from "../../../src/modules/marks/marks.interface";
import type { ResultStudent } from "../../../src/modules/results/result.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: null, requestId: "r1", ipAddress: null, userAgent: null };
const branchId = "b1";
const key = { academicYearId: "y1", classId: "c9" };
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

const subject = (id: string, role: MarksSubject["role"] = "COMPULSORY"): MarksSubject => ({
  subjectId: id,
  name: id,
  code: null,
  role,
  examDate: null,
  cqFullMarks: 100,
  mcqFullMarks: null,
  fullMarks: 100,
  passMarks: 33,
});

const semesters: AnnualSemester[] = [
  { id: "sem1", name: "1st Semester", sequence: 1 },
  { id: "sem2", name: "2nd Semester", sequence: 2 },
  { id: "sem3", name: "Final Semester", sequence: 3 },
];

const exam = (n: number, status: FinalExam["status"] = "PUBLISHED"): FinalExam => ({
  id: `e${n}`,
  branchId,
  academicYearId: "y1",
  classId: "c9",
  semesterId: `sem${n}`,
  name: `Semester Final ${n}`,
  status,
  className: "Class 9",
  startDate: d(`2027-0${n * 3}-01`),
  publishedAt: null,
});

const student = (id: string, roll: string, fourth?: string): ResultStudent => ({
  studentId: id,
  sectionId: "sA",
  name: `Student ${id}`,
  studentNumber: `N-${id}`,
  rollNumber: roll,
  choices: new Map(fourth ? [[fourth, "FOURTH" as const]] : []),
});

let markSeq = 0;
const mark = (studentId: string, subjectId: string, total: number | null): MarkRow => ({
  id: `m${++markSeq}`,
  studentId,
  subjectId,
  cqMarks: total,
  mcqMarks: null,
  totalMarks: total,
  isAbsent: total === null,
  remarks: null,
  status: "LOCKED",
  enteredByName: null,
  verifiedByName: null,
  lockedAt: null,
});

const term = (
  examId: string,
  weight: number,
  subjects: MarksSubject[],
  marks: MarkRow[],
): Term => ({
  examId,
  weight,
  subjects,
  marks: new Map(marks.map((entry) => [`${entry.studentId}:${entry.subjectId}`, entry])),
});

describe("annual helpers", () => {
  it("gives attendance marks by the client's table", () => {
    assert.deepEqual([95, 90, 89.9, 80, 75, 60, 59.9, 0, null].map(attendanceMarksFor), [
      5,
      5,
      4,
      4,
      3,
      2,
      1,
      1,
      null,
    ]);
  });

  it("needs three semesters, one published Semester Final each", () => {
    const ok = planTerms(semesters, [exam(1), exam(2), exam(3)]);
    assert.deepEqual(ok.problems, []);
    assert.deepEqual(
      ok.terms.map((entry) => entry.weight),
      [25, 25, 50],
    );

    const bad = planTerms(semesters.slice(0, 2), [exam(1), exam(1), exam(2, "SCHEDULED")]);
    assert.equal(bad.problems.length, 3);
    assert.match(bad.problems[0] ?? "", /3 semesters/);
    assert.match(bad.problems[1] ?? "", /more than one/);
    assert.match(bad.problems[2] ?? "", /not published/);
    assert.match(planTerms(semesters, [exam(1), exam(3)]).problems[0] ?? "", /2nd Semester: .*no/);
  });

  it("weights the semester finals 25 / 25 / 50 and passes at 33%", () => {
    const bangla = { ...subject("ban"), isFourth: false };
    const terms = [
      term("e1", 25, [subject("ban")], [mark("s1", "ban", 80)]),
      term("e2", 25, [subject("ban")], [mark("s1", "ban", 60)]),
      term("e3", 50, [subject("ban")], [mark("s1", "ban", 70)]),
    ];
    const result = annualSubject(bangla, "s1", terms, bands);
    assert.equal(result.weightedMarks, 70); // 20 + 15 + 35
    assert.equal(result.grade, "A");
    assert.equal(result.failed, false);

    // Absent counts as 0: 25% of 80 + 25% of 0 + 50% of 24 = 32 -> fail.
    const low = annualSubject(
      bangla,
      "s2",
      [
        term("e1", 25, [subject("ban")], [mark("s2", "ban", 80)]),
        term("e2", 25, [subject("ban")], [mark("s2", "ban", null)]),
        term("e3", 50, [subject("ban")], [mark("s2", "ban", 24)]),
      ],
      bands,
    );
    assert.equal(low.weightedMarks, 32);
    assert.equal(low.failed, true);
    assert.equal(low.grade, "F");
    assert.equal(low.components[1]?.absent, true);

    // A subject not examined in a semester: the other weights are scaled up.
    const partial = annualSubject(
      bangla,
      "s1",
      [
        term("e1", 25, [], []),
        term("e2", 25, [subject("ban")], [mark("s1", "ban", 40)]),
        term("e3", 50, [subject("ban")], [mark("s1", "ban", 70)]),
      ],
      bands,
    );
    assert.equal(partial.weightedMarks, 60); // (25*40 + 50*70) / 75
    assert.equal(partial.components.length, 2);
  });

  it("uses the board GPA, the 4th-subject rule and merit by GPA, total, roll", () => {
    const subjects = [subject("ban"), subject("eng"), subject("hm", "FOURTH")];
    const marksOf = (rows: [string, string, number | null][]) =>
      rows.map(([s, sub, total]) => mark(s, sub, total));
    const same = marksOf([
      ["s1", "ban", 85],
      ["s1", "eng", 75],
      ["s1", "hm", 90],
      ["s2", "ban", 20],
      ["s2", "eng", 90],
      ["s2", "hm", 90],
      ["s3", "ban", null],
      ["s3", "eng", null],
      ["s4", "ban", 85],
      ["s4", "eng", 75],
      ["s4", "hm", 10],
    ]);
    const terms = [
      term("e1", 25, subjects, same),
      term("e2", 25, subjects, same),
      term("e3", 50, subjects, same),
    ];
    const students = [
      student("s1", "1", "hm"),
      student("s2", "2", "hm"),
      student("s3", "3"),
      student("s4", "4", "hm"),
    ];
    const results = computeAnnual(students, terms, bands, [
      { studentId: "s1", present: 9, late: 0, absent: 1 },
    ]);
    const of = (id: string) => results.find((entry) => entry.studentId === id) as ComputedAnnual;

    // s1: (5 + 4 + (5 - 2)) / 2 = 6 -> capped at 5.
    assert.equal(of("s1").gpa, 5);
    assert.equal(of("s1").outcome, "PASSED");
    assert.equal(of("s1").attendancePercent, 90);
    assert.equal(of("s1").attendanceMarks, 5);
    // s4 fails only the 4th subject: no bonus, still passes. (5 + 4) / 2.
    assert.equal(of("s4").gpa, 4.5);
    assert.equal(of("s4").outcome, "PASSED");
    assert.equal(of("s4").attendanceMarks, null);
    assert.equal(of("s2").outcome, "FAILED");
    assert.equal(of("s2").classRank, null);
    assert.equal(of("s3").outcome, "ABSENT");
    assert.deepEqual([of("s1").classRank, of("s4").classRank], [1, 2]);
  });
});

const annualClass: AnnualClass = {
  classId: "c9",
  className: "Class 9",
  academicYearId: "y1",
  academicYearName: "2027",
  branchId,
};

const harness = (options: { exams?: FinalExam[]; failing?: boolean } = {}) => {
  const state = {
    saved: [] as SavedAnnual[],
    unpublished: 0,
    decisions: [] as PromotionDecisionRow[],
  };
  const events: PersistedAuditEvent[] = [];
  const subjects = [subject("ban"), subject("eng")];
  const marks = [
    mark("s1", "ban", 85),
    mark("s1", "eng", 75),
    mark("s2", "ban", 50),
    mark("s2", "eng", 55),
    ...(options.failing ? [mark("s3", "ban", 20), mark("s3", "eng", 60)] : []),
  ];
  const repository: AnnualRepository = {
    findClass: async (k) => (k.classId === "c9" ? annualClass : null),
    findSemesters: async () => semesters,
    findFinalExams: async () => options.exams ?? [exam(1), exam(2), exam(3)],
    findSubjects: async () => subjects,
    findMarks: async () => marks,
    findStudents: async () => [
      student("s1", "1"),
      student("s2", "2"),
      ...(options.failing ? [student("s3", "3")] : []),
    ],
    findSections: async () => [{ id: "sA", name: "A" }],
    findScales: async () => [
      {
        id: "scale1",
        name: "Board",
        effectiveFrom: null,
        effectiveTo: null,
        bands,
        resultCount: 1,
      },
    ],
    findAttendance: async () => [],
    findConduct: async () => [{ studentId: "s1", semesterId: "sem2", grade: "A" }],
    findSaved: async () => state.saved,
    saveResults: async (_cls, scaleId, results, publishAt) => {
      state.saved = results.map((result) => ({
        ...result,
        studentNumber: `N-${result.studentId}`,
        status: publishAt ? "PUBLISHED" : "DRAFT",
        publishedAt: publishAt,
        calculatedAt: new Date("2027-12-20T10:00:00.000Z"),
        scaleName: scaleId,
      }));
    },
    findHeader: async () => ({ organizationName: "Org", branchName: "Mugda", branchAddress: null }),
    unpublish: async () => {
      state.unpublished += 1;
      state.saved = state.saved.map((row) => ({ ...row, status: "DRAFT", publishedAt: null }));
    },
    findDecisions: async () => state.decisions,
    saveDecision: async (_cls, studentId, reason, decidedById) => {
      state.decisions = [
        ...state.decisions.filter((entry) => entry.studentId !== studentId),
        {
          studentId,
          reason,
          decidedByName: decidedById,
          decidedAt: new Date("2027-12-22T10:00:00.000Z"),
        },
      ];
    },
    removeDecision: async (_key, studentId) => {
      state.decisions = state.decisions.filter((entry) => entry.studentId !== studentId);
    },
  };
  const service = createAnnualResultService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    now: () => new Date("2027-12-21T10:00:00.000Z"),
  });
  return { service, state, events };
};

describe("promotion status", () => {
  it("promotes a pass and needs the head's decision otherwise", () => {
    const decision = {
      studentId: "s3",
      reason: "Was ill",
      decidedByName: "Head",
      decidedAt: new Date("2027-12-22T10:00:00.000Z"),
    };
    assert.deepEqual(promotionOf("PASSED", decision), { status: "PROMOTED", decision: null });
    assert.deepEqual(promotionOf("FAILED", null), { status: "NOT_PROMOTED", decision: null });
    assert.deepEqual(promotionOf("ABSENT", decision), {
      status: "PROMOTED_ON_APPROVAL",
      decision: { reason: "Was ill", decidedByName: "Head", decidedAt: "2027-12-22T10:00:00.000Z" },
    });
  });
});

describe("annual result service", () => {
  it("shows the problems and refuses to calculate before every final is published", async () => {
    const { service } = harness({ exams: [exam(1), exam(2), exam(3, "SCHEDULED")] });
    const sheet = await service.getSheet(branchId, key);
    assert.equal(sheet.status, "NOT_CALCULATED");
    assert.equal(sheet.problems.length, 1);
    await assert.rejects(service.calculate(branchId, key, context), hasCode("ANNUAL_NOT_READY"));
  });

  it("calculates, publishes, refuses to recalculate, and unpublishes with a reason", async () => {
    const { service, state, events } = harness();
    const draft = await service.calculate(branchId, key, context);
    assert.equal(draft.status, "DRAFT");
    assert.equal(draft.upToDate, true);
    assert.deepEqual(
      draft.rows.map((row) => [row.studentId, row.gpa, row.classRank]),
      [
        ["s1", 4.5, 1],
        ["s2", 3, 2],
      ],
    );
    // Conduct is shown per semester, in semester order.
    assert.deepEqual(draft.rows[0]?.conduct, [null, "A", null]);
    // Each subject shows its three semester percentages.
    assert.deepEqual(
      draft.rows[0]?.subjects[0]?.terms.map((entry) => entry?.percent),
      [85, 85, 85],
    );

    const published = await service.publish(branchId, key, context);
    assert.equal(published.status, "PUBLISHED");
    assert.ok(published.publishedAt);
    await assert.rejects(service.calculate(branchId, key, context), hasCode("ANNUAL_PUBLISHED"));

    const back = await service.unpublish(branchId, key, "Correction", context);
    assert.equal(back.status, "DRAFT");
    assert.equal(state.unpublished, 1);
    await assert.rejects(
      service.unpublish(branchId, key, "Again", context),
      hasCode("ANNUAL_NOT_PUBLISHED"),
    );
    assert.deepEqual(
      events.map((event) => event.action),
      ["ANNUAL_RESULTS_CALCULATED", "ANNUAL_RESULTS_PUBLISHED", "ANNUAL_RESULTS_UNPUBLISHED"],
    );
  });

  it("promotes a pass, and lets the head allow a failed student with a reason", async () => {
    const { service, state, events } = harness({ failing: true });
    const head = { ...context, actorId: "Head" };
    await service.calculate(branchId, key, context);
    // Decisions wait for the published result.
    await assert.rejects(
      service.approvePromotion(branchId, key, "s3", "Was ill", head),
      hasCode("PROMOTION_NOT_PUBLISHED"),
    );

    const published = await service.publish(branchId, key, context);
    const statusOf = (sheet: typeof published) =>
      sheet.rows.map((row) => [row.studentId, row.promotion.status]);
    assert.deepEqual(statusOf(published), [
      ["s1", "PROMOTED"],
      ["s2", "PROMOTED"],
      ["s3", "NOT_PROMOTED"],
    ]);
    assert.deepEqual([published.summary.promoted, published.summary.notPromoted], [2, 1]);

    await assert.rejects(
      service.approvePromotion(branchId, key, "s1", "Not needed", head),
      hasCode("PROMOTION_NOT_NEEDED"),
    );
    await assert.rejects(
      service.approvePromotion(branchId, key, "s9", "Unknown", head),
      hasCode("PROMOTION_STUDENT_NOT_FOUND"),
    );

    const approved = await service.approvePromotion(branchId, key, "s3", "Was ill", head);
    const s3 = approved.rows.find((row) => row.studentId === "s3");
    assert.equal(s3?.promotion.status, "PROMOTED_ON_APPROVAL");
    assert.equal(s3?.promotion.decision?.reason, "Was ill");
    assert.equal(s3?.promotion.decision?.decidedByName, "Head");
    assert.deepEqual([approved.summary.promoted, approved.summary.notPromoted], [3, 0]);

    const withdrawn = await service.withdrawPromotion(branchId, key, "s3", "Mistake", head);
    assert.equal(
      withdrawn.rows.find((row) => row.studentId === "s3")?.promotion.status,
      "NOT_PROMOTED",
    );
    await assert.rejects(
      service.withdrawPromotion(branchId, key, "s3", "Again", head),
      hasCode("PROMOTION_NOT_APPROVED"),
    );

    // A decision survives unpublishing and recalculating.
    await service.approvePromotion(branchId, key, "s3", "Board exam pending", head);
    await service.unpublish(branchId, key, "Correction", context);
    const again = await service.calculate(branchId, key, context);
    assert.equal(
      again.rows.find((row) => row.studentId === "s3")?.promotion.status,
      "PROMOTED_ON_APPROVAL",
    );
    assert.equal(state.decisions.length, 1);

    const promotionEvents = events.filter((event) => event.action.startsWith("PROMOTION_"));
    assert.deepEqual(
      promotionEvents.map((event) => [event.action, event.entityType, event.entityId]),
      [
        ["PROMOTION_APPROVED", "Student", "s3"],
        ["PROMOTION_WITHDRAWN", "Student", "s3"],
        ["PROMOTION_APPROVED", "Student", "s3"],
      ],
    );
    assert.equal((promotionEvents[1]?.afterData as { reason?: string } | null)?.reason, "Mistake");
  });

  it("refuses a class of another branch", async () => {
    const { service } = harness();
    await assert.rejects(service.getSheet("other", key), hasCode("ANNUAL_CLASS_NOT_FOUND"));
    await assert.rejects(
      service.getSheet(branchId, { academicYearId: "y1", classId: "nope" }),
      hasCode("ANNUAL_CLASS_NOT_FOUND"),
    );
  });

  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const base = "/branches/:branchId/years/:academicYearId/classes/:classId";
    const expected: Record<string, string> = {
      [`GET ${base}`]: "getAnnualResults",
      [`POST ${base}/calculate`]: "calculateAnnualResults",
      [`POST ${base}/publish`]: "publishAnnualResults",
      [`POST ${base}/unpublish`]: "unpublishAnnualResults",
      [`POST ${base}/students/:studentId/promotion/approve`]: "approvePromotion",
      [`POST ${base}/students/:studentId/promotion/withdraw`]: "withdrawPromotion",
    };
    const handlers = new Map<unknown, string>(
      Object.entries(controller).map(([name, handler]) => [handler, name]),
    );
    const seen: string[] = [];
    for (const layer of (router as unknown as { stack: Layer[] }).stack) {
      if (!layer.route) continue;
      const routeKey = `${Object.keys(layer.route.methods)[0]?.toUpperCase()} ${layer.route.path}`;
      seen.push(routeKey);
      const names = layer.route.stack
        .map((entry) => handlers.get(entry.handle))
        .filter((name): name is string => name !== undefined);
      assert.deepEqual(names, [expected[routeKey]], routeKey);
    }
    assert.deepEqual([...seen].sort(), Object.keys(expected).sort());
  });
});
