import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type {
  AnnualRow,
  AuditContext,
  BranchPlan,
  ClassPlan,
  ClassRow,
  Move,
  PlanRow,
  PromotionAction,
  PromotionRepository,
  SectionRow,
  SourceStudent,
  TargetEnrollment,
  UndoRow,
  YearRow,
} from "./promotion.interface";

// Year-end promotion (docs/PROMOTION.md). Client decision 6 and the defaults
// agreed on 2026-11-29:
// - Next year must be in the same branch and start after last year ends. It
//   is not made current here.
// - The published annual result decides: promoted (or promoted on approval)
//   goes to the next class, not promoted repeats the class. After the last
//   class a promoted student graduates.
// - A class with no annual result can promote everyone with a reason. A
//   student without a result row needs a choice (promote, repeat or skip).
//   Anyone may be skipped (left in last year, still active).
// - Next class: the class's next class, else the next by display order. A
//   class chosen on the screen is saved as its next class.
// - Same section name next year; a missing section is created from last
//   year's (no class teacher). Rolls 1, 2, 3... after the rolls already used:
//   by merit (GPA, total, old roll), then the rest by old roll.
// - Old enrollment: PROMOTED or COMPLETED, ending on last year's end date.
//   New one: ACTIVE from next year's start, linked to the old one. Group
//   carried over; optional subjects are chosen again.
// - Undo while nobody has data in next year yet.

const transactionOptions = { maxWait: 15_000, timeout: 120_000 } as const;

type DecimalLike = { toString(): string };
const toNumber = (value: DecimalLike): number => Number(value.toString());
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const sectionKey = (classId: string, name: string) => `${classId}:${name.trim().toLowerCase()}`;
const natural = (left: string | null, right: string | null) =>
  (left ?? "￿").localeCompare(right ?? "￿", "en", { numeric: true });

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

// ------------------------------------------------------------ pure helpers

// The class a class moves up to, and why.
const nextClassOf = (
  source: ClassRow,
  classes: readonly ClassRow[],
): { target: ClassRow | null; source: ClassPlan["targetSource"] } => {
  const active = classes.filter((entry) => entry.status === "ACTIVE" && entry.id !== source.id);
  if (source.nextClassId) {
    const chosen = active.find((entry) => entry.id === source.nextClassId);
    if (chosen) return { target: chosen, source: "NEXT_CLASS" };
  }
  const higher = active
    .filter((entry) => entry.displayOrder > source.displayOrder)
    .sort(
      (left, right) => left.displayOrder - right.displayOrder || natural(left.name, right.name),
    );
  return higher[0]
    ? { target: higher[0], source: "DISPLAY_ORDER" }
    : { target: null, source: "LAST_CLASS" };
};

// Gives rolls 1, 2, 3... per target section, skipping rolls already used.
// Moves are taken in their order.
const assignRolls = (
  moves: readonly Move[],
  used: ReadonlyMap<string, ReadonlySet<string>>,
): Map<string, string | null> => {
  const taken = new Map<string, Set<string>>();
  const rolls = new Map<string, string | null>();
  for (const move of [...moves].sort((left, right) => left.order - right.order)) {
    if (move.action === "GRADUATE" || !move.targetClassId || !move.sectionName) {
      rolls.set(move.studentId, null);
      continue;
    }
    const key = sectionKey(move.targetClassId, move.sectionName);
    const set = taken.get(key) ?? new Set(used.get(key) ?? []);
    taken.set(key, set);
    let roll = 1;
    while (set.has(String(roll))) roll += 1;
    set.add(String(roll));
    rolls.set(move.studentId, String(roll));
  }
  return rolls;
};

const usedRollMap = (
  rows: readonly Readonly<{ classId: string; sectionName: string; rollNumber: string }>[],
): Map<string, Set<string>> => {
  const used = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = sectionKey(row.classId, row.sectionName);
    const set = used.get(key) ?? new Set<string>();
    set.add(row.rollNumber.trim());
    used.set(key, set);
  }
  return used;
};

type Choice = Readonly<{ studentId: string; action: "PROMOTE" | "REPEAT" | "SKIP" }>;

type ClassOptions = Readonly<{
  // A chosen next class; null means "the last class" (promoted students graduate).
  targetClassId?: string | null | undefined;
  promoteAllReason?: string | undefined;
  decisions?: readonly Choice[] | undefined;
}>;

