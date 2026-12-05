import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/student-subjects/student-subject.controller";
import type {
  ChoiceChange,
  ChoosableSubject,
  SectionRef,
  SectionStudent,
  StudentSubjectRepository,
} from "../../../src/modules/student-subjects/student-subject.interface";
import router from "../../../src/modules/student-subjects/student-subject.routes";
import {
  changeFor,
  choiceProblem,
  createStudentSubjectService,
} from "../../../src/modules/student-subjects/student-subject.service";
import { saveSectionSchema } from "../../../src/modules/student-subjects/student-subject.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const branchId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const sectionId = "5a000000-0000-4000-8000-00000000000a";
const context = { actorId: null, requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const section: SectionRef = {
  id: sectionId,
  branchId,
  academicYearId: "y1",
  classId: "c9",
  name: "A",
  className: "Class 9",
};

// Higher Math and Biology can be a main or the 4th subject; Agriculture only 4th.
const subjects: ChoosableSubject[] = [
  { classSubjectId: "cs-hm", subjectId: "hm", name: "Higher Math", code: null, role: "OPTIONAL" },
  { classSubjectId: "cs-bio", subjectId: "bio", name: "Biology", code: null, role: "OPTIONAL" },
  { classSubjectId: "cs-agri", subjectId: "agri", name: "Agriculture", code: null, role: "FOURTH" },
];

const student = (
  id: string,
  roll: string,
  choices: SectionStudent["choices"] = [],
): SectionStudent => ({
  enrollmentId: `e-${id}`,
  studentId: id,
  name: `Student ${roll}`,
  studentNumber: `S-${roll}`,
  rollNumber: roll,
  choices,
});

const createService = (marked: Record<string, string[]> = {}) => {
  const students = [
    student("s10", "10"),
    student("s2", "2", [{ classSubjectId: "cs-hm", role: "FOURTH" }]),
  ];
  const applied: ChoiceChange[][] = [];
  const events: PersistedAuditEvent[] = [];
  const repository: StudentSubjectRepository = {
    findOptions: async () => ({ years: [], sections: [] }),
    findSection: async (id) => (id === sectionId ? section : null),
    findChoosable: async () => subjects,
    findStudents: async () => students,
    findMarked: async () => new Map(Object.entries(marked)),
    apply: async (changes) => {
      applied.push([...changes]);
      for (const change of changes) {
        const index = students.findIndex((entry) => entry.enrollmentId === change.enrollmentId);
        const current = students[index] as SectionStudent;
        const kept = current.choices
          .filter((choice) => !change.remove.includes(choice.classSubjectId))
          .map(
            (choice) =>
              change.update.find((entry) => entry.classSubjectId === choice.classSubjectId) ??
              choice,
          );
        students[index] = { ...current, choices: [...kept, ...change.add] };
      }
    },
  };
  const service = createStudentSubjectService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, applied, events };
};

