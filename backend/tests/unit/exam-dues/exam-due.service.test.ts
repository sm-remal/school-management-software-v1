import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/exam-dues/exam-due.controller";
import type {
  ExamDueRepository,
  ExamInfo,
  ExamStudent,
  NewWaiver,
  WaiverRow,
} from "../../../src/modules/exam-dues/exam-due.interface";
import type { Request, Response } from "express";
import { type GrantLink, grantsFrom } from "../../../src/middlewares/request-grants";
import router, { waiverAccess } from "../../../src/modules/exam-dues/exam-due.routes";
import {
  createExamDueService,
  duesUpTo,
  examMonth,
} from "../../../src/modules/exam-dues/exam-due.service";
import type { DueBillRow } from "../../../src/modules/fee-reports/fee-report.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: "head", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const bill = (
  studentId: string,
  month: string,
  balance: number,
  overrides: Partial<DueBillRow> = {},
): DueBillRow => ({
  id: `${studentId}-${month}`,
  studentId,
  kind: "MONTHLY",
  billingMonth: d(`${month}-01`),
  dueDate: d(`${month}-10`),
  issueDate: d(`${month}-01`),
  balance,
  ...overrides,
});

const exam = (overrides: Partial<ExamInfo> = {}): ExamInfo => ({
  id: "e1",
  branchId: "b1",
  name: "First semester final",
  status: "SCHEDULED",
  academicYearId: "y1",
  academicYearName: "2027",
  classId: "c5",
  className: "Class 5",
  semesterName: "First semester",
  startDate: null,
  endDate: null,
  routine: [
    {
      subjectName: "English",
      subjectCode: "ENG",
      examDate: d("2027-06-14"),
      startTime: "10:00",
      endTime: "13:00",
      room: null,
    },
    {
      subjectName: "Bangla",
      subjectCode: "BAN",
      examDate: d("2027-06-12"),
      startTime: "10:00",
      endTime: "13:00",
      room: "101",
    },
  ],
  ...overrides,
});

const student = (id: string, section: string, roll: string): ExamStudent => ({
  studentId: id,
  name: `Student ${id}`,
  studentNumber: `N-${id}`,
  rollNumber: roll,
  sectionId: `sec-${section}`,
  sectionName: section,
  hasPhoto: id === "s1",
});

describe("dues helpers", () => {
  it("takes the exam month from the start date or the first routine date", () => {
    assert.equal(examMonth(exam()), "2027-06");
    assert.equal(examMonth(exam({ startDate: d("2027-05-30") })), "2027-05");
    assert.equal(examMonth(exam({ routine: [] })), null);
  });

  it("counts bills of the month and earlier, or all bills with no month", () => {
    const bills = [
      bill("s1", "2027-05", 500),
      bill("s1", "2027-06", 300.5),
      bill("s1", "2027-07", 999),
      bill("s2", "2027-07", 100),
      bill("s3", "2027-06", 50, {
        kind: "ONE_TIME",
        billingMonth: null,
        dueDate: d("2027-06-20"),
      }),
    ];
    assert.deepEqual(
      [...duesUpTo(bills, "2027-06")],
      [
        ["s1", 800.5],
        ["s3", 50],
      ],
    );
    assert.deepEqual(duesUpTo(bills, null).get("s1"), 1799.5);
  });
});

