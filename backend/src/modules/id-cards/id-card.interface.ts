// Student and staff ID cards (approved 2026-12-01). See docs/ID_CARDS.md.
// - CR80 portrait cards, eight on an A4 page, front and back, printed from
//   the browser.
// - A student has one current card per academic year, a staff member one
//   current card. Printing again reuses the card and refreshes what it shows;
//   a lost card is replaced by a new number marked duplicate.
// - Numbers are IDC-YYYY-NNNN per branch. Student cards need students.update,
//   staff cards employees.update.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type CardHolder = "STUDENT" | "EMPLOYEE";

type CardBranch = Readonly<{
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  organizationName: string;
}>;

type CardYear = Readonly<{
  id: string;
  branchId: string;
  name: string;
  endDate: Date;
}>;

// An active student with an active enrollment in the year.
type StudentSource = Readonly<{
  studentId: string;
  studentNumber: string;
  fullName: string;
  fullNameBn: string | null;
  bloodGroup: string | null;
  hasPhoto: boolean;
  fatherName: string | null;
  guardianPhone: string | null;
  address: string | null;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
}>;

type EmployeeSource = Readonly<{
  employeeId: string;
  employeeNo: string;
  fullName: string;
  designationName: string | null;
  departmentName: string | null;
  phone: string | null;
  joiningDate: Date | null;
  bloodGroup: string | null;
  hasPhoto: boolean;
}>;

type CardCommon = Readonly<{
  cardNo: string;
  isDuplicate: boolean;
  organizationName: string;
  branchName: string;
  branchAddress: string | null;
  branchPhone: string | null;
}>;

type StudentCardSnapshot = CardCommon &
  Readonly<{
    holderType: "STUDENT";
    studentNumber: string;
    fullName: string;
    fullNameBn: string | null;
    bloodGroup: string | null;
    academicYearName: string;
    className: string;
    sectionName: string | null;
    rollNumber: string | null;
    fatherName: string | null;
    guardianPhone: string | null;
    address: string | null;
    validUntil: string;
  }>;

type EmployeeCardSnapshot = CardCommon &
  Readonly<{
    holderType: "EMPLOYEE";
    employeeNo: string;
    fullName: string;
    designationName: string | null;
    departmentName: string | null;
    phone: string | null;
    joiningDate: string | null;
    bloodGroup: string | null;
  }>;

// What the card printed last.
type CardSnapshot = StudentCardSnapshot | EmployeeCardSnapshot;

// The snapshot before the card has a number.
type DraftSnapshot =
  | Omit<StudentCardSnapshot, "cardNo" | "isDuplicate">
  | Omit<EmployeeCardSnapshot, "cardNo" | "isDuplicate">;

type CardRow = Readonly<{
  id: string;
  branchId: string;
  holderType: CardHolder;
  studentId: string | null;
  employeeId: string | null;
  academicYearId: string | null;
  cardNo: string;
  isDuplicate: boolean;
  printCount: number;
  issuedAt: Date;
  replacedAt: Date | null;
  snapshot: CardSnapshot;
}>;

// One card to print: an existing current card, or a new one to number.
type PrintItem = Readonly<{
  cardId: string | null;
  holderType: CardHolder;
  studentId: string | null;
  employeeId: string | null;
  academicYearId: string | null;
  validUntil: Date | null;
  snapshot: DraftSnapshot;
}>;

type CardRepository = Readonly<{
  findBranch(branchId: string): Promise<CardBranch | null>;
  findYear(academicYearId: string): Promise<CardYear | null>;
  currentYear(branchId: string): Promise<CardYear | null>;
  listStudents(
    branchId: string,
    academicYearId: string,
    filters: Readonly<{
      classId: string | null;
      sectionId: string | null;
      studentIds: readonly string[] | null;
    }>,
  ): Promise<readonly StudentSource[]>;
  listEmployees(
    branchId: string,
    employeeIds: readonly string[] | null,
  ): Promise<readonly EmployeeSource[]>;
  // Cards not yet replaced.
  currentStudentCards(branchId: string, academicYearId: string): Promise<readonly CardRow[]>;
  currentEmployeeCards(branchId: string): Promise<readonly CardRow[]>;
  findCard(cardId: string): Promise<CardRow | null>;
  // In one transaction: numbers the new cards (IDC-<year>-NNNN), counts a
  // print on every card and stores what it printed. Rows come back in order.
  printCards(
    branchId: string,
    year: number,
    items: readonly PrintItem[],
    actorId: string | null,
  ): Promise<readonly CardRow[]>;
  // Marks the card replaced and numbers a duplicate in its place; null when it
  // was already replaced.
  replaceCard(
    card: CardRow,
    year: number,
    reason: string,
    actorId: string | null,
  ): Promise<CardRow | null>;
}>;

type CardSummary = Readonly<{
  id: string;
  cardNo: string;
  isDuplicate: boolean;
  printCount: number;
  issuedAt: string;
}>;

type StudentCardRow = Readonly<{
  studentId: string;
  studentNumber: string;
  fullName: string;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
  hasPhoto: boolean;
  card: CardSummary | null;
}>;

type EmployeeCardRow = Readonly<{
  employeeId: string;
  employeeNo: string;
  fullName: string;
  designationName: string | null;
  departmentName: string | null;
  hasPhoto: boolean;
  card: CardSummary | null;
}>;

type StudentCardList = Readonly<{
  academicYear: Readonly<{ id: string; name: string; validUntil: string }>;
  students: readonly StudentCardRow[];
}>;

// A card ready to print; the browser loads the photo by holderId.
type PrintedCard = Readonly<{
  id: string;
  holderId: string;
  hasPhoto: boolean;
  printCount: number;
  snapshot: CardSnapshot;
}>;

type StudentListQuery = Readonly<{
  academicYearId: string | null;
  classId: string | null;
  sectionId: string | null;
}>;

export type {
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
  EmployeeCardSnapshot,
  EmployeeSource,
  PrintedCard,
  PrintItem,
  StudentCardList,
  StudentCardRow,
  StudentCardSnapshot,
  StudentListQuery,
  StudentSource,
};
