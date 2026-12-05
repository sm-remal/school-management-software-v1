import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  AnnualSheet,
  AnnualSheetRow,
} from "../../../src/modules/annual-results/annual-result.interface";
import * as controller from "../../../src/modules/report-cards/report-card.controller";
import type { ReportCardRepository } from "../../../src/modules/report-cards/report-card.interface";
import router from "../../../src/modules/report-cards/report-card.routes";
import { createReportCardService } from "../../../src/modules/report-cards/report-card.service";

const key = { academicYearId: "y1", classId: "c9" };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const row = (id: string, section: "A" | "B", overrides: Partial<AnnualSheetRow> = {}) =>
  ({
    studentId: id,
    name: `Student ${id}`,
    studentNumber: `N-${id}`,
    rollNumber: id,
    section: { id: `s${section}`, name: section },
    subjects: [
      {
        subjectId: "ban",
        isFourth: false,
        terms: [
          { percent: 80, absent: false },
          { percent: 70, absent: false },
          { percent: 90, absent: false },
        ],
        weightedMarks: 82.5,
        grade: "A+",
        gradePoint: 5,
        failed: false,
      },
    ],
    totalMarks: 82.5,
    gpa: 5,
    grade: "A+",
    outcome: "PASSED",
    classRank: 1,
    sectionRank: 1,
    attendancePercent: 95,
    attendanceMarks: 5,
    conduct: ["A", null, "B"],
    promotion: { status: "PROMOTED", decision: null },
    ...overrides,
  }) satisfies AnnualSheetRow;

const sheet = (status: AnnualSheet["status"] = "PUBLISHED"): AnnualSheet => ({
  header: { organizationName: "Org", branchName: "Mugda", branchAddress: "Dhaka" },
  class: { id: "c9", name: "Class 9" },
  academicYear: { id: "y1", name: "2027" },
  terms: [
    {
      semesterId: "sem1",
      semesterName: "1st",
      weight: 25,
      exam: { id: "e1", name: "F1", status: "PUBLISHED" },
    },
    {
      semesterId: "sem2",
      semesterName: "2nd",
      weight: 25,
      exam: { id: "e2", name: "F2", status: "PUBLISHED" },
    },
    {
      semesterId: "sem3",
      semesterName: "Final",
      weight: 50,
      exam: { id: "e3", name: "F3", status: "PUBLISHED" },
    },
  ],
  problems: [],
  status,
  upToDate: true,
  calculatedAt: "2027-12-20T10:00:00.000Z",
  publishedAt: status === "PUBLISHED" ? "2027-12-21T10:00:00.000Z" : null,
  scaleName: "Board",
  subjects: [{ id: "ban", name: "Bangla", code: "101" }],
  summary: { students: 3, passed: 2, failed: 1, absent: 0, promoted: 2, notPromoted: 1 },
  rows: [
    row("1", "A"),
    row("2", "A", {
      outcome: "FAILED",
      classRank: null,
      sectionRank: null,
      promotion: { status: "NOT_PROMOTED", decision: null },
    }),
    row("3", "B", { classRank: 2 }),
  ],
});

const harness = (status: AnnualSheet["status"] = "PUBLISHED") => {
  const asked: string[][] = [];
  const repository: ReportCardRepository = {
    findStudentDetails: async (ids) => {
      asked.push([...ids]);
      return ids.map((id) => ({
        studentId: id,
        fatherName: `Father ${id}`,
        motherName: id === "1" ? "Mother 1" : null,
        dateOfBirth: new Date("2012-05-01T00:00:00.000Z"),
      }));
    },
    findClassTeachers: async () => [
      { sectionId: "sA", name: "Teacher A" },
      { sectionId: "sB", name: null },
    ],
    findConductRemarks: async () => [
      { studentId: "1", semesterId: "sem3", remarks: "Very polite" },
    ],
    findBranchContact: async () => ({ phone: "01700000000", email: null }),
    findScaleBands: async () => [
      { grade: "F", minPercent: 0, maxPercent: 32.99, gradePoint: 0 },
      { grade: "A+", minPercent: 80, maxPercent: 100, gradePoint: 5 },
    ],
  };
  const service = createReportCardService({
    repository,
    sheetOf: async () => sheet(status),
  });
  return { service, asked };
};