const harness = (
  options: Readonly<{
    exam?: ExamInfo;
    bills?: DueBillRow[];
    firstDays?: Record<string, string>;
  }> = {},
) => {
  const state = {
    exam: options.exam ?? exam(),
    bills: options.bills ?? [
      bill("s1", "2027-05", 500),
      bill("s3", "2027-07", 400),
      bill("s4", "2027-06", 200),
    ],
    waivers: [] as WaiverRow[],
    cards: [] as { studentId: string; cardNumber: string }[],
    serial: 0,
  };
  const events: PersistedAuditEvent[] = [];
  const students = [
    student("s3", "B", "1"),
    student("s1", "A", "2"),
    student("s2", "A", "10"),
    student("s4", "A", "3"),
  ];
  const repository: ExamDueRepository = {
    findExam: async (id) => (id === state.exam.id ? state.exam : null),
    findExamStudents: async () => students,
    findDueBills: async (_branch, ids) =>
      state.bills.filter((entry) => ids.includes(entry.studentId)),
    findWaivers: async (kind, target, ids) =>
      state.waivers.filter(
        (waiver) =>
          waiver.kind === kind &&
          ids.includes(waiver.studentId) &&
          waiver.withdrawnAt === null &&
          ("examId" in target
            ? waiver.examId === target.examId
            : waiver.academicYearId === target.academicYearId),
      ),
    findWaiver: async (id) => state.waivers.find((waiver) => waiver.id === id) ?? null,
    createWaiver: async (input: NewWaiver) => {
      const id = `w${state.waivers.length + 1}`;
      state.waivers.push({
        ...input,
        id,
        waivedByName: "Head",
        waivedAt: new Date("2027-06-01T04:00:00.000Z"),
        withdrawnAt: null,
      });
      return id;
    },
    withdrawWaiver: async (id) => {
      state.waivers = state.waivers.map((waiver) =>
        waiver.id === id
          ? { ...waiver, withdrawnAt: new Date("2027-06-02T04:00:00.000Z") }
          : waiver,
      );
    },
    findCards: async () => state.cards,
    issueCards: async (_branch, code, _exam, ids, year) => {
      for (const id of ids) {
        if (state.cards.some((card) => card.studentId === id)) continue;
        state.serial += 1;
        state.cards.push({
          studentId: id,
          cardNumber: `${code}-AC-${year % 100}-${String(state.serial).padStart(6, "0")}`,
        });
      }
    },
    findHeader: async (id) =>
      id === "b1"
        ? {
            organizationName: "Org",
            branchName: "Mugda",
            branchCode: "MUGDA",
            branchAddress: null,
            branchPhone: null,
          }
        : null,
    findExamFirstDays: async (ids) =>
      ids.map((id) => ({
        id,
        firstDay: options.firstDays?.[id] ? d(options.firstDays[id] as string) : null,
      })),
    findEnrollment: async (studentId, yearId) =>
      yearId === "y1" && students.some((entry) => entry.studentId === studentId)
        ? { branchId: "b1", classId: "c5" }
        : null,
    findPublishedExamIds: async () => Object.keys(options.firstDays ?? {}),
    findYear: async (id) => (id === "y1" ? { id, branchId: "b1", name: "2027" } : null),
  };
  const service = createExamDueService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    thisYear: () => 2027,
  });
  return { service, state, events };
};

