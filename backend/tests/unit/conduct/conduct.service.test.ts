import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/conduct/conduct.controller";
import type {
  ConductRepository,
  ConductRow,
  ConductSection,
  ConductSemester,
  ConductStudent,
  ConductWrite,
} from "../../../src/modules/conduct/conduct.interface";
import router from "../../../src/modules/conduct/conduct.routes";
import { createConductService, planSave } from "../../../src/modules/conduct/conduct.service";
import { saveSheetSchema } from "../../../src/modules/conduct/conduct.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const branchId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const semesterId = "5e000000-0000-4000-8000-000000000001";
const sectionA = "5a000000-0000-4000-8000-00000000000a";
const sectionB = "5a000000-0000-4000-8000-00000000000b";
const classTeacher = "u-class-teacher";
const otherTeacher = "u-other";
const controllerUser = "u-exam-controller";
const context = { actorId: null, requestId: "r1", ipAddress: null, userAgent: null };
const key = { semesterId, sectionId: sectionA };

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const semester: ConductSemester = {
  id: semesterId,
  branchId,
  academicYearId: "y1",
  name: "1st Semester",
};

const sections: ConductSection[] = [
  {
    id: sectionB,
    name: "B",
    classId: "c9",
    className: "Class 9",
    classOrder: 9,
    classTeacherUserId: otherTeacher,
    classTeacherName: "Other",
  },
  {
    id: sectionA,
    name: "A",
    classId: "c6",
    className: "Class 6",
    classOrder: 6,
    classTeacherUserId: classTeacher,
    classTeacherName: "Rahim",
  },
];

const student = (studentId: string, sectionId: string, rollNumber: string): ConductStudent => ({
  studentId,
  sectionId,
  name: `Student ${studentId}`,
  studentNumber: `N-${studentId}`,
  rollNumber,
});

const roster: ConductStudent[] = [
  student("s10", sectionA, "10"),
  student("s2", sectionA, "2"),
  student("s3", sectionB, "1"),
];

const grants: Record<string, string[]> = {
  [classTeacher]: ["marks.read", "marks.approve"],
  [otherTeacher]: ["marks.read", "marks.approve"],
  [controllerUser]: ["marks.read", "marks.update"],
};

const harness = (initial: ConductRow[] = [], frozenClasses: readonly string[] = []) => {
  let rows = [...initial];
  const saves: {
    writes: readonly ConductWrite[];
    removeIds: readonly string[];
    actorId: string;
  }[] = [];
  const events: PersistedAuditEvent[] = [];
  const repository: ConductRepository = {
    findSemester: async (id) => (id === semesterId ? semester : null),
    publishedClassIds: async () => new Set(frozenClasses),
    findSections: async () => sections,
    findRoster: async (_semester, sectionId) =>
      roster.filter((entry) => !sectionId || entry.sectionId === sectionId),
    findGrades: async (_id, studentIds) =>
      rows.filter((row) => !studentIds || studentIds.includes(row.studentId)),
    saveGrades: async (_semester, sectionId, writes, removeIds, actorId) => {
      saves.push({ writes, removeIds, actorId });
      rows = rows.filter((row) => !removeIds.includes(row.id));
      for (const write of writes) {
        const next: ConductRow = {
          id: write.id,
          studentId: write.studentId,
          sectionId,
          grade: write.grade,
          remarks: write.remarks,
          enteredByName: actorId,
          updatedAt: new Date("2027-06-03T10:00:00.000Z"),
        };
        rows = write.isNew
          ? [...rows, next]
          : rows.map((row) => (row.id === write.id ? next : row));
      }
    },
  };
  const service = createConductService({
    repository,
    access: {
      scopeFor: async () => ({ kind: "all", branchIds: [] }),
      permissionsAt: async (actorId) => new Set(grants[actorId] ?? []),
    },
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, saves, events, rows: () => rows };
};

const existing = (
  studentId: string,
  grade: ConductRow["grade"],
  remarks: string | null = null,
): ConductRow => ({
  id: `g-${studentId}`,
  studentId,
  sectionId: sectionA,
  grade,
  remarks,
  enteredByName: "Rahim",
  updatedAt: new Date("2027-05-01T00:00:00.000Z"),
});

describe("conduct save plan", () => {
  it("creates, updates, removes and skips unchanged rows", () => {
    const students = roster.filter((entry) => entry.sectionId === sectionA);
    const plan = planSave(
      students,
      [existing("s2", "B", "Quiet"), existing("s10", "A")],
      [
        { studentId: "s2", grade: "B" }, // unchanged, remark kept
        { studentId: "s10", grade: null }, // removed
      ],
      () => "new-id",
    );
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.writes, []);
    assert.deepEqual(plan.removeIds, ["g-s10"]);
    assert.deepEqual(plan.changes, [{ studentNumber: "N-s10", before: "A", after: null }]);

    const second = planSave(
      students,
      [existing("s2", "B")],
      [
        { studentId: "s2", grade: "A", remarks: "  Helpful  " },
        { studentId: "s10", grade: "C" },
      ],
      () => "new-id",
    );
    assert.deepEqual(second.writes, [
      { id: "g-s2", studentId: "s2", isNew: false, grade: "A", remarks: "Helpful" },
      { id: "new-id", studentId: "s10", isNew: true, grade: "C", remarks: null },
    ]);
  });

  it("refuses students outside the section and a remark without a grade", () => {
    const students = roster.filter((entry) => entry.sectionId === sectionA);
    const plan = planSave(
      students,
      [],
      [
        { studentId: "s3", grade: "A" },
        { studentId: "s2", grade: null, remarks: "Needs care" },
      ],
    );
    assert.deepEqual(
      plan.problems.map((problem) => problem.studentId),
      ["s3", "s2"],
    );
  });
});

