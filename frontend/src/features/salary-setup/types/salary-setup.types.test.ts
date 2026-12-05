import { describe, expect, it } from "vitest";
import {
  changedValues,
  draftFrom,
  kindLabel,
  type PayScaleDetail,
  type SalaryComponent,
  valueText,
} from "./salary-setup.types";

const component = (id: string, overrides: Partial<SalaryComponent> = {}): SalaryComponent => ({
  id,
  code: id.toUpperCase(),
  name: `Component ${id}`,
  isAddition: true,
  isProvidentFund: false,
  calculation: "FIXED",
  displayOrder: 0,
  status: "ACTIVE",
  valueCount: 0,
  payrollCount: 0,
  ...overrides,
});

const basic = component("basic", { code: "BASIC", name: "Basic salary" });
const house = component("house", { name: "House rent", calculation: "PERCENT_OF_BASIC" });

const detail: PayScaleDetail = {
  payScale: {
    id: "s1",
    name: "Assistant teacher",
    description: null,
    status: "ACTIVE",
    valueCount: 1,
    assignmentCount: 0,
  },
  date: "2027-01-01",
  lines: [
    { component: basic, cell: { valueId: "v1", value: 12000, effectiveFrom: "2026-01-01" }, amount: 12000 },
    { component: house, cell: null, amount: 0 },
  ],
  totals: { basic: 12000, additions: 12000, deductions: 0, net: 12000 },
  history: [],
};

describe("salary setup helpers", () => {
  it("labels components and values", () => {
    expect(kindLabel(basic)).toBe("Addition · taka");
    expect(
      kindLabel(component("pf", { isAddition: false, isProvidentFund: true, calculation: "PERCENT_OF_BASIC" })),
    ).toBe("Deduction · % of basic · PF");
    expect(valueText(basic, 12500.5)).toBe("12,500.5");
    expect(valueText(house, 50)).toBe("50%");
  });

  it("fills the boxes and finds only changed values", () => {
    const draft = draftFrom(detail);
    expect(draft).toEqual({ basic: "12000", house: "" });
    expect(changedValues(detail, draft)).toEqual({ entries: [], problem: null });
    expect(changedValues(detail, { basic: "12000.00", house: "50" })).toEqual({
      entries: [{ componentId: "house", value: 50 }],
      problem: null,
    });
  });

  it("refuses a cleared value, a bad number and a percent over 100", () => {
    expect(changedValues(detail, { basic: "", house: "" }).problem).toMatch(/enter 0/);
    expect(changedValues(detail, { basic: "12.345", house: "" }).problem).toMatch(/1500/);
    expect(changedValues(detail, { basic: "12000", house: "101" }).problem).toMatch(/more than 100/);
  });
});
