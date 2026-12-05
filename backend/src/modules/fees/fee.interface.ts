// Student fees, step 1 (Phase 8.1): fee heads and the fee list. See
// docs/FEES.md. Client decision (2026-11-25): rates depend on the class only
// and are the same in every branch, so heads and rates are organization-wide
// and rates are keyed by the class name.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type FeeFrequency = "MONTHLY" | "ONE_TIME";
type FeeHeadStatus = "ACTIVE" | "INACTIVE";

type FeeHead = Readonly<{
  id: string;
  code: string;
  name: string;
  description: string | null;
  frequency: FeeFrequency;
  displayOrder: number;
  status: FeeHeadStatus;
  // Rates, invoice lines and student fee policies that use the head.
  rateCount: number;
  usedCount: number;
}>;

type FeeHeadInput = Readonly<{
  code: string;
  name: string;
  description: string | null;
  frequency: FeeFrequency;
  displayOrder: number;
}>;

type FeeHeadChanges = Readonly<{
  name?: string | undefined;
  description?: string | null | undefined;
  frequency?: FeeFrequency | undefined;
  displayOrder?: number | undefined;
  status?: FeeHeadStatus | undefined;
}>;

type FeeRateRow = Readonly<{
  id: string;
  feeCategoryId: string;
  classKey: string;
  className: string;
  amount: number;
  effectiveFrom: Date;
  createdByName: string | null;
  updatedAt: Date;
}>;

type RateChange = Readonly<{
  feeCategoryId: string;
  classKey: string;
  className: string;
  amount: number;
  effectiveFrom: Date;
}>;

// An active class of some branch.
type BranchClass = Readonly<{ name: string; branchName: string; displayOrder: number }>;

type FeeRepository = Readonly<{
  listHeads(): Promise<readonly FeeHead[]>;
  createHead(data: FeeHeadInput): Promise<FeeHead>;
  updateHead(headId: string, data: FeeHeadChanges): Promise<FeeHead>;
  deleteHead(headId: string): Promise<void>;
  listRates(classKey?: string): Promise<readonly FeeRateRow[]>;
  findRate(rateId: string): Promise<FeeRateRow | null>;
  // Creates the rate, or replaces the amount of the rate of the same head,
  // class and date.
  saveRates(changes: readonly RateChange[], actorId: string | null): Promise<void>;
  deleteRate(rateId: string): Promise<void>;
  listClasses(): Promise<readonly BranchClass[]>;
}>;

// ----------------------------------------------------------------- outputs

type FeeCell = Readonly<{ rateId: string; amount: number; effectiveFrom: string }> | null;

type FeeListClass = Readonly<{
  classKey: string;
  className: string;
  // Branches that have an active class of this name.
  branches: readonly string[];
  // One per head, in head order: the rate in effect on the chosen date.
  cells: readonly FeeCell[];
  // Monthly heads only: what one month costs on the chosen date.
  monthlyTotal: number;
}>;

type FeeList = Readonly<{
  date: string;
  heads: readonly FeeHead[];
  classes: readonly FeeListClass[];
  // Class names that have rates but no active class in any branch.
  unmatched: readonly Readonly<{ classKey: string; className: string; rates: number }>[];
}>;

type RateHistoryEntry = Readonly<{
  id: string;
  feeCategoryId: string;
  headName: string;
  amount: number;
  effectiveFrom: string;
  createdByName: string | null;
  updatedAt: string;
}>;

type RateEntryInput = Readonly<{ feeCategoryId: string; className: string; amount: number }>;

export type {
  AuditContext,
  BranchClass,
  FeeCell,
  FeeFrequency,
  FeeHead,
  FeeHeadChanges,
  FeeHeadInput,
  FeeHeadStatus,
  FeeList,
  FeeListClass,
  FeeRateRow,
  FeeRepository,
  RateChange,
  RateEntryInput,
  RateHistoryEntry,
};
