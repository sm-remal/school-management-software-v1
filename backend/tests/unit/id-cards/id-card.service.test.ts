import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  CardRepository,
  CardRow,
  CardSnapshot,
  EmployeeSource,
  StudentSource,
} from "../../../src/modules/id-cards/id-card.interface";
import router from "../../../src/modules/id-cards/id-card.routes";
import { createIdCardService } from "../../../src/modules/id-cards/id-card.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const student = (id: string, overrides: Partial<StudentSource> = {}): StudentSource => ({
  studentId: id,
  studentNumber: `MUGDA-26-${id}`,
  fullName: `Student ${id}`,
  fullNameBn: null,
  bloodGroup: "B+",
  hasPhoto: true,
  fatherName: "Karim",
  guardianPhone: "01700000000",
  address: "Mugda, Dhaka",
  className: "Class 4",
  sectionName: "A",
  rollNumber: "7",
  ...overrides,
});

const employee: EmployeeSource = {
  employeeId: "e1",
  employeeNo: "T-1001",
  fullName: "Abdul Hai",
  designationName: "Assistant Teacher",
  departmentName: "Academic",
  phone: "01800000000",
  joiningDate: new Date("2020-01-05T00:00:00.000Z"),
  bloodGroup: "O+",
  hasPhoto: false,
};

