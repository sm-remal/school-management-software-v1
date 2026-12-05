import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  GradeBandInput,
  GradingScaleRepository,
  GradingScaleRow,
} from "../../../src/modules/exams/exam.interface";
import { createGradingScaleSchema } from "../../../src/modules/exams/exam.validation";
import {
  bandProblem,
  createGradingScaleService,
  gradeFor,
  scaleForDate,
  withMaxPercent,
} from "../../../src/modules/exams/grading-scale.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const context = { actorId: null, requestId: "r1", ipAddress: null, userAgent: null };
const d = (value: string) => new Date(`${value}T00:00:00.000Z`);

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const board: GradeBandInput[] = [
  { grade: "A+", minPercent: 80, gradePoint: 5 },
  { grade: "A", minPercent: 70, gradePoint: 4 },
  { grade: "A-", minPercent: 60, gradePoint: 3.5 },
  { grade: "B", minPercent: 50, gradePoint: 3 },
  { grade: "C", minPercent: 40, gradePoint: 2 },
  { grade: "D", minPercent: 33, gradePoint: 1 },
  { grade: "F", minPercent: 0, gradePoint: 0 },
];

const scale = (overrides: Partial<GradingScaleRow> = {}): GradingScaleRow => ({
  id: "9a000000-0000-4000-8000-000000000001",
  name: "Bangladesh board scale",
  effectiveFrom: null,
  effectiveTo: null,
  bands: withMaxPercent(board),
  resultCount: 0,
  ...overrides,
});

const createService = (initial: GradingScaleRow[] = [scale()]) => {
  const rows = [...initial];
  const events: PersistedAuditEvent[] = [];
  const calls: string[] = [];
  let next = 10;
  const repository: GradingScaleRepository = {
    findMany: async () => [...rows],
    create: async (data, close) => {
      calls.push(`create:${close?.id ?? "none"}`);
      if (close) {
        const index = rows.findIndex((row) => row.id === close.id);
        rows[index] = { ...(rows[index] as GradingScaleRow), effectiveTo: close.effectiveTo };
      }
      const row: GradingScaleRow = {
        id: `9a000000-0000-4000-8000-0000000000${next++}`,
        name: data.name,
        effectiveFrom: data.effectiveFrom,
        effectiveTo: null,
        bands: data.bands,
        resultCount: 0,
      };
      rows.push(row);
      return row;
    },
    update: async (id, data) => {
      const index = rows.findIndex((row) => row.id === id);
      const row = { ...(rows[index] as GradingScaleRow), ...data };
      rows[index] = row;
      return row;
    },
    delete: async (id, reopenId) => {
      calls.push(`delete:${id}:${reopenId}`);
      rows.splice(
        rows.findIndex((row) => row.id === id),
        1,
      );
      const index = rows.findIndex((row) => row.id === reopenId);
      rows[index] = { ...(rows[index] as GradingScaleRow), effectiveTo: null };
    },
  };
  const service = createGradingScaleService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    today: () => d("2026-11-24"),
  });
  return { service, rows, events, calls };
};

describe("grading bands", () => {
  it("accepts the board scale and derives each band's upper limit", () => {
    assert.equal(bandProblem(board), null);
    const bands = withMaxPercent([...board].reverse());
    assert.deepEqual(
      bands.map((band) => [band.grade, band.minPercent, band.maxPercent, band.gradePoint]),
      [
        ["A+", 80, 100, 5],
        ["A", 70, 79.99, 4],
        ["A-", 60, 69.99, 3.5],
        ["B", 50, 59.99, 3],
        ["C", 40, 49.99, 2],
        ["D", 33, 39.99, 1],
        ["F", 0, 32.99, 0],
      ],
    );
  });

  it("finds the board grade for a percentage", () => {
    const bands = withMaxPercent(board);
    const grade = (percent: number) => gradeFor(bands, percent).grade;
    assert.equal(grade(100), "A+");
    assert.equal(grade(80), "A+");
    assert.equal(grade(79.99), "A");
    assert.equal(grade(79.5), "A");
    assert.equal(grade(60), "A-");
    assert.equal(grade(33), "D");
    assert.equal(grade(32.99), "F");
    assert.equal(grade(0), "F");
    assert.equal(gradeFor(bands, 65).gradePoint, 3.5);
  });

  it("rejects bands that do not form a usable scale", () => {
    const without = (grade: string) => board.filter((band) => band.grade !== grade);
    assert.match(
      bandProblem([...board, { grade: "a", minPercent: 90, gradePoint: 6 }]) ?? "",
      /once/,
    );
    assert.match(
      bandProblem([...without("A"), { grade: "X", minPercent: 80, gradePoint: 4 }]) ?? "",
      /same percentage/,
    );
    assert.match(bandProblem(without("F")) ?? "", /0%/);
    assert.match(
      bandProblem(
        board.map((band) => (band.grade === "B" ? { ...band, gradePoint: 3.5 } : band)),
      ) ?? "",
      /Grade B must have fewer grade points than A-/,
    );
    assert.match(
      bandProblem(
        board.map((band) => (band.grade === "F" ? { ...band, gradePoint: 0.5 } : band)),
      ) ?? "",
      /fail grade/,
    );
  });

  it("validates the request body", () => {
    const parse = (body: unknown) => createGradingScaleSchema.body.safeParse(body);
    assert.equal(
      parse({ name: "Board 2027", effectiveFrom: "2027-01-01", bands: board }).success,
      true,
    );
    assert.equal(
      parse({
        name: "Board 2027",
        effectiveFrom: "2027-01-01",
        bands: [{ grade: "A", minPercent: 50.555, gradePoint: 1 }, board[6]],
      }).success,
      false,
    );
    assert.equal(
      parse({ name: "Board 2027", effectiveFrom: "2027-01-01", bands: [board[0]] }).success,
      false,
    );
  });

  it("picks the version in effect on a date", () => {
    const old = scale({ effectiveTo: d("2026-12-31") });
    const current = scale({ id: "new", effectiveFrom: d("2027-01-01") });
    assert.equal(scaleForDate([old, current], d("2026-06-01"))?.id, old.id);
    assert.equal(scaleForDate([old, current], d("2026-12-31"))?.id, old.id);
    assert.equal(scaleForDate([old, current], d("2027-01-01"))?.id, "new");
  });
});

