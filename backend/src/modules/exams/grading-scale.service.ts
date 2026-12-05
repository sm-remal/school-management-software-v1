import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type {
  AuditContext,
  CreateGradingScaleInput,
  GradeBand,
  GradeBandInput,
  GradingScaleRecord,
  GradingScaleRepository,
  GradingScaleRow,
  UpdateGradingScaleInput,
} from "./exam.interface";

// Grading scales (Phase 7.5). The client chose the Bangladesh board scale,
// which the migration seeds. Scales are organization-wide and versioned: each
// version is effective from a date until the next version starts. Results keep
// the version they were calculated with, so a version that results use cannot
// change its bands; a new version is added instead. See docs/EXAMS.md.

const DAY_MS = 86_400_000;
const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const globalScope = {
  branchId: null,
  classId: null,
  groupStreamId: null,
  mediumId: null,
} as const;

const scaleSelect = {
  id: true,
  name: true,
  effectiveFrom: true,
  effectiveTo: true,
  grades: {
    select: { grade: true, minPercent: true, maxPercent: true, gradePoint: true },
    orderBy: { minPercent: "desc" },
  },
  _count: { select: { results: true } },
} as const;

type DecimalLike = { toString(): string };
type ScaleQueryRow = Readonly<{
  id: string;
  name: string;
  effectiveFrom: Date | null;
  effectiveTo: Date | null;
  grades: readonly {
    grade: string;
    minPercent: DecimalLike;
    maxPercent: DecimalLike;
    gradePoint: DecimalLike | null;
  }[];
  _count: { results: number };
}>;

const toRow = (row: ScaleQueryRow): GradingScaleRow => ({
  id: row.id,
  name: row.name,
  effectiveFrom: row.effectiveFrom,
  effectiveTo: row.effectiveTo,
  bands: row.grades.map((band) => ({
    grade: band.grade,
    minPercent: Number(band.minPercent.toString()),
    maxPercent: Number(band.maxPercent.toString()),
    gradePoint: band.gradePoint === null ? 0 : Number(band.gradePoint.toString()),
  })),
  resultCount: row._count.results,
});

const bandData = (bands: readonly GradeBand[]) =>
  bands.map((band) => ({
    grade: band.grade,
    minPercent: band.minPercent,
    maxPercent: band.maxPercent,
    gradePoint: band.gradePoint,
  }));

const prismaGradingScaleRepository: GradingScaleRepository = {
  async findMany() {
    const rows = await prisma.gradingScale.findMany({ where: globalScope, select: scaleSelect });
    return rows.map(toRow);
  },
  async create(data, close) {
    return prisma.$transaction(async (tx) => {
      if (close) {
        await tx.gradingScale.update({
          where: { id: close.id },
          data: { effectiveTo: close.effectiveTo },
        });
      }
      const row = await tx.gradingScale.create({
        data: {
          ...globalScope,
          name: data.name,
          effectiveFrom: data.effectiveFrom,
          grades: { create: bandData(data.bands) },
        },
        select: scaleSelect,
      });
      return toRow(row);
    }, transactionOptions);
  },
  async update(scaleId, data) {
    return prisma.$transaction(async (tx) => {
      if (data.bands) {
        await tx.gradeBand.deleteMany({ where: { gradingScaleId: scaleId } });
        await tx.gradeBand.createMany({
          data: bandData(data.bands).map((band) => ({ ...band, gradingScaleId: scaleId })),
        });
      }
      const row = await tx.gradingScale.update({
        where: { id: scaleId },
        data: data.name === undefined ? {} : { name: data.name },
        select: scaleSelect,
      });
      return toRow(row);
    }, transactionOptions);
  },
  async delete(scaleId, reopenId) {
    await prisma.$transaction(async (tx) => {
      await tx.gradingScale.delete({ where: { id: scaleId } });
      if (reopenId) {
        await tx.gradingScale.update({ where: { id: reopenId }, data: { effectiveTo: null } });
      }
    }, transactionOptions);
  },
};

// ------------------------------------------------------------ pure helpers

const cents = (value: number): number => Math.round(value * 100);

