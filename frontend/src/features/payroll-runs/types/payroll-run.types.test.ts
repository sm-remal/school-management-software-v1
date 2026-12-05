import { describe, expect, it } from "vitest";
import {
  isOpen,
  type ItemView,
  paidText,
  payslipsHtml,
  previousMonth,
  type RunDetail,
  type RunSummary,
  runActions,
  salarySheetTable,
  unpaid,
} from "./payroll-run.types";

const item = (no: string, lines: ItemView["lines"], net: number): ItemView => ({
  id: no,
  employee: { id: no, employeeNo: no, fullName: `Employee ${no}`, employeeType: "STAFF", designationName: "Clerk" },
  basicSalary: 12000,
  grossSalary: 18000,
  totalDeduction: 18000 - net,
  netSalary: net,
  payment: null,
  advanceLeft: 0,
  lines,
  snapshot: {
    employee: { employeeNo: no, fullName: `Employee ${no}`, employeeType: "STAFF", designationName: "Clerk" },
    daysInMonth: 31,
    employed: { from: "2027-03-01", to: "2027-03-31", days: 31 },
    segments: [],
    daysWithoutSalary: 0,
    attendance: null,
    absence: { absentDays: 2, unpaidLeaveDays: 0, lateDays: 3, lateAsAbsence: 1, days: 3, basic: 12000, amount: 1200, deducted: 1200 },
    advances: [],
    warnings: [],
  },
});

const detail: RunDetail = {
  month: "2027-03",
  heading: ["Org", "Branch", "Salary sheet — 2027-03"],
  ended: true,
  run: null,
  items: [
    item(
      "E1",
      [
        { lineType: "COMPONENT", name: "Basic salary", amount: 12000, isAddition: true },
        { lineType: "COMPONENT", name: "House rent", amount: 6000, isAddition: true },
        { lineType: "COMPONENT", name: "PF", amount: 1200, isAddition: false },
        { lineType: "ABSENCE", name: "Absence (3 days)", amount: 1200, isAddition: false },
        { lineType: "ADVANCE", name: "Advance", amount: 1000.5, isAddition: false },
      ],
      14599.5,
    ),
    item(
      "E2",
      [
        { lineType: "COMPONENT", name: "Basic salary", amount: 12000, isAddition: true },
        { lineType: "COMPONENT", name: "House rent", amount: 6000, isAddition: true },
      ],
      18000,
    ),
  ],
  withoutSalary: [],
};

const run = (status: RunSummary["status"]): RunSummary => ({
  id: "r",
  month: "2027-03",
  status,
  totalGross: 0,
  totalDeduction: 0,
  totalNet: 0,
  employeeCount: 0,
  warningCount: 0,
  calculatedAt: null,
  calculatedByName: null,
  submittedAt: null,
  submittedByName: null,
  submitNote: null,
  returnedAt: null,
  returnedByName: null,
  returnReason: null,
  approvedAt: null,
  approvedByName: null,
});

describe("payroll run helpers", () => {
  it("finds the previous month and whether a run is open", () => {
    expect(previousMonth("2027-01-05")).toBe("2026-12");
    expect(previousMonth("2027-04-01")).toBe("2027-03");
    expect(isOpen(null)).toBe(true);
    expect(isOpen(run("CALCULATED"))).toBe(true);
    expect(isOpen(run("SUBMITTED"))).toBe(false);
    expect(isOpen(run("APPROVED"))).toBe(false);
  });

  it("offers each user only the actions of the run's state", () => {
    const branch = { update: true, approve: false };
    const headOffice = { update: false, approve: true };
    expect(runActions(run("CALCULATED"), branch)).toEqual(["submit"]);
    expect(runActions(run("CALCULATED"), headOffice)).toEqual([]);
    expect(runActions(run("SUBMITTED"), branch)).toEqual(["withdraw"]);
    expect(runActions(run("SUBMITTED"), headOffice)).toEqual(["approve", "return"]);
    expect(runActions(run("APPROVED"), branch)).toEqual([]);
    expect(runActions(run("APPROVED"), headOffice)).toEqual(["revoke"]);
    expect(runActions(null, { update: true, approve: true })).toEqual([]);
  });

  it("builds the salary sheet with deductions by kind and a total row", () => {
    const table = salarySheetTable(detail);
    expect(table.rows[0]).toEqual(["E1", "Employee E1", "Clerk", 31, 3, 12000, 18000, 1200, 1200, 1000.5, 14599.5, ""]);
    expect(table.rows.at(-1)).toEqual(["", "Total", "", "", "", 24000, 36000, 1200, 1200, 1000.5, 32599.5, ""]);
    expect(salarySheetTable({ ...detail, items: [] }).rows).toEqual([]);
  });

  it("shows payments on the sheet and builds payslips", () => {
    const [first, second] = detail.items as [ItemView, ItemView];
    const paid: ItemView = {
      ...first,
      payment: { id: "p1", amount: 14599.5, method: "BANK", reference: "TX-1", paidOn: "2027-04-05", paidByName: "Clerk" },
      advanceLeft: 2000,
    };
    expect(paidText(paid)).toBe("2027-04-05 · Bank deposit (TX-1)");
    expect(paidText({ ...second, netSalary: 0 })).toBe("nothing to pay");
    expect(unpaid(paid)).toBe(false);
    expect(unpaid(second)).toBe(true);
    expect(unpaid({ ...second, netSalary: 0 })).toBe(false);
    const html = payslipsHtml(detail.heading, "2027-03", [paid, second]);
    expect(html).toContain("Payslip for 2027-03");
    expect(html).toContain("Employee E1 (E1)");
    expect(html).toContain("Paid on 2027-04-05 by Bank deposit (TX-1).");
    expect(html).toContain("Advance still to recover: 2,000 taka.");
    expect(html).toContain("Not paid yet.");
    expect(html.match(/<section class="slip">/g)?.length).toBe(2);
  });
});
