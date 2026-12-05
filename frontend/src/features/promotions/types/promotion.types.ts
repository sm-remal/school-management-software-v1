// Year-end promotion (docs/PROMOTION.md). The server plans and saves every
// move; these helpers only label the plan and pick sensible default years.

type PromotionAction = "PROMOTE" | "REPEAT" | "GRADUATE" | "SKIP";
type Choice = "PROMOTE" | "REPEAT" | "SKIP";

type PlanRow = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  from: Readonly<{ sectionName: string | null; rollNumber: string | null }>;
  result: Readonly<{ outcome: string; gpa: number; totalMarks: number }> | null;
  promotion: "PROMOTED" | "PROMOTED_ON_APPROVAL" | "NOT_PROMOTED" | null;
  action: PromotionAction | null;
  note: string | null;
  to: Readonly<{
    classId: string | null;
    className: string | null;
    sectionName: string | null;
    rollNumber: string | null;
  }> | null;
  done: boolean;
}>;

type ClassPlan = Readonly<{
  class: Readonly<{ id: string; name: string }>;
  target: Readonly<{ id: string; name: string }> | null;
  targetSource: "NEXT_CLASS" | "DISPLAY_ORDER" | "CHOSEN" | "LAST_CLASS";
  annual: "NONE" | "DRAFT" | "PUBLISHED";
  counts: Readonly<{
    students: number;
    promote: number;
    repeat: number;
    graduate: number;
    skip: number;
    undecided: number;
    done: number;
  }>;
  rows: readonly PlanRow[];
}>;

type BranchPlan = Readonly<{
  from: Readonly<{ id: string; name: string; endDate: string }>;
  to: Readonly<{ id: string; name: string; startDate: string }>;
  problems: readonly string[];
  classes: readonly ClassPlan[];
}>;

type RunInput = Readonly<{
  fromYearId: string;
  toYearId: string;
  classId: string;
  targetClassId?: string | null;
  promoteAllReason?: string;
  decisions?: readonly Readonly<{ studentId: string; action: Choice }>[];
}>;

type YearLike = Readonly<{ id: string; startDate: string; endDate: string; isCurrent: boolean; status: string }>;

const actionLabels: Readonly<Record<PromotionAction, string>> = {
  PROMOTE: "Promote",
  REPEAT: "Repeat the class",
  GRADUATE: "Graduate",
  SKIP: "Skip",
};

const annualLabels: Readonly<Record<ClassPlan["annual"], string>> = {
  NONE: "No annual result",
  DRAFT: "Annual result not published",
  PUBLISHED: "Annual result published",
};

// Last year: the current year. Next year: the first active year that starts
// after it ends.
const defaultYears = (years: readonly YearLike[]): { fromYearId: string | null; toYearId: string | null } => {
  const from = years.find((year) => year.isCurrent) ?? null;
  if (!from) return { fromYearId: null, toYearId: null };
  const to =
    [...years]
      .filter((year) => year.status === "ACTIVE" && year.startDate > from.endDate)
      .sort((left, right) => left.startDate.localeCompare(right.startDate))[0] ?? null;
  return { fromYearId: from.id, toYearId: to?.id ?? null };
};

// A class can be confirmed when its result is not a draft, nobody waits for a
// decision and somebody is left to move.
const readyToRun = (plan: ClassPlan): boolean =>
  plan.annual !== "DRAFT" &&
  plan.counts.undecided === 0 &&
  plan.counts.promote + plan.counts.repeat + plan.counts.graduate > 0;

const toText = (row: PlanRow): string => {
  if (row.action === "GRADUATE") return "Graduates";
  if (!row.to) return "—";
  return [row.to.className, row.to.sectionName ? `section ${row.to.sectionName}` : null, row.to.rollNumber ? `roll ${row.to.rollNumber}` : null]
    .filter(Boolean)
    .join(", ");
};

export type { BranchPlan, Choice, ClassPlan, PlanRow, PromotionAction, RunInput, YearLike };
export { actionLabels, annualLabels, defaultYears, readyToRun, toText };