// Checks a band list. Returns the problem, or null when the bands are valid.
const bandProblem = (bands: readonly GradeBandInput[]): string | null => {
  const grades = new Set(bands.map((band) => band.grade.trim().toUpperCase()));
  if (grades.size !== bands.length) {
    return "Each grade may appear only once";
  }
  const starts = new Set(bands.map((band) => cents(band.minPercent)));
  if (starts.size !== bands.length) {
    return "Two grades cannot start at the same percentage";
  }
  if (!starts.has(0)) {
    return "The lowest grade must start at 0%";
  }
  const ordered = [...bands].sort((left, right) => right.minPercent - left.minPercent);
  for (let index = 1; index < ordered.length; index += 1) {
    const higher = ordered[index - 1] as GradeBandInput;
    const lower = ordered[index] as GradeBandInput;
    if (cents(lower.gradePoint) >= cents(higher.gradePoint)) {
      return `Grade ${lower.grade} must have fewer grade points than ${higher.grade}`;
    }
  }
  if (cents((ordered.at(-1) as GradeBandInput).gradePoint) !== 0) {
    return "The lowest grade is the fail grade and must have 0 grade points";
  }
  return null;
};

// Highest band first; each band ends 0.01 below the next band's start.
const withMaxPercent = (bands: readonly GradeBandInput[]): readonly GradeBand[] =>
  [...bands]
    .sort((left, right) => right.minPercent - left.minPercent)
    .map((band, index, ordered) => ({
      grade: band.grade.trim(),
      minPercent: cents(band.minPercent) / 100,
      maxPercent:
        index === 0 ? 100 : (cents((ordered[index - 1] as GradeBandInput).minPercent) - 1) / 100,
      gradePoint: cents(band.gradePoint) / 100,
    }));

// The band for a percentage (0-100). Used by result calculation (7.6).
const gradeFor = (bands: readonly GradeBand[], percent: number): GradeBand => {
  const ordered = [...bands].sort((left, right) => right.minPercent - left.minPercent);
  const value = cents(Math.min(100, Math.max(0, percent)));
  const band = ordered.find((entry) => value >= cents(entry.minPercent)) ?? ordered.at(-1);
  if (!band) {
    throw new TypeError("A grading scale needs at least one band");
  }
  return band;
};

const covers = (scale: GradingScaleRow, date: Date): boolean =>
  (scale.effectiveFrom === null || scale.effectiveFrom <= date) &&
  (scale.effectiveTo === null || date <= scale.effectiveTo);

// The version in effect on a date (an exam's start date, for example).
const scaleForDate = <T extends GradingScaleRow>(scales: readonly T[], date: Date): T | null =>
  scales.find((scale) => covers(scale, date)) ?? null;

const startTime = (scale: GradingScaleRow): number =>
  scale.effectiveFrom === null ? Number.NEGATIVE_INFINITY : scale.effectiveFrom.getTime();

// Newest version first.
const byNewest = (left: GradingScaleRow, right: GradingScaleRow): number =>
  startTime(right) - startTime(left);

const dateKey = (date: Date | null): string | null =>
  date ? date.toISOString().slice(0, 10) : null;

