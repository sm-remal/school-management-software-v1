import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { nextSequenceValue } from "../../utility/numberSequence";
import type {
  AuditContext,
  CardBranch,
  CardHolder,
  CardRepository,
  CardRow,
  CardSnapshot,
  CardSummary,
  CardYear,
  DraftSnapshot,
  EmployeeCardRow,
  EmployeeSource,
  PrintedCard,
  PrintItem,
  StudentCardList,
  StudentListQuery,
  StudentSource,
} from "./id-card.interface";

// Student and staff ID cards (approved 2026-12-01). See docs/ID_CARDS.md.
// Only active students with an active enrollment and active staff get cards.

const MAX_PRINT = 100;
const SEQUENCE_SCOPE = "ID_CARD";
const transactionOptions = { maxWait: 15_000, timeout: 120_000 } as const;
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);

const cardSelect = {
  id: true,
  branchId: true,
  holderType: true,
  studentId: true,
  employeeId: true,
  academicYearId: true,
  cardNo: true,
  isDuplicate: true,
  printCount: true,
  issuedAt: true,
  replacedAt: true,
  snapshot: true,
} as const;

type CardRecord = Prisma.IdCardGetPayload<{ select: typeof cardSelect }>;

const toRow = (row: CardRecord): CardRow => ({
  ...row,
  holderType: row.holderType as CardHolder,
  snapshot: row.snapshot as unknown as CardSnapshot,
});

const yearSelect = { id: true, branchId: true, name: true, endDate: true } as const;

const cardNumber = (year: number, serial: number): string =>
  `IDC-${year}-${String(serial).padStart(4, "0")}`;