describe("student subject choices", () => {
  it("checks a student's choices", () => {
    assert.equal(
      choiceProblem(
        [
          { classSubjectId: "cs-bio", role: "OPTIONAL" },
          { classSubjectId: "cs-hm", role: "FOURTH" },
        ],
        subjects,
      ),
      null,
    );
    assert.match(
      choiceProblem([{ classSubjectId: "cs-x", role: "OPTIONAL" }], subjects) ?? "",
      /not an optional/,
    );
    assert.match(
      choiceProblem(
        [
          { classSubjectId: "cs-hm", role: "OPTIONAL" },
          { classSubjectId: "cs-hm", role: "FOURTH" },
        ],
        subjects,
      ) ?? "",
      /twice/,
    );
    assert.match(
      choiceProblem([{ classSubjectId: "cs-agri", role: "OPTIONAL" }], subjects) ?? "",
      /only be taken as the 4th/,
    );
    assert.match(
      choiceProblem(
        [
          { classSubjectId: "cs-hm", role: "FOURTH" },
          { classSubjectId: "cs-agri", role: "FOURTH" },
        ],
        subjects,
      ) ?? "",
      /only one 4th/,
    );
  });

  it("works out what to add, change and remove", () => {
    const change = changeFor(
      student("s", "1", [
        { classSubjectId: "cs-hm", role: "FOURTH" },
        { classSubjectId: "cs-bio", role: "OPTIONAL" },
      ]),
      [
        { classSubjectId: "cs-hm", role: "OPTIONAL" },
        { classSubjectId: "cs-agri", role: "FOURTH" },
      ],
    );
    assert.deepEqual(change.add, [{ classSubjectId: "cs-agri", role: "FOURTH" }]);
    assert.deepEqual(change.update, [{ classSubjectId: "cs-hm", role: "OPTIONAL" }]);
    assert.deepEqual(change.remove, ["cs-bio"]);
  });

  it("lists a section in roll order with marked subjects", async () => {
    const { service } = createService({ s2: ["cs-hm"] });
    const result = await service.getSection(branchId, sectionId);
    assert.deepEqual(
      result.students.map((entry) => [entry.studentId, entry.markedClassSubjectIds]),
      [
        ["s2", ["cs-hm"]],
        ["s10", []],
      ],
    );
    assert.equal(result.subjects.length, 3);
    await assert.rejects(
      service.getSection("other", sectionId),
      hasCode("STUDENT_SUBJECT_SECTION_NOT_FOUND"),
    );
  });

  it("saves only the changes and audits them", async () => {
    const { service, applied, events } = createService();
    const result = await service.saveSection(
      branchId,
      sectionId,
      [
        { enrollmentId: "e-s10", choices: [{ classSubjectId: "cs-agri", role: "FOURTH" }] },
        { enrollmentId: "e-s2", choices: [{ classSubjectId: "cs-hm", role: "FOURTH" }] },
      ],
      context,
    );
    assert.equal(applied.length, 1);
    assert.deepEqual(
      applied[0]?.map((change) => change.enrollmentId),
      ["e-s10"],
    );
    assert.deepEqual(result.students.find((entry) => entry.studentId === "s10")?.choices, [
      { classSubjectId: "cs-agri", role: "FOURTH" },
    ]);
    assert.equal(events[0]?.action, "STUDENT_SUBJECTS_SAVED");
    assert.equal(events[0]?.module, "students");

    await service.saveSection(
      branchId,
      sectionId,
      [{ enrollmentId: "e-s2", choices: [{ classSubjectId: "cs-hm", role: "FOURTH" }] }],
      context,
    );
    assert.equal(applied.length, 1, "no change, nothing saved");
  });

  it("refuses bad choices, unknown students and removing a marked subject", async () => {
    const { service, applied } = createService({ s2: ["cs-hm"] });
    await assert.rejects(
      service.saveSection(
        branchId,
        sectionId,
        [{ enrollmentId: "e-s10", choices: [{ classSubjectId: "cs-agri", role: "OPTIONAL" }] }],
        context,
      ),
      hasCode("STUDENT_SUBJECT_INVALID"),
    );
    await assert.rejects(
      service.saveSection(branchId, sectionId, [{ enrollmentId: "e-x", choices: [] }], context),
      hasCode("STUDENT_SUBJECT_INVALID"),
    );
    await assert.rejects(
      service.saveSection(branchId, sectionId, [{ enrollmentId: "e-s2", choices: [] }], context),
      (error: { message?: string }) => /already has marks in Higher Math/.test(error.message ?? ""),
    );
    // Changing the role of a marked subject is allowed.
    await service.saveSection(
      branchId,
      sectionId,
      [{ enrollmentId: "e-s2", choices: [{ classSubjectId: "cs-hm", role: "OPTIONAL" }] }],
      context,
    );
    assert.equal(applied.length, 1);
  });

  it("validates the body", () => {
    const id = "0b9c1f4e-7a3d-4e8b-9c11-2f6a8d4b5e01";
    const parse = (students: unknown) => saveSectionSchema.body.safeParse({ students });
    assert.equal(
      parse([{ enrollmentId: id, choices: [{ classSubjectId: id, role: "FOURTH" }] }]).success,
      true,
    );
    assert.equal(
      parse([{ enrollmentId: id, choices: [{ classSubjectId: id, role: "COMPULSORY" }] }]).success,
      false,
    );
    assert.equal(
      parse([
        { enrollmentId: id, choices: [] },
        { enrollmentId: id, choices: [] },
      ]).success,
      false,
    );
  });
});

describe("student subject routes", () => {
  it("wire each route to its own controller handler, last", () => {
    const expected: Record<string, string> = {
      "GET /branches/:branchId/options": "getStudentSubjectOptions",
      "GET /branches/:branchId/sections/:sectionId": "getSectionSubjects",
      "PUT /branches/:branchId/sections/:sectionId": "saveSectionSubjects",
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
      assert.equal(handlers.get(layer.route.stack.at(-1)?.handle), expected[key]);
    }
    assert.deepEqual(seen.sort(), Object.keys(expected).sort());
  });
});
