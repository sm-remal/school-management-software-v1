// Payroll, step 1 (Phase 10.1): salary components and pay scales. See
// docs/PAYROLL.md. Client decision 19 (2026-11-25): salaries are built from
// components per post or employee, and changes carry a date. Components and
// pay scales are organization-wide, like fee heads.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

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
  // Pay scale values and employees' own values (step 2) that use it.
  valueCount: number;
  // Payroll lines that use it.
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

type ComponentChanges = Readonly<{
  name?: string | undefined;
  isAddition?: boolean | undefined;
  isProvidentFund?: boolean | undefined;
  calculation?: SalaryCalculation | undefined;
  displayOrder?: number | undefined;
  status?: SetupStatus | undefined;
}>;

type PayScale = Readonly<{
  id: string;
  name: string;
  description: string | null;
  status: SetupStatus;
  valueCount: number;
  // Employees given this pay scale (step 2).
  assignmentCount: number;
}>;

type PayScaleInput = Readonly<{ name: string; description: string | null }>;

type PayScaleChanges = Readonly<{
  name?: string | undefined;
  description?: string | null | undefined;
  status?: SetupStatus | undefined;
}>;

type SalaryValueRow = Readonly<{
  id: string;
  structureId: string;
  componentId: string;
  // Taka for a FIXED component, percent for a PERCENT_OF_BASIC one.
  value: number;
  effectiveFrom: Date;
  createdByName: string | null;
  updatedAt: Date;
}>;

type ValueChange = Readonly<{
  structureId: string;
  componentId: string;
  value: number;
  effectiveFrom: Date;
}>;

type SalarySetupRepository = Readonly<{
  listComponents(): Promise<readonly SalaryComponent[]>;
  createComponent(data: ComponentInput): Promise<SalaryComponent>;
  updateComponent(componentId: string, data: ComponentChanges): Promise<SalaryComponent>;
  deleteComponent(componentId: string): Promise<void>;
  listPayScales(): Promise<readonly PayScale[]>;
  createPayScale(data: PayScaleInput): Promise<PayScale>;
  updatePayScale(structureId: string, data: PayScaleChanges): Promise<PayScale>;
  // Also deletes its values.
  deletePayScale(structureId: string): Promise<void>;
  listValues(structureId: string): Promise<readonly SalaryValueRow[]>;
  findValue(valueId: string): Promise<SalaryValueRow | null>;
  // Creates the value, or replaces the value of the same scale, component
  // and date.
  saveValues(changes: readonly ValueChange[], actorId: string | null): Promise<void>;
  deleteValue(valueId: string): Promise<void>;
}>;

// ----------------------------------------------------------------- outputs

type SalaryCell = Readonly<{ valueId: string; value: number; effectiveFrom: string }> | null;

type SalaryLine = Readonly<{
  component: SalaryComponent;
  // The value in effect on the date, or null when none is set.
  cell: SalaryCell;
  // The employee's own value, which replaces the pay scale's (step 2). Always
  // null on a pay scale's own page.
  ownValue: number | null;
  // In taka: the value itself, or the percent of basic rounded to whole taka.
  // 0 for an inactive component, which is not counted.
  amount: number;
}>;

type SalaryTotals = Readonly<{
  basic: number;
  additions: number;
  deductions: number;
  net: number;
}>;

type SalaryBreakdown = Readonly<{ lines: readonly SalaryLine[]; totals: SalaryTotals }>;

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

type ValueEntryInput = Readonly<{ componentId: string; value: number }>;

export type {
  AuditContext,
  ComponentChanges,
  ComponentInput,
  PayScale,
  PayScaleChanges,
  PayScaleDetail,
  PayScaleInput,
  SalaryBreakdown,
  SalaryCalculation,
  SalaryCell,
  SalaryComponent,
  SalaryHistoryEntry,
  SalaryLine,
  SalarySetupRepository,
  SalaryTotals,
  SalaryValueRow,
  SetupStatus,
  ValueChange,
  ValueEntryInput,
};
export { BASIC_CODE };