const prismaCardRepository: CardRepository = {
  async findBranch(branchId) {
    const row = await prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        id: true,
        name: true,
        address: true,
        phone: true,
        organization: { select: { name: true } },
      },
    });
    return row
      ? {
          id: row.id,
          name: row.name,
          address: row.address,
          phone: row.phone,
          organizationName: row.organization.name,
        }
      : null;
  },
  findYear: (academicYearId) =>
    prisma.academicYear.findUnique({ where: { id: academicYearId }, select: yearSelect }),
  currentYear: (branchId) =>
    prisma.academicYear.findFirst({ where: { branchId, isCurrent: true }, select: yearSelect }),
  async listStudents(branchId, academicYearId, filters) {
    const rows = await prisma.enrollment.findMany({
      where: {
        branchId,
        academicYearId,
        status: "ACTIVE",
        student: { status: "ACTIVE" },
        ...(filters.classId ? { classId: filters.classId } : {}),
        ...(filters.sectionId ? { sectionId: filters.sectionId } : {}),
        ...(filters.studentIds ? { studentId: { in: [...filters.studentIds] } } : {}),
      },
      select: {
        rollNumber: true,
        class: { select: { name: true, displayOrder: true } },
        section: { select: { name: true } },
        student: {
          select: {
            id: true,
            studentNumber: true,
            fullName: true,
            fullNameBn: true,
            bloodGroup: true,
            photoFileId: true,
            presentAddress: true,
            permanentAddress: true,
            guardians: {
              select: {
                relation: true,
                isPrimary: true,
                guardian: { select: { name: true, phone: true } },
              },
            },
          },
        },
      },
    });
    return rows
      .sort(
        (left, right) =>
          left.class.displayOrder - right.class.displayOrder ||
          left.class.name.localeCompare(right.class.name) ||
          (left.section?.name ?? "").localeCompare(right.section?.name ?? "") ||
          (Number(left.rollNumber) || Number.MAX_SAFE_INTEGER) -
            (Number(right.rollNumber) || Number.MAX_SAFE_INTEGER) ||
          left.student.fullName.localeCompare(right.student.fullName),
      )
      .map((row) => {
        const { guardians } = row.student;
        const father = guardians.find((entry) => entry.relation === "FATHER");
        const phone =
          guardians.find((entry) => entry.isPrimary && entry.guardian.phone)?.guardian.phone ??
          father?.guardian.phone ??
          guardians.find((entry) => entry.guardian.phone)?.guardian.phone ??
          null;
        return {
          studentId: row.student.id,
          studentNumber: row.student.studentNumber,
          fullName: row.student.fullName,
          fullNameBn: row.student.fullNameBn,
          bloodGroup: row.student.bloodGroup,
          hasPhoto: row.student.photoFileId !== null,
          fatherName: father?.guardian.name ?? null,
          guardianPhone: phone,
          address: row.student.presentAddress ?? row.student.permanentAddress,
          className: row.class.name,
          sectionName: row.section?.name ?? null,
          rollNumber: row.rollNumber,
        };
      });
  },
  async listEmployees(branchId, employeeIds) {
    const rows = await prisma.employee.findMany({
      where: {
        branchId,
        status: "ACTIVE",
        ...(employeeIds ? { id: { in: [...employeeIds] } } : {}),
      },
      select: {
        id: true,
        employeeNo: true,
        fullName: true,
        phone: true,
        joiningDate: true,
        bloodGroup: true,
        photoFileId: true,
        designation: { select: { name: true } },
        department: { select: { name: true } },
      },
      orderBy: [{ employeeNo: "asc" }],
    });
    return rows.map((row) => ({
      employeeId: row.id,
      employeeNo: row.employeeNo,
      fullName: row.fullName,
      designationName: row.designation?.name ?? null,
      departmentName: row.department?.name ?? null,
      phone: row.phone,
      joiningDate: row.joiningDate,
      bloodGroup: row.bloodGroup,
      hasPhoto: row.photoFileId !== null,
    }));
  },
  async currentStudentCards(branchId, academicYearId) {
    const rows = await prisma.idCard.findMany({
      where: { branchId, holderType: "STUDENT", academicYearId, replacedAt: null },
      select: cardSelect,
    });
    return rows.map(toRow);
  },
  async currentEmployeeCards(branchId) {
    const rows = await prisma.idCard.findMany({
      where: { branchId, holderType: "EMPLOYEE", replacedAt: null },
      select: cardSelect,
    });
    return rows.map(toRow);
  },
  async findCard(cardId) {
    const row = await prisma.idCard.findUnique({ where: { id: cardId }, select: cardSelect });
    return row ? toRow(row) : null;
  },
  async printCards(branchId, year, items, actorId) {
    return prisma.$transaction(async (tx) => {
      const printed: CardRow[] = [];
      for (const item of items) {
        if (item.cardId) {
          const current = await tx.idCard.findUniqueOrThrow({
            where: { id: item.cardId },
            select: { cardNo: true, isDuplicate: true },
          });
          const row = await tx.idCard.update({
            where: { id: item.cardId },
            data: {
              printCount: { increment: 1 },
              snapshot: { ...item.snapshot, ...current } as Prisma.InputJsonValue,
            },
            select: cardSelect,
          });
          printed.push(toRow(row));
          continue;
        }
        const cardNo = cardNumber(
          year,
          await nextSequenceValue(tx, SEQUENCE_SCOPE, branchId, String(year)),
        );
        const row = await tx.idCard.create({
          data: {
            branchId,
            holderType: item.holderType,
            studentId: item.studentId,
            employeeId: item.employeeId,
            academicYearId: item.academicYearId,
            cardNo,
            validUntil: item.validUntil,
            snapshot: { ...item.snapshot, cardNo, isDuplicate: false } as Prisma.InputJsonValue,
            printCount: 1,
            issuedById: actorId,
          },
          select: cardSelect,
        });
        printed.push(toRow(row));
      }
      return printed;
    }, transactionOptions);
  },
  async replaceCard(card, year, reason, actorId) {
    return prisma.$transaction(async (tx) => {
      const replaced = await tx.idCard.updateMany({
        where: { id: card.id, replacedAt: null },
        data: { replacedAt: new Date(), replacedById: actorId, replacementReason: reason },
      });
      if (replaced.count !== 1) return null;
      const previous = await tx.idCard.findUniqueOrThrow({
        where: { id: card.id },
        select: { validUntil: true },
      });
      const cardNo = cardNumber(
        year,
        await nextSequenceValue(tx, SEQUENCE_SCOPE, card.branchId, String(year)),
      );
      const row = await tx.idCard.create({
        data: {
          branchId: card.branchId,
          holderType: card.holderType,
          studentId: card.studentId,
          employeeId: card.employeeId,
          academicYearId: card.academicYearId,
          cardNo,
          validUntil: previous.validUntil,
          isDuplicate: true,
          snapshot: { ...card.snapshot, cardNo, isDuplicate: true } as Prisma.InputJsonValue,
          issuedById: actorId,
        },
        select: cardSelect,
      });
      return toRow(row);
    }, transactionOptions);
  },
};

