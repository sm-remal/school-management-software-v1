// Payroll, step 2 (Phase 10.2): giving employees a pay scale from a date, with
// optional own values (client decision 19, 2026-11-25). Per branch. The
// server checks every rule; these helpers only shape the screen.

import type {
  PayScale,
  SalaryComponent,
  SalaryLine,
  SalaryTotals,
} from "@/features/salary-setup/types/salary-setup.types";

type EmployeeSummary = Readonly<{
  id: string;
  employeeNo: string;
  fullName: string;
  employeeType: "TEACHER" | "STAFF";
  designationName: string | null;
  departmentName: string | null;
  status: "ACTIVE" | "INACTIVE";
  joiningDate: string | null;
}>;

type CurrentSalary = Readonly<{
  assignmentId: string;
  payScaleId: string;
  payScaleName: string;
  effectiveFrom: string;
  ownValueCount: number;
  totals: SalaryTotals;
}>;

type SalaryOverviewRow = Readonly<{
  employee: EmployeeSummary;
  current: CurrentSalary | null;
  nextFrom: string | null;
}>;

type SalaryOverview = Readonly<{
  date: string;
  rows: readonly SalaryOverviewRow[];
  summary: Readonly<{ employees: number; withSalary: number; withoutSalary: number; totalNet: number }>;
  payScales: readonly PayScale[];
}>;

type AssignmentHistoryEntry = Readonly<{
  id: string;
  payScaleId: string;
  payScaleName: string;
  effectiveFrom: string;
  note: string | null;
  ownValues: readonly Readonly<{ componentId: string; componentName: string; text: string }>[];
  createdByName: string | null;
  createdAt: string;
}>;

type EmployeeSalary = Readonly<{
  employee: EmployeeSummary;
  date: string;
  current: CurrentSalary | null;
  lines: readonly SalaryLine[];
  history: readonly AssignmentHistoryEntry[];
  payScales: readonly PayScale[];
  components: readonly SalaryComponent[];
}>;

type SalaryPreview = Readonly<{
  date: string;
  payScaleName: string;
  lines: readonly SalaryLine[];
  totals: SalaryTotals;
}>;

type OwnValue = Readonly<{ componentId: string; value: number }>;

type AssignInput = Readonly<{
  structureId: string;
  effectiveFrom: string;
  note: string | null;
  values: readonly OwnValue[];
}>;

type AssignManyInput = Readonly<{
  employeeIds: readonly string[];
  structureId: string;
  effectiveFrom: string;
  note: string | null;
}>;

type RowFilter = "all" | "without" | "with";

// The rows to show: by salary state and a search over number, name and post.
const filterRows = (
  rows: readonly SalaryOverviewRow[],
  filter: RowFilter,
  search: string,
): readonly SalaryOverviewRow[] => {
  const text = search.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter === "without" && row.current !== null) return false;
    if (filter === "with" && row.current === null) return false;
    if (!text) return true;
    return [row.employee.employeeNo, row.employee.fullName, row.employee.designationName ?? ""].some((value) =>
      value.toLowerCase().includes(text),
    );
  });
};

// The own-value boxes, by component id. An empty box uses the pay scale.
type OwnDraft = Readonly<Record<string, string>>;

const valuePattern = /^\d{1,7}(?:\.\d{1,2})?$/;

// The own values typed, or the first problem.
const ownValues = (
  components: readonly SalaryComponent[],
  draft: OwnDraft,
): Readonly<{ values: OwnValue[]; problem: null }> | Readonly<{ values: null; problem: string }> => {
  const values: OwnValue[] = [];
  for (const component of components) {
    const text = (draft[component.id] ?? "").trim();
    if (text === "") continue;
    if (!valuePattern.test(text) || Number(text) > 1_000_000) {
      return { values: null, problem: `${component.name}: enter a number like 1500 or 12.50, or leave it empty.` };
    }
    if (component.calculation === "PERCENT_OF_BASIC" && Number(text) > 100) {
      return { values: null, problem: `${component.name} is a percent of basic, so it cannot be more than 100.` };
    }
    values.push({ componentId: component.id, value: Number(text) });
  }
  return { values, problem: null };
};

export type {
  AssignInput,
  AssignManyInput,
  AssignmentHistoryEntry,
  CurrentSalary,
  EmployeeSalary,
  EmployeeSummary,
  OwnDraft,
  OwnValue,
  RowFilter,
  SalaryOverview,
  SalaryOverviewRow,
  SalaryPreview,
};
export { filterRows, ownValues };