describe("admit cards", () => {
  it("lists students by section and roll with their dues up to the exam month", async () => {
    const { service } = harness();
    const sheet = await service.admitCards("b1", "e1", undefined);
    assert.equal(sheet.exam.month, "2027-06");
    assert.deepEqual(
      sheet.routine.map((entry) => [entry.date, entry.subjectCode]),
      [
        ["2027-06-12", "BAN"],
        ["2027-06-14", "ENG"],
      ],
    );
    assert.deepEqual(
      sheet.students.map((row) => [row.studentId, row.dues.due, row.dues.withheld]),
      [
        ["s1", 500, true],
        ["s4", 200, true],
        ["s2", 0, false],
        // July's bill is after the exam month.
        ["s3", 0, false],
      ],
    );
    assert.deepEqual(sheet.counts, { students: 4, clear: 2, waived: 0, withheld: 2, issued: 0 });
    const sectionB = await service.admitCards("b1", "e1", "sec-B");
    assert.deepEqual(
      sectionB.students.map((row) => row.studentId),
      ["s3"],
    );
    await assert.rejects(
      service.admitCards("b2", "e1", undefined),
      hasCode("EXAM_DUES_EXAM_NOT_FOUND"),
    );
  });

  it("prints cards only for students without dues or with a waiver, keeping numbers", async () => {
    const { service, state, events } = harness();
    await service.waive(
      "b1",
      { kind: "ADMIT_CARD", examId: "e1", studentId: "s4", reason: "Father in hospital" },
      context,
    );
    const first = await service.issueAdmitCards("b1", "e1", {}, context);
    assert.deepEqual(
      first.printed.map((row) => [row.studentId, row.cardNumber, row.dues.waiver?.reason ?? null]),
      [
        ["s4", "MUGDA-AC-27-000001", "Father in hospital"],
        ["s2", "MUGDA-AC-27-000002", null],
        ["s3", "MUGDA-AC-27-000003", null],
      ],
    );
    assert.deepEqual(
      first.skipped.map((row) => [row.studentId, row.dues.due]),
      [["s1", 500]],
    );
    // s1 pays; a reprint keeps the old numbers and adds s1's card.
    state.bills = state.bills.filter((entry) => entry.studentId !== "s1");
    const again = await service.issueAdmitCards("b1", "e1", { studentIds: ["s1", "s2"] }, context);
    assert.deepEqual(
      again.printed.map((row) => [row.studentId, row.cardNumber]),
      [
        ["s1", "MUGDA-AC-27-000004"],
        ["s2", "MUGDA-AC-27-000002"],
      ],
    );
    assert.equal(again.skipped.length, 0);
    const audit = events.find((event) => event.action === "ADMIT_CARDS_ISSUED");
    assert.deepEqual(audit?.afterData?.leftOut, [{ studentNumber: "N-s1", due: 500 }]);
  });

  it("needs a scheduled exam with a dated routine and chosen students", async () => {
    await assert.rejects(
      harness({ exam: exam({ status: "DRAFT" }) }).service.issueAdmitCards("b1", "e1", {}, context),
      hasCode("EXAM_DUES_NOT_SCHEDULED"),
    );
    await assert.rejects(
      harness({ exam: exam({ routine: [] }) }).service.issueAdmitCards("b1", "e1", {}, context),
      hasCode("EXAM_DUES_NO_ROUTINE"),
    );
    await assert.rejects(
      harness().service.issueAdmitCards("b1", "e1", { studentIds: ["s9"] }, context),
      hasCode("EXAM_DUES_NO_STUDENTS"),
    );
  });
});

describe("waivers", () => {
  it("waives only real dues, once, and keeps a withdrawn waiver", async () => {
    const { service, events } = harness();
    const input = {
      kind: "EXAM_RESULT" as const,
      examId: "e1",
      studentId: "s1",
      reason: "Scholarship pending",
    };
    await assert.rejects(
      service.waive("b1", { ...input, studentId: "s2" }, context),
      hasCode("EXAM_DUES_NOTHING_TO_WAIVE"),
    );
    await assert.rejects(
      service.waive("b1", { ...input, studentId: "s9" }, context),
      hasCode("EXAM_DUES_STUDENT_NOT_FOUND"),
    );
    const waiver = await service.waive("b1", input, context);
    assert.equal(waiver.reason, "Scholarship pending");
    await assert.rejects(service.waive("b1", input, context), hasCode("EXAM_DUES_ALREADY_WAIVED"));
    // An admit-card waiver is separate from a result waiver.
    await service.waive("b1", { ...input, kind: "ADMIT_CARD" }, context);
    const withdrawn = await service.withdraw("b1", waiver.id, "Paid nothing after all", context);
    assert.notEqual(withdrawn.withdrawnAt, null);
    await assert.rejects(
      service.withdraw("b1", waiver.id, "Again", context),
      hasCode("EXAM_DUES_WAIVER_WITHDRAWN"),
    );
    await assert.rejects(
      service.withdraw("b2", "w2", "Wrong branch", context),
      hasCode("EXAM_DUES_WAIVER_NOT_FOUND"),
    );
    // Waiving again after a withdrawal is allowed.
    await service.waive("b1", input, context);
    assert.deepEqual(
      events.map((event) => event.action),
      ["EXAM_DUES_WAIVED", "EXAM_DUES_WAIVED", "EXAM_DUES_WAIVER_WITHDRAWN", "EXAM_DUES_WAIVED"],
    );
    assert.deepEqual(
      [events[0]?.afterData?.due, events[0]?.afterData?.upToMonth],
      [500, "2027-06"],
    );
  });

  it("waives an annual result up to the latest exam month of the year", async () => {
    // The final exam is in December, so July's bill counts too.
    const { service } = harness({ firstDays: { e1: "2027-06-12", e3: "2027-12-01" } });
    const waiver = await service.waive(
      "b1",
      { kind: "ANNUAL_RESULT", academicYearId: "y1", studentId: "s3", reason: "Head allowed it" },
      context,
    );
    assert.equal(waiver.academicYearId, "y1");
    await assert.rejects(
      service.waive(
        "b1",
        { kind: "ANNUAL_RESULT", academicYearId: "y9", studentId: "s3", reason: "No year" },
        context,
      ),
      hasCode("EXAM_DUES_YEAR_NOT_FOUND"),
    );
  });
});

