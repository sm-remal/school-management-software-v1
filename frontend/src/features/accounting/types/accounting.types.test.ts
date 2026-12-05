import { describe, expect, it } from "vitest";
import {
  type AccountRow,
  natureOfCode,
  type OpeningLine,
  parentChoices,
  parseAmount,
  suggestFiscalYear,
  summarizeOpening,
} from "./accounting.types";

const row = (id: string, code: string, depth: number, parentId: string | null, isGroup = true): AccountRow => ({
  id,
  branchId: "b",
  parentId,
  code,
  name: code,
  nature: natureOfCode(code) ?? "ASSET",
  isGroup,
  accountType: isGroup ? null : "OTHER",
  isActive: true,
  childCount: 0,
  usageCount: 0,
  depth,
});

describe("accounting helpers", () => {
  it("reads the nature from a four-digit code", () => {
    expect(natureOfCode("1100")).toBe("ASSET");
    expect(natureOfCode(" 4100 ")).toBe("INCOME");
    expect(natureOfCode("6100")).toBeNull();
    expect(natureOfCode("110")).toBeNull();
  });

  it("offers only groups of the same nature with room for another level", () => {
    const accounts = [
      row("a", "1000", 1, null),
      row("b", "1200", 2, "a"),
      row("c", "1210", 3, "b"),
      row("d", "1100", 2, "a", false),
      row("e", "2000", 1, null),
    ];
    expect(parentChoices(accounts, "ASSET").map((account) => account.code)).toEqual(["1000", "1200"]);
    // Moving 1200 (which has a child) leaves only the top group, and never itself.
    expect(parentChoices(accounts, "ASSET", accounts[1]).map((account) => account.code)).toEqual(["1000"]);
    expect(parentChoices(accounts, "ASSET", accounts[0])).toEqual([]);
    expect(parentChoices(accounts, null)).toEqual([]);
  });

  it("parses amounts of at most two decimals", () => {
    expect(parseAmount("")).toBe(0);
    expect(parseAmount("1,234.5")).toBe(1234.5);
    expect(parseAmount("12.345")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
  });

  it("suggests the next fiscal year", () => {
    expect(suggestFiscalYear([], "2026-12-02")).toEqual({ name: "2026", startDate: "2026-01-01", endDate: "2026-12-31" });
    expect(suggestFiscalYear([{ endDate: "2026-12-31" }, { endDate: "2025-12-31" }], "2026-12-02")).toEqual({
      name: "2027",
      startDate: "2027-01-01",
      endDate: "2027-12-31",
    });
    expect(suggestFiscalYear([{ endDate: "2026-06-30" }], "2026-12-02")).toEqual({
      name: "2026-27",
      startDate: "2026-07-01",
      endDate: "2027-06-30",
    });
  });

  it("totals the opening balances and finds changed and invalid rows", () => {
    const line = (accountId: string, debit: number, credit: number): OpeningLine => ({
      accountId,
      code: accountId,
      name: accountId,
      nature: "ASSET",
      isActive: true,
      debit,
      credit,
    });
    const lines = [line("cash", 100, 0), line("fund", 0, 100), line("bank", 0, 0)];
    expect(summarizeOpening(lines, {})).toEqual({
      totalDebit: 100,
      totalCredit: 100,
      difference: 0,
      invalid: [],
      changed: [],
    });
    const summary = summarizeOpening(lines, {
      cash: { debit: "150.25", credit: "" },
      bank: { debit: "5", credit: "5" },
    });
    expect(summary.totalDebit).toBe(150.25);
    expect(summary.difference).toBe(50.25);
    expect(summary.invalid).toEqual(["bank"]);
    expect(summary.changed).toEqual([{ accountId: "cash", debit: 150.25, credit: 0 }]);
  });
});
