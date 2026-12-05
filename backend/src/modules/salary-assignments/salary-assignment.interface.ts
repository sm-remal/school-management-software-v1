// Payroll, step 2 (Phase 10.2): giving employees a pay scale from a date, with
// optional own values. See docs/PAYROLL.md. Client decision 19 (2026-11-25):
// salaries are built from components per post or employee, and changes carry
// a date. Employees belong to a branch, so this is per branch.

import type {
  AuditContext,
  PayScale,
  SalaryComponent,
  SalaryLine,
  SalaryTotals,
  SalaryValueRow,
} from "../salary-setup/salary-setup.interface";

type SalaryEmployee = Readonly<{
  id: string;
  branchId: string;
  employeeNo: string;
  fullName: string;
  employeeType: "TEACHER" | "STAFF";
  designationName: string | null;
  departmentName: string | null;
  status: "ACTIVE" | "INACTIVE";
  joiningDate: Date | null;
}>;

type AssignmentRow = Readonly<{
  id: string;
  employeeId: string;
  structureId: string;
  effectiveFrom: Date;
  note: string | null;
  createdByName: string | null;
  createdAt: Date;
  // The employee's own values, by component.
  items: readonly Readonly<{ componentId: string; value: number }>[];
}>;

type AssignmentSave = Readonly<{
  employeeId: string;
  structureId: string;
  effectiveFrom: Date;
  note: string | null;
  items: readonly Readonly<{ componentId: string; value: number }>[];
}>;

type SalaryAssignmentRepository = Readonly<{
  // Every employee of the branch (active and inactive).
  listEmployees(branchId: string): Promise<readonly SalaryEmployee[]>;
  findEmployee(employeeId: string): Promise<SalaryEmployee | null>;
  listAssignments(
    filter: Readonly<{ branchId: string; employeeId?: string }>,
  ): Promise<readonly AssignmentRow[]>;
  findAssignment(
    assignmentId: string,
  ): Promise<(AssignmentRow & Readonly<{ branchId: string }>) | null>;
  listComponents(): Promise<readonly SalaryComponent[]>;
  listPayScales(): Promise<readonly PayScale[]>;
  // Every pay scale's values (they are organization-wide and few).
  listScaleValues(): Promise<readonly SalaryValueRow[]>;
  // Creates the assignment, or replaces the one of the same employee and date
  // (with its own values). Returns its id.
  saveAssignment(row: AssignmentSave, actorId: string | null): Promise<string>;
  // Creates assignments without own values in one statement (none of them
  // may have one on the same date already).
  createAssignments(rows: readonly AssignmentSave[], actorId: string | null): Promise<void>;
  deleteAssignment(assignmentId: string): Promise<void>;
}>;

// ----------------------------------------------------------------- inputs

type OwnValueInput = Readonly<{ componentId: string; value: number }>;

type AssignInput = Readonly<{
  structureId: string;
  effectiveFrom: string;
  note: string | null;
  values: readonly OwnValueInput[];
}>;

type AssignManyInput = Readonly<{
  employeeIds: readonly string[];
  structureId: string;
  effectiveFrom: string;
  note: string | null;
}>;

// ----------------------------------------------------------------- outputs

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
  // The assignment in effect on the date, or null.
  current: CurrentSalary | null;
  // The date of a later assignment, if one is set.
  nextFrom: string | null;
}>;

type SalaryOverview = Readonly<{
  date: string;
  rows: readonly SalaryOverviewRow[];
  summary: Readonly<{
    employees: number;
    withSalary: number;
    withoutSalary: number;
    totalNet: number;
  }>;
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

export type {
  AssignInput,
  AssignManyInput,
  AssignmentHistoryEntry,
  AssignmentRow,
  AssignmentSave,
  AuditContext,
  CurrentSalary,
  EmployeeSalary,
  EmployeeSummary,
  OwnValueInput,
  SalaryAssignmentRepository,
  SalaryEmployee,
  SalaryOverview,
  SalaryOverviewRow,
  SalaryPreview,
};