describe("withheld results", () => {
  it("marks each tabulation row with its dues and waiver", async () => {
    const { service } = harness();
    await service.waive(
      "b1",
      { kind: "EXAM_RESULT", examId: "e1", studentId: "s4", reason: "Allowed" },
      context,
    );
    const tabulation = {
      exam: { id: "e1" },
      rows: [{ studentId: "s1" }, { studentId: "s2" }, { studentId: "s4" }],
    } as unknown as Parameters<typeof service.withTabulationDues>[1];
    const marked = await service.withTabulationDues("b1", tabulation);
    assert.deepEqual(
      marked.rows.map((row) => [
        row.studentId,
        row.dues?.due,
        row.dues?.withheld,
        row.dues?.waiver?.reason ?? null,
      ]),
      [
        ["s1", 500, true, null],
        ["s2", 0, false, null],
        ["s4", 200, false, "Allowed"],
      ],
    );
  });

  it("counts annual dues up to the latest published exam month", async () => {
    const { service } = harness({ firstDays: { e1: "2027-06-12", e3: "2027-12-01" } });
    const sheet = {
      academicYear: { id: "y1" },
      class: { id: "c5" },
      rows: [{ studentId: "s1" }, { studentId: "s3" }],
    } as unknown as Parameters<typeof service.withAnnualDues>[1];
    const marked = await service.withAnnualDues("b1", sheet);
    assert.deepEqual(
      marked.rows.map((row) => [row.studentId, row.dues?.due, row.dues?.upToMonth]),
      [
        ["s1", 500, "2027-12"],
        ["s3", 400, "2027-12"],
      ],
    );
  });
});

describe("waiver access", () => {
  // Runs the guard with the given role links and returns the error code, or
  // "ok" when it lets the request through.
  const run = async (links: GrantLink[], branchId = "b1") => {
    const response = {
      locals: {
        authenticatedUser: { id: "u1" },
        userGrants: {
          userId: "u1",
          promise: Promise.resolve(grantsFrom(links, new Set(["b1", "b2"]))),
        },
      },
    } as unknown as Response;
    const request = { params: { branchId } } as unknown as Request;
    return new Promise<string>((resolve) => {
      void waiverAccess(request, response, (error?: unknown) =>
        resolve(error ? ((error as { code?: string }).code ?? "error") : "ok"),
      );
    });
  };

  it("lets the head of institution or the branch admin waive, in their branch", async () => {
    assert.equal(await run([{ branchId: "b1", codes: ["results.approve"] }]), "ok");
    assert.equal(await run([{ branchId: "b1", codes: ["fees.approve"] }]), "ok");
    assert.equal(await run([{ branchId: null, codes: ["fees.approve"] }], "b2"), "ok");
    // The branch admin of another branch, or with results.approve only there.
    assert.equal(await run([{ branchId: "b2", codes: ["fees.approve"] }]), "BRANCH_ACCESS_DENIED");
    assert.equal(
      await run([
        { branchId: "b2", codes: ["results.approve"] },
        { branchId: "b1", codes: ["fees.approve"] },
      ]),
      "ok",
    );
    assert.equal(
      await run([{ branchId: "b1", codes: ["fees.create", "exams.update"] }]),
      "PERMISSION_DENIED",
    );
  });
});

describe("exam dues routes", () => {
  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const exam = "/branches/:branchId/exams/:examId";
    const expected: Record<string, string> = {
      [`GET ${exam}/admit-cards`]: "getAdmitCards",
      [`POST ${exam}/admit-cards`]: "issueAdmitCards",
      "POST /branches/:branchId/waivers": "waiveDues",
      "POST /branches/:branchId/waivers/:waiverId/withdraw": "withdrawWaiver",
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