type ClassInput = Readonly<{
  source: ClassRow;
  classes: readonly ClassRow[];
  students: readonly SourceStudent[];
  annual: readonly AnnualRow[];
  approvals: ReadonlySet<string>;
  moved: ReadonlyMap<string, TargetEnrollment>;
  usedRolls: ReadonlyMap<string, ReadonlySet<string>>;
  options: ClassOptions;
}>;

// The plan of one class: each student's action and new class, section and roll.
const planClass = (input: ClassInput): { plan: ClassPlan; moves: Move[] } => {
  const { source, classes, options } = input;
  const byId = new Map(classes.map((entry) => [entry.id, entry]));
  const auto = nextClassOf(source, classes);
  const chosen =
    options.targetClassId === undefined
      ? auto
      : options.targetClassId === null
        ? { target: null, source: "CHOSEN" as const }
        : { target: byId.get(options.targetClassId) ?? null, source: "CHOSEN" as const };
  const target = chosen.target;
  const annualRows = input.annual.filter((row) => row.classId === source.id);
  const annual: ClassPlan["annual"] =
    annualRows.length === 0
      ? "NONE"
      : annualRows.every((row) => row.published)
        ? "PUBLISHED"
        : "DRAFT";
  const resultBy = new Map(annualRows.map((row) => [row.studentId, row]));
  const decisionBy = new Map(
    (options.decisions ?? []).map((entry) => [entry.studentId, entry.action]),
  );
  const promoteAll = annual === "NONE" && Boolean(options.promoteAllReason?.trim());
  const up = (): PromotionAction => (target ? "PROMOTE" : "GRADUATE");

  const drafts = input.students
    .filter((student) => student.classId === source.id)
    .map((student) => {
      const result = annual === "PUBLISHED" ? (resultBy.get(student.studentId) ?? null) : null;
      const promotion: PlanRow["promotion"] = result
        ? result.outcome === "PASSED"
          ? "PROMOTED"
          : input.approvals.has(student.studentId)
            ? "PROMOTED_ON_APPROVAL"
            : "NOT_PROMOTED"
        : null;
      const moved = input.moved.get(student.studentId) ?? null;
      // Moved already: in next year, or graduated (last year's enrollment closed).
      const finished =
        student.enrollmentStatus === "PROMOTED" || student.enrollmentStatus === "COMPLETED";
      const done = moved !== null || finished;
      let action: PromotionAction | null = null;
      let note: string | null = null;
      const decided = decisionBy.get(student.studentId);
      if (moved) {
        note = "Already in next year";
      } else if (finished) {
        note = student.studentStatus === "GRADUATED" ? "Graduated" : "Year closed";
      } else if (student.studentStatus !== "ACTIVE" || student.enrollmentStatus !== "ACTIVE") {
        action = "SKIP";
        note =
          student.enrollmentStatus === "TRANSFER_PENDING"
            ? "Transfer pending"
            : `Student is ${student.studentStatus.toLowerCase()}`;
      } else if (decided === "SKIP") {
        action = "SKIP";
        note = "Skipped on the screen";
      } else if (promotion) {
        action = promotion === "NOT_PROMOTED" ? "REPEAT" : up();
      } else if (decided) {
        action = decided === "PROMOTE" ? up() : "REPEAT";
        note = "Chosen on the screen";
      } else if (promoteAll) {
        action = up();
        note = "Promoted without an annual result";
      } else {
        note = annual === "PUBLISHED" ? "No annual result: choose" : "Choose, or promote everyone";
      }
      return { student, result, promotion, action, note, done, moved };
    });

  // Merit order inside each target: results first (GPA, total), then old roll.
  const ordered = [...drafts].sort(
    (left, right) =>
      Number(right.result !== null) - Number(left.result !== null) ||
      (right.result?.gpa ?? 0) - (left.result?.gpa ?? 0) ||
      (right.result?.totalMarks ?? 0) - (left.result?.totalMarks ?? 0) ||
      natural(left.student.sectionName, right.student.sectionName) ||
      natural(left.student.rollNumber, right.student.rollNumber) ||
      left.student.name.localeCompare(right.student.name),
  );
  const moves: Move[] = ordered.flatMap((draft, order): Move[] =>
    draft.action && draft.action !== "SKIP" && !draft.done
      ? [
          {
            enrollmentId: draft.student.enrollmentId,
            studentId: draft.student.studentId,
            action: draft.action,
            targetClassId:
              draft.action === "PROMOTE"
                ? (target?.id ?? null)
                : draft.action === "REPEAT"
                  ? source.id
                  : null,
            sectionName: draft.student.sectionName,
            groupStreamId: draft.student.groupStreamId,
            order,
          },
        ]
      : [],
  );
  const rolls = assignRolls(moves, input.usedRolls);
  const moveBy = new Map(moves.map((move) => [move.studentId, move]));

  const rows: PlanRow[] = drafts
    .sort(
      (left, right) =>
        natural(left.student.sectionName, right.student.sectionName) ||
        natural(left.student.rollNumber, right.student.rollNumber) ||
        left.student.name.localeCompare(right.student.name),
    )
    .map((draft) => {
      const move = moveBy.get(draft.student.studentId);
      const targetClass = move?.targetClassId ? byId.get(move.targetClassId) : undefined;
      return {
        studentId: draft.student.studentId,
        name: draft.student.name,
        studentNumber: draft.student.studentNumber,
        from: { sectionName: draft.student.sectionName, rollNumber: draft.student.rollNumber },
        result: draft.result
          ? {
              outcome: draft.result.outcome,
              gpa: draft.result.gpa,
              totalMarks: draft.result.totalMarks,
            }
          : null,
        promotion: draft.promotion,
        action: draft.done ? null : draft.action,
        note: draft.note,
        to: draft.moved
          ? {
              classId: draft.moved.classId,
              className: draft.moved.className,
              sectionName: draft.moved.sectionName,
              rollNumber: draft.moved.rollNumber,
            }
          : move && move.action !== "GRADUATE"
            ? {
                classId: move.targetClassId,
                className: targetClass?.name ?? null,
                sectionName: move.sectionName,
                rollNumber: rolls.get(move.studentId) ?? null,
              }
            : null,
        done: draft.done,
      };
    });

  const count = (action: PromotionAction) => rows.filter((row) => row.action === action).length;
  return {
    plan: {
      class: { id: source.id, name: source.name },
      target: target ? { id: target.id, name: target.name } : null,
      targetSource: chosen.source,
      annual,
      counts: {
        students: rows.length,
        promote: count("PROMOTE"),
        repeat: count("REPEAT"),
        graduate: count("GRADUATE"),
        skip: count("SKIP"),
        undecided: rows.filter((row) => !row.done && row.action === null).length,
        done: rows.filter((row) => row.done).length,
      },
      rows,
    },
    moves,
  };
};

