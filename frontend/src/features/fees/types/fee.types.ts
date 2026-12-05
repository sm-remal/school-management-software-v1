// Student fees, step 1 (Phase 8.1): fee heads and the fee list. Rates are
// organization-wide and keyed by class name (client decision 2026-11-25:
// fees depend on the class only and are the same in every branch). The server
// checks every rule; these helpers only shape the screen.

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

type FeeHeadChanges = Partial<Omit<FeeHeadInput, "code">> & Readonly<{ status?: FeeHeadStatus }>;

type FeeCell = Readonly<{ rateId: string; amount: number; effectiveFrom: string }> | null;

type FeeListClass = Readonly<{
  classKey: string;
  className: string;
  branches: readonly string[];
  cells: readonly FeeCell[];
  monthlyTotal: number;
}>;

type FeeList = Readonly<{
  date: string;
  heads: readonly FeeHead[];
  classes: readonly FeeListClass[];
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

type RateEntry = Readonly<{ feeCategoryId: string; className: string; amount: number }>;

const frequencyLabels: Readonly<Record<FeeFrequency, string>> = {
  MONTHLY: "Every month",
  ONE_TIME: "When billed (one time)",
};

// "1,250.50" in taka.
const taka = (value: number): string =>
  value.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// The text in each fee list box, by `${classKey}:${headId}`.
type Draft = Readonly<Record<string, string>>;

const cellKey = (classKey: string, headId: string) => `${classKey}:${headId}`;

const draftFrom = (list: FeeList): Draft => {
  const draft: Record<string, string> = {};
  for (const row of list.classes) {
    list.heads.forEach((head, index) => {
      const cell = row.cells[index];
      draft[cellKey(row.classKey, head.id)] = cell ? String(cell.amount) : "";
    });
  }
  return draft;
};

const amountPattern = /^\d{1,8}(?:\.\d{1,2})?$/;

// The boxes the user changed, or the first problem. Clearing a box that had an
// amount is refused: a rate is removed from its history instead.
const changedEntries = (
  list: FeeList,
  draft: Draft,
): Readonly<{ entries: RateEntry[]; problem: null }> | Readonly<{ entries: null; problem: string }> => {
  const entries: RateEntry[] = [];
  for (const row of list.classes) {
    for (const [index, head] of list.heads.entries()) {
      const cell = row.cells[index] ?? null;
      const text = (draft[cellKey(row.classKey, head.id)] ?? "").trim();
      const before = cell ? String(cell.amount) : "";
      if (text === before) continue;
      if (text === "") {
        return {
          entries: null,
          problem: `${head.name} for ${row.className}: to stop a fee, enter 0. To undo a rate, delete it from the class history.`,
        };
      }
      if (!amountPattern.test(text)) {
        return { entries: null, problem: `${head.name} for ${row.className}: enter an amount like 1500 or 1500.50.` };
      }
      if (cell && Number(text) === cell.amount) continue;
      entries.push({ feeCategoryId: head.id, className: row.className, amount: Number(text) });
    }
  }
  return { entries, problem: null };
};

export type {
  Draft,
  FeeCell,
  FeeFrequency,
  FeeHead,
  FeeHeadChanges,
  FeeHeadInput,
  FeeHeadStatus,
  FeeList,
  FeeListClass,
  RateEntry,
  RateHistoryEntry,
};
export { cellKey, changedEntries, draftFrom, frequencyLabels, taka };