const setup = (students: readonly StudentSource[] = [student("s1"), student("s2")]) => {
  const cards = new Map<string, CardRow>();
  const events: PersistedAuditEvent[] = [];
  let serial = 0;
  const year = {
    id: "y1",
    branchId: "b1",
    name: "2026",
    endDate: new Date("2026-12-31T00:00:00.000Z"),
  };
  const current = (filter: (card: CardRow) => boolean) =>
    [...cards.values()].filter((card) => !card.replacedAt && filter(card));
  const repository: CardRepository = {
    findBranch: async (id) =>
      id === "b1"
        ? { id, name: "Mugda", address: "Mugda, Dhaka", phone: "0123", organizationName: "MF" }
        : null,
    findYear: async (id) => (id === "y1" ? year : null),
    currentYear: async (branchId) => (branchId === "b1" ? year : null),
    listStudents: async (_branchId, _yearId, filters) =>
      filters.studentIds
        ? students.filter((entry) => filters.studentIds?.includes(entry.studentId))
        : students,
    listEmployees: async (_branchId, ids) =>
      ids ? [employee].filter((entry) => ids.includes(entry.employeeId)) : [employee],
    currentStudentCards: async (_branchId, yearId) =>
      current((card) => card.academicYearId === yearId),
    currentEmployeeCards: async () => current((card) => card.holderType === "EMPLOYEE"),
    findCard: async (id) => cards.get(id) ?? null,
    printCards: async (branchId, printYear, items) =>
      items.map((item) => {
        const existing = item.cardId ? cards.get(item.cardId) : undefined;
        if (existing) {
          const row: CardRow = {
            ...existing,
            printCount: existing.printCount + 1,
            snapshot: {
              ...item.snapshot,
              cardNo: existing.cardNo,
              isDuplicate: existing.isDuplicate,
            } as CardSnapshot,
          };
          cards.set(row.id, row);
          return row;
        }
        serial += 1;
        const cardNo = `IDC-${printYear}-000${serial}`;
        const row: CardRow = {
          id: `c${serial}`,
          branchId,
          holderType: item.holderType,
          studentId: item.studentId,
          employeeId: item.employeeId,
          academicYearId: item.academicYearId,
          cardNo,
          isDuplicate: false,
          printCount: 1,
          issuedAt: new Date(),
          replacedAt: null,
          snapshot: { ...item.snapshot, cardNo, isDuplicate: false } as CardSnapshot,
        };
        cards.set(row.id, row);
        return row;
      }),
    replaceCard: async (card, printYear) => {
      if (cards.get(card.id)?.replacedAt) return null;
      cards.set(card.id, { ...card, replacedAt: new Date() });
      serial += 1;
      const cardNo = `IDC-${printYear}-000${serial}`;
      const row: CardRow = {
        ...card,
        id: `c${serial}`,
        cardNo,
        isDuplicate: true,
        printCount: 0,
        snapshot: { ...card.snapshot, cardNo, isDuplicate: true },
      };
      cards.set(row.id, row);
      return row;
    },
  };
  const service = createIdCardService({
    repository,
    today: () => "2026-12-01",
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, events, cards };
};

describe("ID card service", () => {
  it("numbers new student cards, then reprints them with the same number", async () => {
    const { service, events } = setup();
    const first = await service.printStudents(
      "b1",
      { academicYearId: null, studentIds: ["s1", "s2"] },
      context,
    );
    assert.deepEqual(
      first.map((card) => [card.holderId, card.snapshot.cardNo, card.printCount]),
      [
        ["s1", "IDC-2026-0001", 1],
        ["s2", "IDC-2026-0002", 1],
      ],
    );
    const snapshot = first[0]?.snapshot;
    assert.ok(snapshot?.holderType === "STUDENT");
    assert.equal(snapshot.validUntil, "2026-12-31");
    assert.equal(snapshot.className, "Class 4");
    assert.equal(snapshot.guardianPhone, "01700000000");

    const again = await service.printStudents(
      "b1",
      { academicYearId: "y1", studentIds: ["s1"] },
      context,
    );
    assert.equal(again[0]?.snapshot.cardNo, "IDC-2026-0001");
    assert.equal(again[0]?.printCount, 2);
    assert.deepEqual(
      events.map((event) => [event.action, event.afterData]),
      [
        ["ID_CARD_PRINTED", { cards: ["IDC-2026-0001", "IDC-2026-0002"] }],
        ["ID_CARD_REPRINTED", { cards: ["IDC-2026-0001"] }],
      ],
    );

    const list = await service.listStudents("b1", {
      academicYearId: null,
      classId: null,
      sectionId: null,
    });
    assert.equal(list.academicYear.validUntil, "2026-12-31");
    assert.equal(list.students[0]?.card?.printCount, 2);
  });

  it("refuses students who are not active in the year and too many at once", async () => {
    const { service } = setup();
    await assert.rejects(
      service.printStudents("b1", { academicYearId: null, studentIds: ["s1", "gone"] }, context),
      hasCode("ID_CARD_NOT_ALLOWED"),
    );
    await assert.rejects(
      service.printStudents(
        "b1",
        { academicYearId: null, studentIds: Array.from({ length: 101 }, (_, i) => `s${i}`) },
        context,
      ),
      hasCode("ID_CARD_TOO_MANY"),
    );
    await assert.rejects(
      service.listStudents("b1", { academicYearId: "other", classId: null, sectionId: null }),
      hasCode("ACADEMIC_YEAR_NOT_FOUND"),
    );
  });

  it("replaces a lost card with a duplicate under a new number", async () => {
    const { service, events } = setup();
    const [card] = await service.printStudents(
      "b1",
      { academicYearId: null, studentIds: ["s1"] },
      context,
    );
    assert.ok(card);
    await assert.rejects(
      service.replace("b1", "EMPLOYEE", card.id, "Lost", context),
      hasCode("ID_CARD_NOT_FOUND"),
    );
    const replacement = await service.replace(
      "b1",
      "STUDENT",
      card.id,
      " Lost on the bus ",
      context,
    );
    assert.equal(replacement.cardNo, "IDC-2026-0002");
    assert.equal(replacement.isDuplicate, true);
    await assert.rejects(
      service.replace("b1", "STUDENT", card.id, "Lost", context),
      hasCode("ID_CARD_REPLACED"),
    );
    const [printed] = await service.printStudents(
      "b1",
      { academicYearId: null, studentIds: ["s1"] },
      context,
    );
    assert.equal(printed?.snapshot.cardNo, "IDC-2026-0002");
    assert.equal(printed?.snapshot.isDuplicate, true);
    assert.equal(printed?.printCount, 1);
    assert.deepEqual(events.at(-2)?.afterData, {
      previous: "IDC-2026-0001",
      card: "IDC-2026-0002",
      reason: "Lost on the bus",
    });
  });

  it("prints staff cards", async () => {
    const { service, events } = setup();
    const [card] = await service.printEmployees("b1", { employeeIds: ["e1"] }, context);
    assert.equal(card?.holderId, "e1");
    assert.equal(card?.hasPhoto, false);
    assert.ok(card?.snapshot.holderType === "EMPLOYEE");
    assert.equal(card.snapshot.designationName, "Assistant Teacher");
    assert.equal(card.snapshot.joiningDate, "2020-01-05");
    assert.equal(card.snapshot.bloodGroup, "O+");
    assert.equal(events[0]?.module, "employees");
    const list = await service.listEmployees("b1");
    assert.equal(list[0]?.card?.cardNo, "IDC-2026-0001");
    await assert.rejects(
      service.printEmployees("b1", { employeeIds: ["e9"] }, context),
      hasCode("ID_CARD_NOT_ALLOWED"),
    );
  });

  it("registers its routes", () => {
    const paths = router.stack.map((layer) => layer.route?.path);
    assert.equal(paths.length, 6);
    assert.ok(paths.includes("/branches/:branchId/employees/cards/:cardId/replace"));
  });
});
