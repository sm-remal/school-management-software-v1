// Exam setup (Phase 7.1). The backend is the source of truth for every rule;
// these helpers only shape what the page shows.

type ExamStatus = "DRAFT" | "SCHEDULED" | "ONGOING" | "COMPLETED" | "PUBLISHED" | "CANCELLED";
type ManualExamStatus = "DRAFT" | "SCHEDULED" | "CANCELLED";

type Semester = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  name: string;
  sequence: number;
  startDate: string | null;
  endDate: string | null;
  examCount: number;
}>;

type SemesterInput = Readonly<{
  academicYearId?: string;
  name: string;
  sequence: number;
  startDate: string | null;
  endDate: string | null;
}>;

type ExamType = Readonly<{
  id: string;
  branchId: string | null;
  name: string;
  code: string;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  isGlobal: boolean;
}>;

type NamedRef = Readonly<{ id: string; name: string }>;

type Exam = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  semesterId: string | null;
  classId: string;
  examTypeId: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  status: ExamStatus;
  createdAt: string;
  academicYear: NamedRef;
  semester: (NamedRef & { sequence: number }) | null;
  class: NamedRef;
  examType: NamedRef & { code: string };
  subjectCount: number;
}>;

type CreateExamInput = Readonly<{
  academicYearId: string;
  semesterId: string | null;
  examTypeId: string;
  name: string;
  classIds: readonly string[];
  startDate: string | null;
  endDate: string | null;
}>;

type UpdateExamInput = Readonly<{
  name: string;
  semesterId: string | null;
  examTypeId: string;
  startDate: string | null;
  endDate: string | null;
}>;

type SubjectRole = "COMPULSORY" | "OPTIONAL" | "FOURTH";

type ExamSubject = Readonly<{
  id: string;
  examId: string;
  subjectId: string;
  subject: Readonly<{ id: string; name: string; code: string }>;
  role: SubjectRole | null;
  examDate: string | null;
  startTime: string | null;
  endTime: string | null;
  room: string | null;
  cqFullMarks: number | null;
  mcqFullMarks: number | null;
  fullMarks: number | null;
  passMarks: number | null;
}>;

type ExamSubjectList = Readonly<{
  exam: Readonly<{
    id: string;
    name: string;
    status: ExamStatus;
    startDate: string | null;
    endDate: string | null;
    class: NamedRef;
  }>;
  subjects: readonly ExamSubject[];
  notAdded: readonly Readonly<{ subjectId: string; name: string; code: string; role: SubjectRole }>[];
}>;

type ExamSubjectInput = Readonly<{
  cqFullMarks: number;
  mcqFullMarks: number | null;
  passMarks: number;
  examDate: string | null;
  startTime: string | null;
  endTime: string | null;
  room: string | null;
}>;

const roleLabels: Readonly<Record<SubjectRole, string>> = {
  COMPULSORY: "Compulsory",
  OPTIONAL: "Optional",
  FOURTH: "4th subject",
};

// "CQ 70 + MCQ 30 = 100" or "CQ 100".
const marksLabel = (cq: number | null, mcq: number | null): string => {
  if (cq === null) return "Not set";
  return mcq ? `CQ ${cq} + MCQ ${mcq} = ${cq + mcq}` : `CQ ${cq}`;
};

// Client rule (2026-11-23): pass marks are 33% of full marks, rounded up.
const defaultPassMarks = (fullMarks: number): number => Math.ceil((fullMarks * 33) / 100);

const timeLabel = (start: string | null, end: string | null): string =>
  start && end ? `${start}–${end}` : "Time not set";

const statusLabels: Readonly<Record<ExamStatus, string>> = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  ONGOING: "Ongoing",
  COMPLETED: "Completed",
  PUBLISHED: "Published",
  CANCELLED: "Cancelled",
};

const statusStyles: Readonly<Record<ExamStatus, string>> = {
  DRAFT: "bg-slate-100 text-slate-700",
  SCHEDULED: "bg-blue-100 text-blue-800",
  ONGOING: "bg-amber-100 text-amber-800",
  COMPLETED: "bg-emerald-100 text-emerald-800",
  PUBLISHED: "bg-green-100 text-green-800",
  CANCELLED: "bg-red-100 text-red-700",
};

// Mirrors the backend's allowed manual moves, so the page only offers buttons
// that can work. The server still checks every change.
const statusActions = (status: ExamStatus): readonly { to: ManualExamStatus; label: string }[] => {
  switch (status) {
    case "DRAFT":
      return [
        { to: "SCHEDULED", label: "Schedule" },
        { to: "CANCELLED", label: "Cancel exam" },
      ];
    case "SCHEDULED":
      return [
        { to: "DRAFT", label: "Back to draft" },
        { to: "CANCELLED", label: "Cancel exam" },
      ];
    case "CANCELLED":
      return [{ to: "DRAFT", label: "Reopen as draft" }];
    default:
      return [];
  }
};

const canEditExam = (status: ExamStatus): boolean => status === "DRAFT" || status === "SCHEDULED";
const canDeleteExam = (status: ExamStatus): boolean => status === "DRAFT" || status === "CANCELLED";

const dateRangeLabel = (startDate: string | null, endDate: string | null): string => {
  if (!startDate && !endDate) return "Dates not set";
  if (startDate && endDate) return startDate === endDate ? startDate : `${startDate} to ${endDate}`;
  return startDate ? `From ${startDate}` : `Until ${endDate}`;
};

// Suggests the next unused semester number for the form.
const nextSemesterSequence = (semesters: readonly Semester[]): number =>
  semesters.reduce((highest, semester) => Math.max(highest, semester.sequence), 0) + 1;

export {
  canDeleteExam,
  canEditExam,
  dateRangeLabel,
  defaultPassMarks,
  marksLabel,
  nextSemesterSequence,
  roleLabels,
  statusActions,
  statusLabels,
  statusStyles,
  timeLabel,
};
// Grading scales (7.5): organization-wide, versioned by start date.
type GradeBand = Readonly<{ grade: string; minPercent: number; maxPercent: number; gradePoint: number }>;
type GradeBandInput = Readonly<{ grade: string; minPercent: number; gradePoint: number }>;

type GradingScale = Readonly<{
  id: string;
  name: string;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  isCurrent: boolean;
  inUse: boolean;
  bands: readonly GradeBand[];
}>;

type GradingScaleInput = Readonly<{
  name: string;
  effectiveFrom: string;
  bands: readonly GradeBandInput[];
}>;

const scalePeriodLabel = (scale: Pick<GradingScale, "effectiveFrom" | "effectiveTo">): string => {
  if (scale.effectiveFrom && scale.effectiveTo) return `${scale.effectiveFrom} to ${scale.effectiveTo}`;
  if (scale.effectiveFrom) return `From ${scale.effectiveFrom}`;
  if (scale.effectiveTo) return `Until ${scale.effectiveTo}`;
  return "Always";
};

export { scalePeriodLabel };
export type { GradeBand, GradeBandInput, GradingScale, GradingScaleInput };

export type {
  CreateExamInput,
  Exam,
  ExamStatus,
  ExamSubject,
  ExamSubjectInput,
  ExamSubjectList,
  ExamType,
  ManualExamStatus,
  Semester,
  SemesterInput,
  SubjectRole,
  UpdateExamInput,
};
