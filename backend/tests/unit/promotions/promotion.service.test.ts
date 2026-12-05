import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/promotions/promotion.controller";
import type {
  AnnualRow,
  ClassRow,
  ExecuteInput,
  PromotionRepository,
  SourceStudent,
  UndoRow,
  YearRow,
} from "../../../src/modules/promotions/promotion.interface";
import router from "../../../src/modules/promotions/promotion.routes";
import {
  assignRolls,
  createPromotionService,
  nextClassOf,
} from "../../../src/modules/promotions/promotion.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: "admin", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const year = (
  id: string,
  start: string,
  end: string,
  overrides: Partial<YearRow> = {},
): YearRow => ({
  id,
  branchId: "b1",
  name: id,
  startDate: d(start),
  endDate: d(end),
  status: "ACTIVE",
  ...overrides,
});

const klass = (id: string, order: number, overrides: Partial<ClassRow> = {}): ClassRow => ({
  id,
  name: `Class ${id}`,
  displayOrder: order,
  nextClassId: null,
  status: "ACTIVE",
  ...overrides,
});

const student = (
  id: string,
  classId: string,
  section: string | null,
  roll: string | null,
  overrides: Partial<SourceStudent> = {},
): SourceStudent => ({
  enrollmentId: `e-${id}`,
  studentId: id,
  classId,
  name: `Student ${id}`,
  studentNumber: `N-${id}`,
  studentStatus: "ACTIVE",
  enrollmentStatus: "ACTIVE",
  sectionId: section ? `${classId}-${section}` : null,
  sectionName: section,
  rollNumber: roll,
  groupStreamId: null,
  ...overrides,
});

const annual = (
  id: string,
  classId: string,
  outcome: AnnualRow["outcome"],
  gpa: number,
  total: number,
  published = true,
): AnnualRow => ({ studentId: id, classId, outcome, gpa, totalMarks: total, published });

describe("promotion helpers", () => {
  it("finds the next class by its setting, then by display order", () => {
    const classes = [
      klass("5", 5),
      klass("6", 6),
      klass("7", 7, { status: "INACTIVE" }),
      klass("8", 8),
    ];
    assert.deepEqual(
      [nextClassOf(klass("5", 5), classes).target?.id, nextClassOf(klass("5", 5), classes).source],
      ["6", "DISPLAY_ORDER"],
    );
    // An inactive class is passed over.
    assert.equal(nextClassOf(klass("6", 6), classes).target?.id, "8");
    assert.deepEqual(
      [
        nextClassOf(klass("5", 5, { nextClassId: "8" }), classes).target?.id,
        nextClassOf(klass("5", 5, { nextClassId: "8" }), classes).source,
      ],
      ["8", "NEXT_CLASS"],
    );
    assert.deepEqual(nextClassOf(klass("8", 8), classes), { target: null, source: "LAST_CLASS" });
  });

  it("gives rolls in order, skipping rolls already used", () => {
    const move = (studentId: string, order: number, section: string | null = "A") => ({
      enrollmentId: `e-${studentId}`,
      studentId,
      action: "PROMOTE" as const,
      targetClassId: "6",
      sectionName: section,
      groupStreamId: null,
      order,
    });
    const rolls = assignRolls(
      [move("x", 2), move("y", 0), move("z", 1), move("w", 3, "B"), move("v", 4, null)],
      new Map([["6:a", new Set(["1", "3"])]]),
    );
    assert.deepEqual(Object.fromEntries(rolls), { y: "2", z: "4", x: "5", w: "1", v: null });
  });
});

type Data = {
  from?: YearRow;
  to?: YearRow;
  classes?: ClassRow[];
  students?: SourceStudent[];
  annual?: AnnualRow[];
  approvals?: string[];
  usedRolls?: { classId: string; sectionName: string; rollNumber: string }[];
  undoRows?: UndoRow[];
  used?: string[];
};

