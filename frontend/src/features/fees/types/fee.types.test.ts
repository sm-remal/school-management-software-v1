import { describe, expect, it } from "vitest";
import { cellKey, changedEntries, draftFrom, type FeeList, taka } from "./fee.types";

const head = (id: string, name: string) => ({
  id,
  code: id.toUpperCase(),
  name,
  description: null,
  frequency: "MONTHLY" as const,
  displayOrder: 0,
  status: "ACTIVE" as const,
  rateCount: 0,
  usedCount: 0,
});

const list: FeeList = {
  date: "2027-01-01",
  heads: [head("t", "Tuition"), head("a", "Admission")],
  classes: [
    {
      classKey: "class 5",
      className: "Class 5",
      branches: ["Mugda"],
      cells: [{ rateId: "r1", amount: 1000, effectiveFrom: "2026-01-01" }, null],
      monthlyTotal: 1000,
    },
  ],
  unmatched: [],
};

describe("fee list helpers", () => {
  it("fills the boxes from the list and finds only changed amounts", () => {
    const draft = draftFrom(list);
    expect(draft).toEqual({ [cellKey("class 5", "t")]: "1000", [cellKey("class 5", "a")]: "" });
    expect(changedEntries(list, draft)).toEqual({ entries: [], problem: null });
    expect(changedEntries(list, { ...draft, "class 5:t": "1000.00", "class 5:a": "5000.5" })).toEqual({
      entries: [{ feeCategoryId: "a", className: "Class 5", amount: 5000.5 }],
      problem: null,
    });
  });

  it("refuses a cleared amount and a bad number", () => {
    expect(changedEntries(list, { "class 5:t": "", "class 5:a": "" }).problem).toMatch(/enter 0/);
    expect(changedEntries(list, { "class 5:t": "12.345", "class 5:a": "" }).problem).toMatch(/1500.50/);
    expect(taka(1250.5)).toBe("1,250.5");
  });
});
