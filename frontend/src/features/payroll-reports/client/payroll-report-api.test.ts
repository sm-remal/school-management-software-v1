import { describe, expect, it } from "vitest";
import { reportPath } from "./payroll-report-api";

describe("payroll report paths", () => {
  it("builds each report's API path", () => {
    expect(reportPath({ kind: "monthly", branchId: "b1", month: "2027-03" })).toBe(
      "/payroll-reports/branches/b1/monthly?month=2027-03",
    );
    expect(reportPath({ kind: "component", branchId: "b1", year: "2027", component: "ABSENCE" })).toBe(
      "/payroll-reports/branches/b1/component?year=2027&component=ABSENCE",
    );
    expect(reportPath({ kind: "employee", branchId: "b1", year: "2027", employeeId: "e1" })).toBe(
      "/payroll-reports/branches/b1/employees/e1?year=2027",
    );
    expect(reportPath({ kind: "payments", branchId: "b1", from: "2027-04-01", to: "2027-04-30" })).toBe(
      "/payroll-reports/branches/b1/payments?from=2027-04-01&to=2027-04-30",
    );
    expect(reportPath({ kind: "all", month: "2027-03" })).toBe("/payroll-reports/all/monthly?month=2027-03");
  });
});