const harness = (data: Data = {}) => {
  const executed: ExecuteInput[] = [];
  const undone: UndoRow[][] = [];
  const events: PersistedAuditEvent[] = [];
  const from = data.from ?? year("y26", "2026-01-01", "2026-12-31");
  const to = data.to ?? year("y27", "2027-01-01", "2027-12-31");
  const repository: PromotionRepository = {
    findYear: async (id) => [from, to].find((entry) => entry.id === id) ?? null,
    findClasses: async () => data.classes ?? [klass("5", 5), klass("6", 6), klass("10", 10)],
    findSourceStudents: async (_year, classId) =>
      (data.students ?? []).filter((entry) => !classId || entry.classId === classId),
    findAnnual: async (_year, classId) =>
      (data.annual ?? []).filter((entry) => !classId || entry.classId === classId),
    findApprovals: async () => data.approvals ?? [],
    findTargetEnrollments: async () => [],
    findSections: async () => [
      {
        id: "5-A",
        classId: "5",
        academicYearId: from.id,
        name: "A",
        code: "A",
        capacity: 40,
        shiftId: null,
        mediumId: null,
      },
    ],
    findUsedRolls: async () => data.usedRolls ?? [],
    execute: async (input) => {
      executed.push(input);
      return input.moves.length;
    },
    findUndoRows: async () => data.undoRows ?? [],
    findUsed: async () => data.used ?? [],
    undo: async (rows) => void undone.push([...rows]),
  };
  const service = createPromotionService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, executed, undone, events };
};

const years = { fromYearId: "y26", toYearId: "y27" };

const classFive: Data = {
  students: [
    student("a", "5", "A", "1"),
    student("b", "5", "A", "2"),
    student("c", "5", "B", "1"),
    student("d", "5", "A", "3"),
    student("e", "5", "A", "4", { studentStatus: "LEFT" }),
    student("f", "5", "A", "5", { enrollmentStatus: "TRANSFER_PENDING" }),
    student("g", "5", "A", "6"),
  ],
  annual: [
    annual("a", "5", "PASSED", 4.5, 800),
    annual("b", "5", "PASSED", 5, 900),
    annual("c", "5", "FAILED", 2, 500),
    annual("d", "5", "FAILED", 1.5, 400),
    annual("e", "5", "PASSED", 4, 700),
  ],
  approvals: ["c"],
};

describe("promotion plan", () => {
  it("follows the annual result, numbers rolls by merit and skips who cannot move", async () => {
    const { service } = harness({
      ...classFive,
      usedRolls: [{ classId: "6", sectionName: "A", rollNumber: "1" }],
    });
    const plan = await service.preview("b1", { ...years, classId: "5" });
    assert.equal(plan.annual, "PUBLISHED");
    assert.deepEqual(plan.target, { id: "6", name: "Class 6" });
    assert.deepEqual(
      plan.rows.map((row) => [
        row.studentId,
        row.promotion,
        row.action,
        row.to?.className ?? null,
        row.to?.sectionName ?? null,
        row.to?.rollNumber ?? null,
      ]),
      [
        ["a", "PROMOTED", "PROMOTE", "Class 6", "A", "3"],
        ["b", "PROMOTED", "PROMOTE", "Class 6", "A", "2"],
        ["d", "NOT_PROMOTED", "REPEAT", "Class 5", "A", "1"],
        ["e", "PROMOTED", "SKIP", null, null, null],
        ["f", null, "SKIP", null, null, null],
        // No annual result row: a choice is needed.
        ["g", null, null, null, null, null],
        ["c", "PROMOTED_ON_APPROVAL", "PROMOTE", "Class 6", "B", "1"],
      ],
    );
    assert.deepEqual(plan.counts, {
      students: 7,
      promote: 3,
      repeat: 1,
      graduate: 0,
      skip: 2,
      undecided: 1,
      done: 0,
    });
  });

  it("refuses to run until every student has a decision, then saves the moves", async () => {
    const { service, executed, events } = harness(classFive);
    await assert.rejects(
      service.run("b1", { ...years, classId: "5" }, context),
      (error: unknown) =>
        hasCode("PROMOTION_DECISION_NEEDED")(error) &&
        JSON.stringify((error as { details?: unknown }).details) === JSON.stringify(["Student g"]),
    );
    await service.run(
      "b1",
      { ...years, classId: "5", decisions: [{ studentId: "g", action: "REPEAT" }] },
      context,
    );
    const input = executed[0];
    assert.deepEqual(
      input?.moves.map((move) => [move.studentId, move.action, move.targetClassId]).sort(),
      [
        ["a", "PROMOTE", "6"],
        ["b", "PROMOTE", "6"],
        ["c", "PROMOTE", "6"],
        ["d", "REPEAT", "5"],
        ["g", "REPEAT", "5"],
      ],
    );
    assert.equal(input?.nextClassId, undefined);
    assert.deepEqual(
      input?.sourceSections.map((row) => row.name),
      ["A"],
    );
    const audit = events[0];
    assert.equal(audit?.action, "STUDENTS_PROMOTED");
    const counts = audit?.afterData?.counts as { promote: number } | undefined;
    assert.equal(counts?.promote, 3);
  });

  it("promotes a class without an annual result only with a reason, and graduates the last class", async () => {
    const data: Data = { students: [student("x", "10", "A", "1"), student("y", "10", "A", "2")] };
    const { service, executed } = harness(data);
    const plan = await service.preview("b1", { ...years, classId: "10" });
    assert.deepEqual([plan.annual, plan.target, plan.counts.undecided], ["NONE", null, 2]);
    await service.run(
      "b1",
      { ...years, classId: "10", promoteAllReason: "Final class of the year" },
      context,
    );
    assert.deepEqual(
      executed[0]?.moves.map((move) => [move.studentId, move.action, move.targetClassId]),
      [
        ["x", "GRADUATE", null],
        ["y", "GRADUATE", null],
      ],
    );
  });

  it("saves a chosen next class and refuses a bad one", async () => {
    const { service, executed } = harness({
      students: [student("x", "5", "A", "1")],
      annual: [annual("x", "5", "PASSED", 5, 900)],
    });
    await assert.rejects(
      service.run("b1", { ...years, classId: "5", targetClassId: "5" }, context),
      hasCode("PROMOTION_INVALID"),
    );
    await service.run("b1", { ...years, classId: "5", targetClassId: "10" }, context);
    assert.deepEqual(
      [executed[0]?.nextClassId, executed[0]?.moves[0]?.targetClassId],
      ["10", "10"],
    );
  });

  it("will not run on a draft annual result or with nothing to do", async () => {
    await assert.rejects(
      harness({
        students: [student("x", "5", "A", "1")],
        annual: [annual("x", "5", "PASSED", 5, 900, false)],
      }).service.run("b1", { ...years, classId: "5" }, context),
      hasCode("PROMOTION_ANNUAL_NOT_PUBLISHED"),
    );
    await assert.rejects(
      harness({
        students: [student("x", "5", "A", "1", { enrollmentStatus: "PROMOTED" })],
      }).service.run("b1", { ...years, classId: "5" }, context),
      hasCode("PROMOTION_NOTHING_TO_DO"),
    );
  });

  it("checks the two years", async () => {
    await assert.rejects(
      harness({ to: year("y27", "2026-12-01", "2027-11-30") }).service.plan("b1", years),
      hasCode("PROMOTION_YEARS_INVALID"),
    );
    await assert.rejects(
      harness({ to: year("y27", "2027-01-01", "2027-12-31", { branchId: "b2" }) }).service.plan(
        "b1",
        years,
      ),
      hasCode("PROMOTION_YEAR_NOT_FOUND"),
    );
    const plan = await harness(classFive).service.plan("b1", years);
    assert.deepEqual(
      plan.classes.map((entry) => entry.class.id),
      ["5"],
    );
  });
});