// ------------------------------------------------------------ pure helpers

const summary = (card: CardRow | undefined): CardSummary | null =>
  card
    ? {
        id: card.id,
        cardNo: card.cardNo,
        isDuplicate: card.isDuplicate,
        printCount: card.printCount,
        issuedAt: card.issuedAt.toISOString(),
      }
    : null;

const branchPart = (branch: CardBranch) => ({
  organizationName: branch.organizationName,
  branchName: branch.name,
  branchAddress: branch.address,
  branchPhone: branch.phone,
});

const studentSnapshot = (
  branch: CardBranch,
  year: CardYear,
  student: StudentSource,
): DraftSnapshot => ({
  holderType: "STUDENT",
  ...branchPart(branch),
  studentNumber: student.studentNumber,
  fullName: student.fullName,
  fullNameBn: student.fullNameBn,
  bloodGroup: student.bloodGroup,
  academicYearName: year.name,
  className: student.className,
  sectionName: student.sectionName,
  rollNumber: student.rollNumber,
  fatherName: student.fatherName,
  guardianPhone: student.guardianPhone,
  address: student.address,
  validUntil: isoDate(year.endDate),
});

const employeeSnapshot = (branch: CardBranch, employee: EmployeeSource): DraftSnapshot => ({
  holderType: "EMPLOYEE",
  ...branchPart(branch),
  employeeNo: employee.employeeNo,
  fullName: employee.fullName,
  designationName: employee.designationName,
  departmentName: employee.departmentName,
  phone: employee.phone,
  joiningDate: employee.joiningDate ? isoDate(employee.joiningDate) : null,
  bloodGroup: employee.bloodGroup,
});

const toPrinted = (row: CardRow, holderId: string, hasPhoto: boolean): PrintedCard => ({
  id: row.id,
  holderId,
  hasPhoto,
  printCount: row.printCount,
  snapshot: row.snapshot,
});

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string) =>
  new AppError(status, message, { code });

const isUniqueConflict = (value: unknown): boolean =>
  value instanceof Prisma.PrismaClientKnownRequestError && value.code === "P2002";

const busy = () =>
  error(409, "ID_CARD_BUSY", "Someone else is printing these cards. Please try again.");

// ---------------------------------------------------------------- service

type CardServiceOptions = Readonly<{
  repository?: CardRepository;
  audit?: AuditServiceOptions;
  today?: () => string;
}>;