const dhakaToday = (): Date =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}T00:00:00.000Z`,
  );

// ----------------------------------------------------------------- errors

const notFound = () =>
  new AppError(404, "The requested grading scale was not found", {
    code: "GRADING_SCALE_NOT_FOUND",
  });
const bandsInvalid = (message: string) =>
  new AppError(422, message, { code: "GRADING_BANDS_INVALID" });
const startTooEarly = (latest: string) =>
  new AppError(422, `A new version must start after ${latest}, when the latest version starts`, {
    code: "GRADING_SCALE_START_TOO_EARLY",
  });
const inUse = () =>
  new AppError(
    409,
    "Results already use this grading scale, so its grades cannot change. Add a new version instead",
    { code: "GRADING_SCALE_IN_USE" },
  );
const notLatest = () =>
  new AppError(422, "Only the latest version of the grading scale can be deleted", {
    code: "GRADING_SCALE_NOT_LATEST",
  });
const onlyVersion = () =>
  new AppError(422, "The only grading scale version cannot be deleted", {
    code: "GRADING_SCALE_LAST",
  });

// ---------------------------------------------------------------- service

type Snapshot = Readonly<{
  name: string;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  bands: readonly GradeBand[];
}>;

const snapshot = (row: GradingScaleRow): Snapshot => ({
  name: row.name,
  effectiveFrom: dateKey(row.effectiveFrom),
  effectiveTo: dateKey(row.effectiveTo),
  bands: row.bands,
});

type GradingScaleServiceOptions = Readonly<{
  repository?: GradingScaleRepository;
  audit?: AuditServiceOptions;
  today?: () => Date;
}>;

const createGradingScaleService = (options: GradingScaleServiceOptions = {}) => {
  const repository = options.repository ?? prismaGradingScaleRepository;
  const today = options.today ?? dhakaToday;

  const audit = (
    action: string,
    scaleId: string,
    context: AuditContext,
    data: { beforeData?: Snapshot; afterData?: Snapshot },
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "exams",
        branchId: null,
        entityType: "GradingScale",
        entityId: scaleId,
        ...data,
      },
      options.audit,
    );

  const toRecord = (row: GradingScaleRow, current: Date): GradingScaleRecord => ({
    id: row.id,
    name: row.name,
    effectiveFrom: dateKey(row.effectiveFrom),
    effectiveTo: dateKey(row.effectiveTo),
    isCurrent: covers(row, current),
    inUse: row.resultCount > 0,
    bands: row.bands,
  });

  const loadSorted = async () => [...(await repository.findMany())].sort(byNewest);

  const listGradingScales = async (): Promise<readonly GradingScaleRecord[]> => {
    const current = today();
    return (await loadSorted()).map((row) => toRecord(row, current));
  };

  const checkedBands = (bands: readonly GradeBandInput[]): readonly GradeBand[] => {
    const problem = bandProblem(bands);
    if (problem) {
      throw bandsInvalid(problem);
    }
    return withMaxPercent(bands);
  };

  // Adds a version starting on input.effectiveFrom. The latest version ends
  // the day before.
  const createGradingScale = async (
    input: CreateGradingScaleInput,
    context: AuditContext,
  ): Promise<GradingScaleRecord> => {
    const bands = checkedBands(input.bands);
    const latest = (await loadSorted())[0];
    if (latest?.effectiveFrom && latest.effectiveFrom >= input.effectiveFrom) {
      throw startTooEarly(dateKey(latest.effectiveFrom) as string);
    }
    const close = latest
      ? { id: latest.id, effectiveTo: new Date(input.effectiveFrom.getTime() - DAY_MS) }
      : null;
    const row = await repository.create(
      { name: input.name, effectiveFrom: input.effectiveFrom, bands },
      close,
    );
    if (latest && close) {
      await audit("GRADING_SCALE_CLOSED", latest.id, context, {
        beforeData: snapshot(latest),
        afterData: snapshot({ ...latest, effectiveTo: close.effectiveTo }),
      });
    }
    await audit("GRADING_SCALE_CREATED", row.id, context, { afterData: snapshot(row) });
    return toRecord(row, today());
  };

  const updateGradingScale = async (
    scaleId: string,
    input: UpdateGradingScaleInput,
    context: AuditContext,
  ): Promise<GradingScaleRecord> => {
    const before = (await repository.findMany()).find((scale) => scale.id === scaleId);
    if (!before) {
      throw notFound();
    }
    const bands = input.bands === undefined ? undefined : checkedBands(input.bands);
    if (bands && before.resultCount > 0) {
      throw inUse();
    }
    const row = await repository.update(scaleId, {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(bands === undefined ? {} : { bands }),
    });
    await audit("GRADING_SCALE_UPDATED", row.id, context, {
      beforeData: snapshot(before),
      afterData: snapshot(row),
    });
    return toRecord(row, today());
  };

  // Deletes the latest version; the version before it runs on again.
  const deleteGradingScale = async (scaleId: string, context: AuditContext): Promise<void> => {
    const scales = await loadSorted();
    const index = scales.findIndex((scale) => scale.id === scaleId);
    const scale = scales[index];
    if (!scale) {
      throw notFound();
    }
    if (index !== 0) {
      throw notLatest();
    }
    if (scales.length === 1) {
      throw onlyVersion();
    }
    if (scale.resultCount > 0) {
      throw inUse();
    }
    const previous = scales[1] as GradingScaleRow;
    await repository.delete(scaleId, previous.id);
    await audit("GRADING_SCALE_DELETED", scaleId, context, { beforeData: snapshot(scale) });
    await audit("GRADING_SCALE_REOPENED", previous.id, context, {
      beforeData: snapshot(previous),
      afterData: snapshot({ ...previous, effectiveTo: null }),
    });
  };

  return { createGradingScale, deleteGradingScale, listGradingScales, updateGradingScale };
};

const gradingScaleService = createGradingScaleService();

export type { GradingScaleServiceOptions };
export {
  bandProblem,
  createGradingScaleService,
  gradeFor,
  gradingScaleService,
  prismaGradingScaleRepository,
  scaleForDate,
  withMaxPercent,
};
