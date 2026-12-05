// Payroll, step 1 (Phase 10.1): salary components and pay scales. They are
// organization-wide (client decision 19, 2026-11-25: salaries are built from
// components per post or employee, and changes carry a date). The server
// checks every rule; these helpers only shape the screen.

type SalaryCalculation = "FIXED" | "PERCENT_OF_BASIC";
type SetupStatus = "ACTIVE" | "INACTIVE";

const BASIC_CODE = "BASIC";

type SalaryComponent = Readonly<{
  id: string;
  code: string;
  name: string;
  isAddition: boolean;
  isProvidentFund: boolean;
  calculation: SalaryCalculation;
  displayOrder: number;
  status: SetupStatus;
  valueCount: number;
  payrollCount: number;
}>;

type ComponentInput = Readonly<{
  code: string;
  name: string;
  isAddition: boolean;
  isProvidentFund: boolean;
  calculation: SalaryCalculation;
  displayOrder: number;
}>;

type ComponentChanges = Partial<Omit<ComponentInput, "code">> & Readonly<{ status?: SetupStatus }>;

type PayScale = Readonly<{
  id: string;
  name: string;
  description: string | null;
  status: SetupStatus;
  valueCount: number;
  assignmentCount: number;
}>;

type PayScaleInput = Readonly<{ name: string; description: string | null }>;
type PayScaleChanges = Partial<PayScaleInput> & Readonly<{ status?: SetupStatus }>;

type SalaryCell = Readonly<{ valueId: string; value: number; effectiveFrom: string }> | null;

// ownValue: an employee's own value over the pay scale's (step 2); null on a pay scale.
type SalaryLine = Readonly<{ component: SalaryComponent; cell: SalaryCell; ownValue?: number | null; amount: number }>;

type SalaryTotals = Readonly<{ basic: number; additions: number; deductions: number; net: number }>;

type SalaryHistoryEntry = Readonly<{
  id: string;
  componentId: string;
  componentName: string;
  calculation: SalaryCalculation;
  value: number;
  effectiveFrom: string;
  createdByName: string | null;
  updatedAt: string;
}>;

type PayScaleDetail = Readonly<{
  payScale: PayScale;
  date: string;
  lines: readonly SalaryLine[];
  totals: SalaryTotals;
  history: readonly SalaryHistoryEntry[];
}>;

type ValueEntry = Readonly<{ componentId: string; value: number }>;

// "1,250.50" in taka.
const taka = (value: number): string =>
  value.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// "Addition · taka", "Deduction · % of basic · PF".
const kindLabel = (component: SalaryComponent): string =>
  [
    component.isAddition ? "Addition" : "Deduction",
    component.calculation === "FIXED" ? "taka" : "% of basic",
    ...(component.isProvidentFund ? ["PF"] : []),
  ].join(" · ");

// A value as typed in a box: "12000" taka or "50%".
const valueText = (component: SalaryComponent, value: number): string =>
  component.calculation === "FIXED" ? taka(value) : `${value}%`;

// The text in each value box, by component id.
type ValueDraft = Readonly<Record<string, string>>;

const draftFrom = (detail: PayScaleDetail): ValueDraft =>
  Object.fromEntries(detail.lines.map((line) => [line.component.id, line.cell ? String(line.cell.value) : ""]));

const valuePattern = /^\d{1,7}(?:\.\d{1,2})?$/;

// The boxes the user changed, or the first problem. Clearing a box that had a
// value is refused: a value is removed from the history instead.
const changedValues = (
  detail: PayScaleDetail,
  draft: ValueDraft,
): Readonly<{ entries: ValueEntry[]; problem: null }> | Readonly<{ entries: null; problem: string }> => {
  const entries: ValueEntry[] = [];
  for (const line of detail.lines) {
    const text = (draft[line.component.id] ?? "").trim();
    const before = line.cell ? String(line.cell.value) : "";
    if (text === before) continue;
    const name = line.component.name;
    if (text === "") {
      return {
        entries: null,
        problem: `${name}: to stop it, enter 0. To undo a value, delete it from the history.`,
      };
    }
    if (!valuePattern.test(text) || Number(text) > 1_000_000) {
      return { entries: null, problem: `${name}: enter a number like 1500 or 12.50.` };
    }
    if (line.component.calculation === "PERCENT_OF_BASIC" && Number(text) > 100) {
      return { entries: null, problem: `${name} is a percent of basic, so it cannot be more than 100.` };
    }
    if (line.cell && Number(text) === line.cell.value) continue;
    entries.push({ componentId: line.component.id, value: Number(text) });
  }
  return { entries, problem: null };
};

export type {
  ComponentChanges,
  ComponentInput,
  PayScale,
  PayScaleChanges,
  PayScaleDetail,
  PayScaleInput,
  SalaryCalculation,
  SalaryCell,
  SalaryComponent,
  SalaryHistoryEntry,
  SalaryLine,
  SalaryTotals,
  SetupStatus,
  ValueDraft,
  ValueEntry,
};
export { BASIC_CODE, changedValues, draftFrom, kindLabel, taka, valueText };
