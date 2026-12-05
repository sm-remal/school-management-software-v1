import { describe, expect, it } from "vitest";
import type { SalaryComponent } from "@/features/salary-setup/types/salary-setup.types";
import { filterRows, ownValues, type SalaryOverviewRow } from "./employee-salary.types";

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

const row = (id: string, name: string, post: string | null, withSalary: boolean): SalaryOverviewRow => ({
  employee: {
    id,
    employeeNo: id.toUpperCase(),
    fullName: name,
    employeeType: "TEACHER",
    designationName: post,
    departmentName: null,
    status: "ACTIVE",
    joiningDate: null,
  },
  current: withSalary
    ? {
        assignmentId: `a-${id}`,
        payScaleId: "s1",
        payScaleName: "Assistant teacher",
        effectiveFrom: "2027-01-01",
        ownValueCount: 0,
        totals: { basic: 1, additions: 1, deductions: 0, net: 1 },
      }
    : null,
  nextFrom: null,
});

describe("employee salary helpers", () => {
  it("filters by salary state and searches number, name and post", () => {
    const rows = [row("e1", "Abdul Karim", "Assistant teacher", true), row("e2", "Rahima", "Office assistant", false)];
    expect(filterRows(rows, "without", "").map((entry) => entry.employee.id)).toEqual(["e2"]);
    expect(filterRows(rows, "with", "").map((entry) => entry.employee.id)).toEqual(["e1"]);
    expect(filterRows(rows, "all", "office").map((entry) => entry.employee.id)).toEqual(["e2"]);
    expect(filterRows(rows, "all", "E1").map((entry) => entry.employee.id)).toEqual(["e1"]);
  });

  it("reads the own values, skipping empty boxes", () => {
    const components = [component("basic"), component("house", { calculation: "PERCENT_OF_BASIC", name: "House" })];
    expect(ownValues(components, { basic: " 15000 ", house: "" })).toEqual({
      values: [{ componentId: "basic", value: 15000 }],
      problem: null,
    });
    expect(ownValues(components, { basic: "1.234" }).problem).toMatch(/leave it empty/);
    expect(ownValues(components, { house: "120" }).problem).toMatch(/more than 100/);
  });
});