// ------------------------------------------------------------ prisma access

const prismaPromotionRepository: PromotionRepository = {
  async findYear(yearId) {
    return prisma.academicYear.findUnique({
      where: { id: yearId },
      select: {
        id: true,
        branchId: true,
        name: true,
        startDate: true,
        endDate: true,
        status: true,
      },
    });
  },
  async findClasses(branchId) {
    return prisma.class.findMany({
      where: { branchId },
      select: { id: true, name: true, displayOrder: true, nextClassId: true, status: true },
      orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
    });
  },
  async findSourceStudents(fromYearId, classId) {
    const rows = await prisma.enrollment.findMany({
      where: {
        academicYearId: fromYearId,
        ...(classId ? { classId } : {}),
        // Moved students (PROMOTED, COMPLETED) are listed as done.
        status: { in: ["ACTIVE", "TRANSFER_PENDING", "PROMOTED", "COMPLETED"] },
      },
      select: {
        id: true,
        studentId: true,
        classId: true,
        status: true,
        rollNumber: true,
        groupStreamId: true,
        section: { select: { id: true, name: true } },
        student: { select: { fullName: true, studentNumber: true, status: true } },
      },
    });
    return rows.map((row) => ({
      enrollmentId: row.id,
      studentId: row.studentId,
      classId: row.classId,
      name: row.student.fullName,
      studentNumber: row.student.studentNumber,
      studentStatus: row.student.status,
      enrollmentStatus: row.status,
      sectionId: row.section?.id ?? null,
      sectionName: row.section?.name ?? null,
      rollNumber: row.rollNumber,
      groupStreamId: row.groupStreamId,
    }));
  },
  async findAnnual(fromYearId, classId) {
    const rows = await prisma.annualResult.findMany({
      where: { academicYearId: fromYearId, ...(classId ? { classId } : {}) },
      select: {
        studentId: true,
        classId: true,
        outcome: true,
        gpa: true,
        totalMarks: true,
        status: true,
      },
    });
    return rows.map((row) => ({
      studentId: row.studentId,
      classId: row.classId,
      outcome: row.outcome,
      gpa: toNumber(row.gpa),
      totalMarks: toNumber(row.totalMarks),
      published: row.status === "PUBLISHED",
    }));
  },
  async findApprovals(fromYearId, classId) {
    const rows = await prisma.promotionDecision.findMany({
      where: { academicYearId: fromYearId, ...(classId ? { classId } : {}) },
      select: { studentId: true },
    });
    return rows.map((row) => row.studentId);
  },
  async findTargetEnrollments(toYearId, studentIds) {
    if (studentIds.length === 0) return [];
    const rows = await prisma.enrollment.findMany({
      where: { academicYearId: toYearId, studentId: { in: [...studentIds] } },
      select: {
        studentId: true,
        classId: true,
        rollNumber: true,
        class: { select: { name: true } },
        section: { select: { name: true } },
      },
    });
    return rows.map((row) => ({
      studentId: row.studentId,
      classId: row.classId,
      className: row.class.name,
      sectionName: row.section?.name ?? null,
      rollNumber: row.rollNumber,
    }));
  },
  async findSections(academicYearId) {
    return prisma.section.findMany({
      where: { academicYearId },
      select: {
        id: true,
        classId: true,
        academicYearId: true,
        name: true,
        code: true,
        capacity: true,
        shiftId: true,
        mediumId: true,
      },
    });
  },
  async findUsedRolls(toYearId) {
    const rows = await prisma.enrollment.findMany({
      where: { academicYearId: toYearId, rollNumber: { not: null }, sectionId: { not: null } },
      select: { classId: true, rollNumber: true, section: { select: { name: true } } },
    });
    return rows.flatMap((row) =>
      row.rollNumber && row.section
        ? [{ classId: row.classId, sectionName: row.section.name, rollNumber: row.rollNumber }]
        : [],
    );
  },
  async execute(input, _actorId) {
    return prisma.$transaction(async (tx) => {
      const ids = input.moves.map((move) => move.enrollmentId);
      // Lock the old enrollments; if one changed since the preview, stop.
      await tx.$queryRaw`SELECT "id" FROM "Enrollment" WHERE "id"::text = ANY(${ids}) ORDER BY "id" FOR UPDATE`;
      const locked = await tx.enrollment.findMany({
        where: { id: { in: ids }, status: "ACTIVE" },
        select: { id: true, startDate: true },
      });
      // The old enrollment ends on last year's end date, or on its own start
      // date if it started later (it cannot end before it starts).
      const endOf = new Map(
        locked.map((row) => [
          row.id,
          row.startDate.getTime() > input.from.endDate.getTime()
            ? row.startDate
            : input.from.endDate,
        ]),
      );
      if (locked.length !== ids.length) {
        throw error(
          409,
          "PROMOTION_CHANGED",
          "Some students changed since the preview. Load it again.",
        );
      }
      // Next year's sections, creating any that are missing.
      const sections = await tx.section.findMany({
        where: { academicYearId: input.to.id },
        select: { id: true, classId: true, name: true },
      });
      const sectionBy = new Map(sections.map((row) => [sectionKey(row.classId, row.name), row.id]));
      for (const move of input.moves) {
        if (!move.targetClassId || !move.sectionName) continue;
        const key = sectionKey(move.targetClassId, move.sectionName);
        if (sectionBy.has(key)) continue;
        const copy = input.sourceSections.find(
          (row) => row.name.trim().toLowerCase() === move.sectionName?.trim().toLowerCase(),
        );
        const created = await tx.section.create({
          data: {
            branchId: input.branchId,
            classId: move.targetClassId,
            academicYearId: input.to.id,
            name: copy?.name ?? move.sectionName,
            code: copy?.code ?? null,
            capacity: copy?.capacity ?? null,
            shiftId: copy?.shiftId ?? null,
            mediumId: copy?.mediumId ?? null,
          },
          select: { id: true },
        });
        sectionBy.set(key, created.id);
      }
      // Rolls after the ones already used in next year.
      const used = await tx.enrollment.findMany({
        where: { academicYearId: input.to.id, rollNumber: { not: null }, sectionId: { not: null } },
        select: { classId: true, rollNumber: true, section: { select: { name: true } } },
      });
      const rolls = assignRolls(
        input.moves,
        usedRollMap(
          used.flatMap((row) =>
            row.rollNumber && row.section
              ? [
                  {
                    classId: row.classId,
                    sectionName: row.section.name,
                    rollNumber: row.rollNumber,
                  },
                ]
              : [],
          ),
        ),
      );
      for (const move of input.moves) {
        await tx.enrollment.update({
          where: { id: move.enrollmentId },
          data: {
            status: move.action === "PROMOTE" ? "PROMOTED" : "COMPLETED",
            endDate: endOf.get(move.enrollmentId) ?? input.from.endDate,
          },
        });
        if (move.action === "GRADUATE") {
          await tx.student.update({ where: { id: move.studentId }, data: { status: "GRADUATED" } });
          continue;
        }
        await tx.enrollment.create({
          data: {
            branchId: input.branchId,
            studentId: move.studentId,
            academicYearId: input.to.id,
            classId: move.targetClassId as string,
            sectionId: move.sectionName
              ? (sectionBy.get(sectionKey(move.targetClassId as string, move.sectionName)) ?? null)
              : null,
            groupStreamId: move.groupStreamId,
            rollNumber: rolls.get(move.studentId) ?? null,
            previousEnrollmentId: move.enrollmentId,
            status: "ACTIVE",
            startDate: input.to.startDate,
          },
        });
      }
      if (input.nextClassId !== undefined) {
        await tx.class.update({
          where: { id: input.sourceClassId },
          data: { nextClassId: input.nextClassId },
        });
      }
      return input.moves.length;
    }, transactionOptions);
  },
  async findUndoRows(fromYearId, toYearId, classId) {
    const rows = await prisma.enrollment.findMany({
      where: { academicYearId: fromYearId, classId, status: { in: ["PROMOTED", "COMPLETED"] } },
      select: {
        id: true,
        studentId: true,
        student: { select: { fullName: true, status: true } },
        nextEnrollments: { where: { academicYearId: toYearId }, select: { id: true } },
      },
    });
    return rows.flatMap((row): UndoRow[] => {
      const next = row.nextEnrollments[0];
      if (next) {
        return [
          {
            studentId: row.studentId,
            name: row.student.fullName,
            oldEnrollmentId: row.id,
            newEnrollmentId: next.id,
            graduated: false,
          },
        ];
      }
      return row.student.status === "GRADUATED"
        ? [
            {
              studentId: row.studentId,
              name: row.student.fullName,
              oldEnrollmentId: row.id,
              newEnrollmentId: null,
              graduated: true,
            },
          ]
        : [];
    });
  },
  async findUsed(toYearId, rows) {
    const newIds = rows.flatMap((row) => (row.newEnrollmentId ? [row.newEnrollmentId] : []));
    const studentIds = rows.map((row) => row.studentId);
    const [enrollments, marks, bills, conduct] = await Promise.all([
      prisma.enrollment.findMany({
        where: { id: { in: newIds } },
        select: {
          studentId: true,
          _count: { select: { attendances: true, subjects: true, transfersFrom: true } },
        },
      }),
      prisma.studentMark.findMany({
        where: { studentId: { in: studentIds }, exam: { academicYearId: toYearId } },
        select: { studentId: true },
        distinct: ["studentId"],
      }),
      prisma.feeInvoice.findMany({
        where: { studentId: { in: studentIds }, academicYearId: toYearId },
        select: { studentId: true },
        distinct: ["studentId"],
      }),
      prisma.studentConduct.findMany({
        where: { studentId: { in: studentIds }, semester: { academicYearId: toYearId } },
        select: { studentId: true },
        distinct: ["studentId"],
      }),
    ]);
    const used = new Set<string>([
      ...enrollments
        .filter(
          (row) => row._count.attendances + row._count.subjects + row._count.transfersFrom > 0,
        )
        .map((row) => row.studentId),
      ...marks.map((row) => row.studentId),
      ...bills.map((row) => row.studentId),
      ...conduct.map((row) => row.studentId),
    ]);
    return rows.filter((row) => used.has(row.studentId)).map((row) => row.name);
  },
  async undo(rows) {
    await prisma.$transaction(async (tx) => {
      const newIds = rows.flatMap((row) => (row.newEnrollmentId ? [row.newEnrollmentId] : []));
      // The new enrollments go first, so the old ones can be active again.
      await tx.enrollment.deleteMany({ where: { id: { in: newIds } } });
      await tx.enrollment.updateMany({
        where: { id: { in: rows.map((row) => row.oldEnrollmentId) } },
        data: { status: "ACTIVE", endDate: null },
      });
      const graduates = rows.filter((row) => row.graduated).map((row) => row.studentId);
      if (graduates.length > 0) {
        await tx.student.updateMany({
          where: { id: { in: graduates }, status: "GRADUATED" },
          data: { status: "ACTIVE" },
        });
      }
    }, transactionOptions);
  },
};