describe("undoing a promotion", () => {
  const rows: UndoRow[] = [
    {
      studentId: "a",
      name: "Student a",
      oldEnrollmentId: "e-a",
      newEnrollmentId: "n-a",
      graduated: false,
    },
    {
      studentId: "z",
      name: "Student z",
      oldEnrollmentId: "e-z",
      newEnrollmentId: null,
      graduated: true,
    },
  ];

  it("undoes while nobody has data in next year, and refuses otherwise", async () => {
    const blocked = harness({ undoRows: rows, used: ["Student a"] });
    await assert.rejects(
      blocked.service.undo("b1", { ...years, classId: "5", reason: "Wrong year" }, context),
      hasCode("PROMOTION_IN_USE"),
    );
    assert.equal(blocked.undone.length, 0);
    const { service, undone, events } = harness({ undoRows: rows });
    await service.undo("b1", { ...years, classId: "5", reason: "Wrong year" }, context);
    assert.deepEqual(
      undone[0]?.map((row) => row.studentId),
      ["a", "z"],
    );
    assert.deepEqual(
      [events[0]?.action, events[0]?.afterData?.graduatesRestored],
      ["PROMOTION_UNDONE", 1],
    );
    await assert.rejects(
      harness().service.undo("b1", { ...years, classId: "5", reason: "Nothing" }, context),
      hasCode("PROMOTION_NOTHING_TO_UNDO"),
    );
  });
});

describe("promotion routes", () => {
  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const base = "/branches/:branchId";
    const expected: Record<string, string> = {
      [`GET ${base}/plan`]: "getPromotionPlan",
      [`POST ${base}/preview`]: "previewPromotion",
      [`POST ${base}/run`]: "runPromotion",
      [`POST ${base}/undo`]: "undoPromotion",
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