const createIdCardService = (options: CardServiceOptions = {}) => {
  const repository = options.repository ?? prismaCardRepository;
  const today =
    options.today ??
    (() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));
  const thisYear = () => Number(today().slice(0, 4));

  const audit = (
    action: string,
    module: "students" | "employees",
    context: AuditContext,
    branchId: string,
    entityId: string | null,
    after: Record<string, unknown>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module,
        branchId,
        entityType: "IdCard",
        entityId,
        afterData: after,
      },
      options.audit,
    );

  // One event for the new cards and one for the reprints in a batch.
  const auditPrint = async (
    module: "students" | "employees",
    context: AuditContext,
    branchId: string,
    rows: readonly CardRow[],
  ) => {
    const first = rows.filter((row) => row.printCount === 1).map((row) => row.cardNo);
    const again = rows.filter((row) => row.printCount > 1).map((row) => row.cardNo);
    if (first.length > 0) {
      await audit("ID_CARD_PRINTED", module, context, branchId, null, { cards: first });
    }
    if (again.length > 0) {
      await audit("ID_CARD_REPRINTED", module, context, branchId, null, { cards: again });
    }
  };

  const branchOf = async (branchId: string) => {
    const branch = await repository.findBranch(branchId);
    if (!branch) throw error(404, "BRANCH_NOT_FOUND", "The branch was not found");
    return branch;
  };

  const yearOf = async (branchId: string, academicYearId: string | null) => {
    const year = academicYearId
      ? await repository.findYear(academicYearId)
      : await repository.currentYear(branchId);
    if (!year || year.branchId !== branchId) {
      throw error(
        404,
        "ACADEMIC_YEAR_NOT_FOUND",
        academicYearId
          ? "The academic year was not found in this branch"
          : "This branch has no current academic year",
      );
    }
    return year;
  };

  const runPrint = async (
    branchId: string,
    items: readonly PrintItem[],
    actorId: string | null,
  ) => {
    try {
      return await repository.printCards(branchId, thisYear(), items, actorId);
    } catch (caught) {
      // Two people printing the same new card at once.
      if (isUniqueConflict(caught)) throw busy();
      throw caught;
    }
  };

  const listStudents = async (
    branchId: string,
    query: StudentListQuery,
  ): Promise<StudentCardList> => {
    await branchOf(branchId);
    const year = await yearOf(branchId, query.academicYearId);
    const [students, cards] = await Promise.all([
      repository.listStudents(branchId, year.id, {
        classId: query.classId,
        sectionId: query.sectionId,
        studentIds: null,
      }),
      repository.currentStudentCards(branchId, year.id),
    ]);
    const cardBy = new Map(cards.map((card) => [card.studentId, card]));
    return {
      academicYear: { id: year.id, name: year.name, validUntil: isoDate(year.endDate) },
      students: students.map((student) => ({
        studentId: student.studentId,
        studentNumber: student.studentNumber,
        fullName: student.fullName,
        className: student.className,
        sectionName: student.sectionName,
        rollNumber: student.rollNumber,
        hasPhoto: student.hasPhoto,
        card: summary(cardBy.get(student.studentId)),
      })),
    };
  };

  const listEmployees = async (branchId: string): Promise<readonly EmployeeCardRow[]> => {
    await branchOf(branchId);
    const [employees, cards] = await Promise.all([
      repository.listEmployees(branchId, null),
      repository.currentEmployeeCards(branchId),
    ]);
    const cardBy = new Map(cards.map((card) => [card.employeeId, card]));
    return employees.map((employee) => ({
      employeeId: employee.employeeId,
      employeeNo: employee.employeeNo,
      fullName: employee.fullName,
      designationName: employee.designationName,
      departmentName: employee.departmentName,
      hasPhoto: employee.hasPhoto,
      card: summary(cardBy.get(employee.employeeId)),
    }));
  };

  const tooMany = (count: number) => {
    if (count > MAX_PRINT) {
      throw error(400, "ID_CARD_TOO_MANY", `Print at most ${MAX_PRINT} cards at a time`);
    }
  };

  const printStudents = async (
    branchId: string,
    input: Readonly<{ academicYearId: string | null; studentIds: readonly string[] }>,
    context: AuditContext,
  ): Promise<readonly PrintedCard[]> => {
    const ids = [...new Set(input.studentIds)];
    tooMany(ids.length);
    const branch = await branchOf(branchId);
    const year = await yearOf(branchId, input.academicYearId);
    const students = await repository.listStudents(branchId, year.id, {
      classId: null,
      sectionId: null,
      studentIds: ids,
    });
    if (students.length !== ids.length) {
      throw error(
        409,
        "ID_CARD_NOT_ALLOWED",
        "Some students are not active in this academic year. Refresh the list and try again.",
      );
    }
    const cardBy = new Map(
      (await repository.currentStudentCards(branchId, year.id)).map((card) => [
        card.studentId,
        card,
      ]),
    );
    const rows = await runPrint(
      branchId,
      students.map((student) => ({
        cardId: cardBy.get(student.studentId)?.id ?? null,
        holderType: "STUDENT",
        studentId: student.studentId,
        employeeId: null,
        academicYearId: year.id,
        validUntil: year.endDate,
        snapshot: studentSnapshot(branch, year, student),
      })),
      context.actorId,
    );
    await auditPrint("students", context, branchId, rows);
    const withPhoto = new Set(students.filter((s) => s.hasPhoto).map((s) => s.studentId));
    return rows.map((row) => {
      const holderId = row.studentId ?? "";
      return toPrinted(row, holderId, withPhoto.has(holderId));
    });
  };

  const printEmployees = async (
    branchId: string,
    input: Readonly<{ employeeIds: readonly string[] }>,
    context: AuditContext,
  ): Promise<readonly PrintedCard[]> => {
    const ids = [...new Set(input.employeeIds)];
    tooMany(ids.length);
    const branch = await branchOf(branchId);
    const employees = await repository.listEmployees(branchId, ids);
    if (employees.length !== ids.length) {
      throw error(
        409,
        "ID_CARD_NOT_ALLOWED",
        "Some staff members are not active in this branch. Refresh the list and try again.",
      );
    }
    const cardBy = new Map(
      (await repository.currentEmployeeCards(branchId)).map((card) => [card.employeeId, card]),
    );
    const rows = await runPrint(
      branchId,
      employees.map((employee) => ({
        cardId: cardBy.get(employee.employeeId)?.id ?? null,
        holderType: "EMPLOYEE",
        studentId: null,
        employeeId: employee.employeeId,
        academicYearId: null,
        validUntil: null,
        snapshot: employeeSnapshot(branch, employee),
      })),
      context.actorId,
    );
    await auditPrint("employees", context, branchId, rows);
    const withPhoto = new Set(employees.filter((e) => e.hasPhoto).map((e) => e.employeeId));
    return rows.map((row) => {
      const holderId = row.employeeId ?? "";
      return toPrinted(row, holderId, withPhoto.has(holderId));
    });
  };

  // A lost or damaged card: the old number stops being current and a
  // duplicate gets a new number. It is printed like any other card.
  const replace = async (
    branchId: string,
    holderType: CardHolder,
    cardId: string,
    reason: string,
    context: AuditContext,
  ): Promise<CardSummary> => {
    const card = await repository.findCard(cardId);
    if (!card || card.branchId !== branchId || card.holderType !== holderType) {
      throw error(404, "ID_CARD_NOT_FOUND", "The ID card was not found");
    }
    if (card.replacedAt) {
      throw error(409, "ID_CARD_REPLACED", "This card was already replaced");
    }
    let replacement: CardRow | null;
    try {
      replacement = await repository.replaceCard(card, thisYear(), reason.trim(), context.actorId);
    } catch (caught) {
      if (isUniqueConflict(caught)) throw busy();
      throw caught;
    }
    if (!replacement) throw error(409, "ID_CARD_REPLACED", "This card was already replaced");
    await audit(
      "ID_CARD_REPLACED",
      holderType === "STUDENT" ? "students" : "employees",
      context,
      branchId,
      replacement.id,
      { previous: card.cardNo, card: replacement.cardNo, reason: reason.trim() },
    );
    return summary(replacement) as CardSummary;
  };

  return { listEmployees, listStudents, printEmployees, printStudents, replace };
};

const idCardService = createIdCardService();

export type { CardServiceOptions };
export {
  createIdCardService,
  employeeSnapshot,
  idCardService,
  MAX_PRINT,
  prismaCardRepository,
  studentSnapshot,
};