describe("report card service", () => {
  it("gives cards only for a published annual result", async () => {
    const { service } = harness("DRAFT");
    await assert.rejects(
      service.getReportCards("b1", key, {}),
      hasCode("REPORT_CARD_NOT_PUBLISHED"),
    );
  });

  it("builds the cards of a section with parents, teacher, remarks and the scale", async () => {
    const { service, asked } = harness();
    const result = await service.getReportCards("b1", key, { sectionId: "sA" });
    assert.deepEqual(asked, [["1", "2"]]);
    assert.equal(result.header.phone, "01700000000");
    assert.deepEqual(
      result.bands.map((band) => band.grade),
      ["A+", "F"],
    );
    assert.deepEqual(
      result.terms.map((term) => [term.semesterName, term.weight, term.examName]),
      [
        ["1st", 25, "F1"],
        ["2nd", 25, "F2"],
        ["Final", 50, "F3"],
      ],
    );
    assert.equal(result.cards.length, 2);
    const first = result.cards[0];
    assert.deepEqual(first?.section, { id: "sA", name: "A", classTeacherName: "Teacher A" });
    assert.deepEqual([first?.fatherName, first?.motherName], ["Father 1", "Mother 1"]);
    assert.equal(first?.dateOfBirth, "2012-05-01");
    // Merit positions are out of the whole class and the whole section.
    assert.deepEqual([first?.classStudents, first?.sectionStudents], [3, 2]);
    assert.deepEqual(first?.conduct, [
      { grade: "A", remarks: null },
      { grade: null, remarks: null },
      { grade: "B", remarks: "Very polite" },
    ]);
    assert.equal(result.cards[1]?.promotion.status, "NOT_PROMOTED");
  });

  it("gives one student's card, and refuses a student who is not there", async () => {
    const { service } = harness();
    const one = await service.getReportCards("b1", key, { studentId: "3" });
    assert.deepEqual(
      one.cards.map((card) => [card.studentId, card.section?.classTeacherName]),
      [["3", null]],
    );
    await assert.rejects(
      service.getReportCards("b1", key, { studentId: "3", sectionId: "sA" }),
      hasCode("REPORT_CARD_STUDENT_NOT_FOUND"),
    );
  });

  it("gives no card to a student whose result is withheld for unpaid fees", async () => {
    const dues = (due: number, waived: boolean) => ({
      due,
      upToMonth: "2027-12",
      waiver: waived
        ? { id: "w1", reason: "Allowed", byName: "Head", at: "2027-12-20T00:00:00.000Z" }
        : null,
      withheld: due > 0 && !waived,
    });
    const withDues = sheet();
    const service = createReportCardService({
      repository: {
        findStudentDetails: async () => [],
        findClassTeachers: async () => [],
        findConductRemarks: async () => [],
        findBranchContact: async () => ({ phone: null, email: null }),
        findScaleBands: async () => [],
      },
      sheetOf: async () => ({
        ...withDues,
        rows: withDues.rows.map((entry, index) => ({
          ...entry,
          dues: [dues(0, false), dues(700, false), dues(300, true)][index] ?? null,
        })),
      }),
    });
    const result = await service.getReportCards("b1", key, {});
    assert.deepEqual(
      result.cards.map((card) => card.studentId),
      ["1", "3"],
    );
    assert.deepEqual(result.withheld, [
      { studentId: "2", name: "Student 2", studentNumber: "N-2", rollNumber: "2", due: 700 },
    ]);
    // Positions are still out of the whole class.
    assert.equal(result.cards[0]?.classStudents, 3);
  });

  it("wires the route to its controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const routes = (router as unknown as { stack: Layer[] }).stack.flatMap((layer) =>
      layer.route ? [layer.route] : [],
    );
    assert.equal(routes.length, 1);
    assert.equal(routes[0]?.path, "/branches/:branchId/years/:academicYearId/classes/:classId");
    assert.ok(routes[0]?.methods.get);
    assert.ok(routes[0]?.stack.some((entry) => entry.handle === controller.getReportCards));
  });
});