// ---------------------------------------------------------------- service

type PromotionServiceOptions = Readonly<{
  repository?: PromotionRepository;
  audit?: AuditServiceOptions;
}>;

type YearPair = Readonly<{ fromYearId: string; toYearId: string }>;

const createPromotionService = (options: PromotionServiceOptions = {}) => {
  const repository = options.repository ?? prismaPromotionRepository;

  const audit = (
    action: string,
    branchId: string,
    entityId: string,
    context: AuditContext,
    after: Record<string, unknown>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "students",
        branchId,
        entityType: "Class",
        entityId,
        afterData: after,
      },
      options.audit,
    );

  // Both years of the branch, next year after last year.
  const yearsOf = async (
    branchId: string,
    pair: YearPair,
  ): Promise<{ from: YearRow; to: YearRow }> => {
    const [from, to] = await Promise.all([
      repository.findYear(pair.fromYearId),
      repository.findYear(pair.toYearId),
    ]);
    if (!from || from.branchId !== branchId || !to || to.branchId !== branchId) {
      throw error(
        404,
        "PROMOTION_YEAR_NOT_FOUND",
        "The academic year was not found in this branch",
      );
    }
    if (to.startDate.getTime() <= from.endDate.getTime()) {
      throw error(422, "PROMOTION_YEARS_INVALID", "Next year must start after last year ends");
    }
    if (to.status !== "ACTIVE") {
      throw error(422, "PROMOTION_YEARS_INVALID", "Next year is not active");
    }
    return { from, to };
  };

  const loadClass = async (branchId: string, pair: YearPair, classId: string | undefined) => {
    const years = await yearsOf(branchId, pair);
    const [classes, students, annual, approvals, usedRolls] = await Promise.all([
      repository.findClasses(branchId),
      repository.findSourceStudents(years.from.id, classId),
      repository.findAnnual(years.from.id, classId),
      repository.findApprovals(years.from.id, classId),
      repository.findUsedRolls(years.to.id),
    ]);
    const moved = await repository.findTargetEnrollments(
      years.to.id,
      students.map((student) => student.studentId),
    );
    return {
      ...years,
      classes,
      students,
      annual,
      approvals: new Set(approvals),
      moved: new Map(moved.map((row) => [row.studentId, row])),
      usedRolls: usedRollMap(usedRolls),
    };
  };

  // The plan of every class with students last year, lowest class first.
  const plan = async (branchId: string, pair: YearPair): Promise<BranchPlan> => {
    const data = await loadClass(branchId, pair, undefined);
    const classIds = new Set(data.students.map((student) => student.classId));
    const classes = data.classes.filter((entry) => classIds.has(entry.id));
    return {
      from: { id: data.from.id, name: data.from.name, endDate: isoDate(data.from.endDate) },
      to: { id: data.to.id, name: data.to.name, startDate: isoDate(data.to.startDate) },
      problems: [],
      classes: classes.map(
        (source) =>
          planClass({
            source,
            classes: data.classes,
            students: data.students,
            annual: data.annual,
            approvals: data.approvals,
            moved: data.moved,
            usedRolls: data.usedRolls,
            options: {},
          }).plan,
      ),
    };
  };

  const classOf = (classes: readonly ClassRow[], classId: string) => {
    const found = classes.find((entry) => entry.id === classId);
    if (!found)
      throw error(404, "PROMOTION_CLASS_NOT_FOUND", "The class was not found in this branch");
    return found;
  };

  type RunInput = YearPair & Readonly<{ classId: string } & ClassOptions>;

  const preview = async (branchId: string, input: RunInput) => {
    const data = await loadClass(branchId, input, input.classId);
    const source = classOf(data.classes, input.classId);
    if (input.targetClassId) {
      const target = data.classes.find((entry) => entry.id === input.targetClassId);
      if (target?.status !== "ACTIVE" || target.id === source.id) {
        throw error(
          422,
          "PROMOTION_INVALID",
          "Choose another active class of this branch as the next class",
        );
      }
    }
    const result = planClass({
      source,
      classes: data.classes,
      students: data.students,
      annual: data.annual,
      approvals: data.approvals,
      moved: data.moved,
      usedRolls: data.usedRolls,
      options: input,
    });
    return { ...data, source, ...result };
  };

  const run = async (
    branchId: string,
    input: RunInput,
    context: AuditContext,
  ): Promise<ClassPlan> => {
    const ready = await preview(branchId, input);
    const { plan: classPlan, moves } = ready;
    if (classPlan.annual === "DRAFT") {
      throw error(
        409,
        "PROMOTION_ANNUAL_NOT_PUBLISHED",
        "Publish this class's annual result first",
      );
    }
    const undecided = classPlan.rows.filter((row) => !row.done && row.action === null);
    if (undecided.length > 0) {
      throw error(
        422,
        "PROMOTION_DECISION_NEEDED",
        "Choose what happens to every student first",
        undecided.map((row) => row.name),
      );
    }
    if (moves.length === 0) {
      throw error(409, "PROMOTION_NOTHING_TO_DO", "Nobody in this class is left to move");
    }
    const sourceSections = (await repository.findSections(ready.from.id)).filter(
      (row: SectionRow) => row.classId === ready.source.id,
    );
    const chosenNext =
      input.targetClassId === undefined || input.targetClassId === ready.source.nextClassId
        ? undefined
        : input.targetClassId;
    await repository.execute(
      {
        branchId,
        from: ready.from,
        to: ready.to,
        sourceClassId: ready.source.id,
        nextClassId: chosenNext,
        sourceSections,
        moves,
      },
      context.actorId,
    );
    await audit("STUDENTS_PROMOTED", branchId, ready.source.id, context, {
      fromYear: ready.from.name,
      toYear: ready.to.name,
      className: ready.source.name,
      nextClass: classPlan.target?.name ?? null,
      promoteAllReason: input.promoteAllReason?.trim() || null,
      counts: classPlan.counts,
      students: classPlan.rows
        .filter((row) => row.action && row.action !== "SKIP")
        .map((row) => ({
          studentNumber: row.studentNumber,
          action: row.action,
          to: row.to
            ? `${row.to.className ?? ""} ${row.to.sectionName ?? ""} ${row.to.rollNumber ?? ""}`.trim()
            : null,
        })),
    });
    return (await preview(branchId, { ...input, decisions: [], promoteAllReason: undefined })).plan;
  };

  const undo = async (
    branchId: string,
    input: YearPair & Readonly<{ classId: string; reason: string }>,
    context: AuditContext,
  ): Promise<ClassPlan> => {
    const years = await yearsOf(branchId, input);
    classOf(await repository.findClasses(branchId), input.classId);
    const rows = await repository.findUndoRows(years.from.id, years.to.id, input.classId);
    if (rows.length === 0) {
      throw error(409, "PROMOTION_NOTHING_TO_UNDO", "Nobody of this class was moved to next year");
    }
    const used = await repository.findUsed(years.to.id, rows);
    if (used.length > 0) {
      throw error(
        409,
        "PROMOTION_IN_USE",
        "Some students already have attendance, marks, bills or subjects in next year",
        used,
      );
    }
    await repository.undo(rows);
    await audit("PROMOTION_UNDONE", branchId, input.classId, context, {
      fromYear: years.from.name,
      toYear: years.to.name,
      reason: input.reason.trim(),
      students: rows.length,
      graduatesRestored: rows.filter((row) => row.graduated).length,
    });
    return (await preview(branchId, { ...input })).plan;
  };

  return {
    plan,
    preview: async (branchId: string, input: RunInput) => (await preview(branchId, input)).plan,
    run,
    undo,
  };
};

const promotionService = createPromotionService();

export type { ClassOptions, PromotionServiceOptions };
export {
  assignRolls,
  createPromotionService,
  nextClassOf,
  planClass,
  prismaPromotionRepository,
  promotionService,
};