describe("grading scale service", () => {
  it("lists versions newest first and marks the current one", async () => {
    const { service } = createService([
      scale({ effectiveTo: d("2026-12-31") }),
      scale({ id: "next", name: "2027", effectiveFrom: d("2027-01-01") }),
    ]);
    const list = await service.listGradingScales();
    assert.deepEqual(
      list.map((row) => [row.id, row.effectiveFrom, row.effectiveTo, row.isCurrent]),
      [
        ["next", "2027-01-01", null, false],
        [scale().id, null, "2026-12-31", true],
      ],
    );
  });

  it("adds a version and closes the latest one the day before", async () => {
    const { service, rows, events, calls } = createService();
    const created = await service.createGradingScale(
      { name: "Board 2027", effectiveFrom: d("2027-01-01"), bands: board },
      context,
    );
    assert.equal(created.effectiveFrom, "2027-01-01");
    assert.equal(created.isCurrent, false);
    assert.equal(created.bands[1]?.maxPercent, 79.99);
    assert.deepEqual(calls, [`create:${scale().id}`]);
    assert.deepEqual(rows[0]?.effectiveTo, d("2026-12-31"));
    assert.deepEqual(
      events.map((event) => event.action),
      ["GRADING_SCALE_CLOSED", "GRADING_SCALE_CREATED"],
    );
    assert.equal(events[1]?.branchId, null);
  });

  it("refuses a version that does not start after the latest one", async () => {
    const { service } = createService([scale({ effectiveFrom: d("2027-01-01") })]);
    await assert.rejects(
      service.createGradingScale(
        { name: "Again", effectiveFrom: d("2027-01-01"), bands: board },
        context,
      ),
      hasCode("GRADING_SCALE_START_TOO_EARLY"),
    );
  });

  it("refuses invalid bands", async () => {
    const { service } = createService();
    await assert.rejects(
      service.createGradingScale(
        { name: "Bad", effectiveFrom: d("2027-01-01"), bands: board.slice(0, 6) },
        context,
      ),
      hasCode("GRADING_BANDS_INVALID"),
    );
  });

  it("edits the name always, and the grades only while no result uses them", async () => {
    const { service, events } = createService([scale({ resultCount: 3 })]);
    const renamed = await service.updateGradingScale(scale().id, { name: "Board" }, context);
    assert.equal(renamed.name, "Board");
    assert.equal(renamed.inUse, true);
    await assert.rejects(
      service.updateGradingScale(scale().id, { bands: board }, context),
      hasCode("GRADING_SCALE_IN_USE"),
    );
    assert.deepEqual(
      events.map((event) => event.action),
      ["GRADING_SCALE_UPDATED"],
    );

    const unused = createService();
    const changed = await unused.service.updateGradingScale(
      scale().id,
      { bands: board.map((band) => (band.grade === "A+" ? { ...band, minPercent: 85 } : band)) },
      context,
    );
    assert.equal(changed.bands[1]?.maxPercent, 84.99);
    await assert.rejects(
      unused.service.updateGradingScale("missing", { name: "x" }, context),
      hasCode("GRADING_SCALE_NOT_FOUND"),
    );
  });

  it("deletes only the latest unused version and reopens the one before", async () => {
    const old = scale({ effectiveTo: d("2026-12-31") });
    const latest = scale({ id: "latest", effectiveFrom: d("2027-01-01") });
    const { service, rows, calls, events } = createService([old, latest]);
    await assert.rejects(
      service.deleteGradingScale(old.id, context),
      hasCode("GRADING_SCALE_NOT_LATEST"),
    );
    await service.deleteGradingScale("latest", context);
    assert.deepEqual(calls, [`delete:latest:${old.id}`]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.effectiveTo, null);
    assert.deepEqual(
      events.map((event) => event.action),
      ["GRADING_SCALE_DELETED", "GRADING_SCALE_REOPENED"],
    );
    await assert.rejects(
      service.deleteGradingScale(old.id, context),
      hasCode("GRADING_SCALE_LAST"),
    );

    const used = createService([old, { ...latest, resultCount: 1 }]);
    await assert.rejects(
      used.service.deleteGradingScale("latest", context),
      hasCode("GRADING_SCALE_IN_USE"),
    );
  });
});