describe("conduct service", () => {
  it("lists sections in class order with counts and who may edit", async () => {
    const { service } = harness([existing("s2", "A")]);
    const overview = await service.overview(classTeacher, branchId, semesterId);
    assert.deepEqual(
      overview.sections.map((entry) => [
        entry.class.name,
        entry.section.name,
        entry.graded,
        entry.students,
        entry.canEdit,
      ]),
      [
        ["Class 6", "A", 1, 2, true],
        ["Class 9", "B", 0, 1, false],
      ],
    );
    const asController = await service.overview(controllerUser, branchId, semesterId);
    assert.ok(asController.sections.every((entry) => entry.canEdit));
  });

  it("shows the sheet in roll order and saves the class teacher's grades with an audit", async () => {
    const { service, saves, events } = harness();
    const before = await service.getSheet(classTeacher, branchId, key);
    assert.deepEqual(
      before.rows.map((row) => row.studentId),
      ["s2", "s10"],
    );
    const after = await service.saveSheet(
      classTeacher,
      branchId,
      key,
      [
        { studentId: "s2", grade: "A", remarks: "Very polite" },
        { studentId: "s10", grade: "B" },
      ],
      context,
    );
    assert.equal(after.graded, 2);
    assert.deepEqual(
      after.rows.map((row) => [row.grade, row.remarks]),
      [
        ["A", "Very polite"],
        ["B", null],
      ],
    );
    assert.equal(saves.length, 1);
    assert.equal(events[0]?.action, "CONDUCT_SAVED");
    assert.equal(events[0]?.entityType, "Semester");
    assert.equal((events[0]?.afterData as { saved?: number } | undefined)?.saved, 2);

    // Saving the same grades again writes nothing.
    await service.saveSheet(
      classTeacher,
      branchId,
      key,
      [{ studentId: "s2", grade: "A" }],
      context,
    );
    assert.equal(saves.length, 1);
    assert.equal(events.length, 1);
  });

  it("refuses other teachers, other branches and unknown sections", async () => {
    const { service } = harness();
    await assert.rejects(
      service.saveSheet(otherTeacher, branchId, key, [{ studentId: "s2", grade: "A" }], context),
      hasCode("CONDUCT_NOT_CLASS_TEACHER"),
    );
    await assert.rejects(
      service.getSheet(classTeacher, "b0000000-0000-4000-8000-000000000000", key),
      hasCode("CONDUCT_SEMESTER_NOT_FOUND"),
    );
    await assert.rejects(
      service.getSheet(classTeacher, branchId, {
        semesterId,
        sectionId: "5a000000-0000-4000-8000-0000000000ff",
      }),
      hasCode("CONDUCT_SECTION_NOT_FOUND"),
    );
    await assert.rejects(
      service.saveSheet(classTeacher, branchId, key, [{ studentId: "s3", grade: "A" }], context),
      hasCode("CONDUCT_INVALID"),
    );
  });

  it("freezes grades once the annual result of the class is published", async () => {
    const { service, saves } = harness([], ["c6"]);
    const sheet = await service.getSheet(classTeacher, branchId, key);
    assert.match(sheet.closedReason ?? "", /annual result/);
    await assert.rejects(
      service.saveSheet(classTeacher, branchId, key, [{ studentId: "s2", grade: "A" }], context),
      hasCode("CONDUCT_CLOSED"),
    );
    assert.equal(saves.length, 0);
  });

  it("lets marks.update change any section", async () => {
    const { service, rows } = harness([existing("s2", "A")]);
    await service.saveSheet(
      controllerUser,
      branchId,
      key,
      [{ studentId: "s2", grade: "D" }],
      context,
    );
    assert.equal(rows()[0]?.grade, "D");
  });
});

describe("conduct validation and routes", () => {
  it("accepts only A to D or null, once per student", () => {
    const params = { branchId, semesterId, sectionId: sectionA };
    const ok = { studentId: "5b000000-0000-4000-8000-000000000001", grade: "A" };
    assert.ok(saveSheetSchema.body.safeParse({ entries: [ok] }).success);
    assert.ok(saveSheetSchema.body.safeParse({ entries: [{ ...ok, grade: null }] }).success);
    assert.ok(!saveSheetSchema.body.safeParse({ entries: [{ ...ok, grade: "E" }] }).success);
    assert.ok(!saveSheetSchema.body.safeParse({ entries: [ok, ok] }).success);
    assert.ok(saveSheetSchema.params.safeParse(params).success);
  });

  it("wires every route to exactly its own controller handler, last", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const base = "/branches/:branchId/semesters/:semesterId/sections";
    const expected: Record<string, string> = {
      [`GET ${base}`]: "getConductOverview",
      [`GET ${base}/:sectionId`]: "getConductSheet",
      [`PUT ${base}/:sectionId`]: "saveConductSheet",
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
