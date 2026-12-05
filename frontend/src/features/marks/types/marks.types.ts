// Marks entry (Phase 7.4). The backend checks every rule; these helpers only
// shape what the page shows and catch typing mistakes early.

type SheetStatus = "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "LOCKED";
type SubjectRole = "COMPULSORY" | "OPTIONAL" | "FOURTH";

type SheetSummary = Readonly<{
  section: Readonly<{ id: string; name: string; classTeacherName: string | null }>;
  subject: Readonly<{ id: string; name: string; code: string | null; role: SubjectRole }>;
  examDate: string | null;
  students: number;
  entered: number;
  absent: number;
  status: SheetStatus;
  canEnter: boolean;
  canLock: boolean;
  canUnlock: boolean;
}>;

type ExamRef = Readonly<{ id: string; name: string; status: string; className: string }>;

type SheetOverview = Readonly<{ exam: ExamRef; sheets: readonly SheetSummary[] }>;

type SheetStudent = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  cqMarks: number | null;
  mcqMarks: number | null;
  totalMarks: number | null;
  isAbsent: boolean;
  remarks: string | null;
  entered: boolean;
}>;

type MarkSheet = SheetSummary &
  Readonly<{
    exam: ExamRef;
    cqFullMarks: number;
    mcqFullMarks: number | null;
    fullMarks: number;
    passMarks: number;
    closedReason: string | null;
    enteredByName: string | null;
    verifiedByName: string | null;
    lockedAt: string | null;
    rows: readonly SheetStudent[];
  }>;

type MarkEntry = Readonly<{
  studentId: string;
  cqMarks: number | null;
  mcqMarks: number | null;
  isAbsent: boolean;
  remarks: string | null;
}>;

// One editable row; the inputs hold text until saved.
type RowForm = { cq: string; mcq: string; isAbsent: boolean; remarks: string };

const statusLabels: Readonly<Record<SheetStatus, string>> = {
  NOT_STARTED: "Not started",
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  LOCKED: "Locked",
};

const statusStyles: Readonly<Record<SheetStatus, string>> = {
  NOT_STARTED: "bg-muted text-muted-foreground",
  DRAFT: "bg-amber-100 text-amber-900",
  SUBMITTED: "bg-blue-100 text-blue-900",
  LOCKED: "bg-green-100 text-green-800",
};

const roleLabels: Readonly<Record<SubjectRole, string>> = {
  COMPULSORY: "",
  OPTIONAL: "Optional",
  FOURTH: "4th subject",
};

const rowFormFrom = (row: SheetStudent): RowForm => ({
  cq: row.cqMarks === null ? "" : String(row.cqMarks),
  mcq: row.mcqMarks === null ? "" : String(row.mcqMarks),
  isAbsent: row.isAbsent,
  remarks: row.remarks ?? "",
});

const marksPattern = /^\d+(?:\.\d{1,2})?$/;

const parseMarks = (text: string, full: number, label: string): number | null | string => {
  const value = text.trim();
  if (value === "") return null;
  if (!marksPattern.test(value)) return `${label}: use a number with at most two decimals`;
  if (Number(value) > full) return `${label}: at most ${full}`;
  return Number(value);
};

// Turns one row into what the API expects, or a problem to show.
const entryFrom = (
  studentId: string,
  form: RowForm,
  split: Readonly<{ cqFullMarks: number; mcqFullMarks: number | null }>,
): MarkEntry | string => {
  const remarks = form.remarks.trim() || null;
  if (form.isAbsent) return { studentId, cqMarks: null, mcqMarks: null, isAbsent: true, remarks };
  const cq = parseMarks(form.cq, split.cqFullMarks, "CQ");
  if (typeof cq === "string") return cq;
  let mcq: number | null | string = null;
  if (split.mcqFullMarks === null) {
    if (form.mcq.trim() !== "") return "This subject has no MCQ part";
  } else {
    mcq = parseMarks(form.mcq, split.mcqFullMarks, "MCQ");
    if (typeof mcq === "string") return mcq;
  }
  if (cq === null && mcq !== null) return "Enter the CQ marks too";
  if (cq !== null && split.mcqFullMarks !== null && mcq === null) return "Enter the MCQ marks too";
  return { studentId, cqMarks: cq, mcqMarks: mcq, isAbsent: false, remarks };
};

// The total shown while typing; null until the row is complete.
const totalOf = (entry: MarkEntry | string): number | null =>
  typeof entry === "string" || entry.cqMarks === null
    ? null
    : (Math.round(entry.cqMarks * 100) + Math.round((entry.mcqMarks ?? 0) * 100)) / 100;

const sameEntry = (row: SheetStudent, entry: MarkEntry): boolean =>
  row.isAbsent === entry.isAbsent &&
  row.cqMarks === entry.cqMarks &&
  row.mcqMarks === entry.mcqMarks &&
  (row.remarks ?? null) === entry.remarks;

export { entryFrom, roleLabels, rowFormFrom, sameEntry, statusLabels, statusStyles, totalOf };
export type { MarkEntry, MarkSheet, RowForm, SheetOverview, SheetStatus, SheetStudent, SheetSummary, SubjectRole };
