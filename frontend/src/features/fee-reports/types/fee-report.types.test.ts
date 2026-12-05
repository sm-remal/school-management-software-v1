import { describe, expect, it } from "vitest";
import { reportCsv, reportHtml } from "@/features/results/types/result-report.types";
import {
  type CollectionReport,
  collectionReport,
  type DuesReport,
  duesReport,
  type Ledger,
  ledgerReport,
  type MonthlySummary,
  monthlyReport,
} from "./fee-report.types";

const mugda = { id: "b1", name: "Mugda", code: "MUGDA", organizationName: "Org" };
const uttara = { id: "b2", name: "Uttara", code: "UTTARA", organizationName: "Org" };

describe("fee report tables", () => {
  it("lists dues with a total line and prints with accounts signatures", () => {
    const report: DuesReport = {
      branch: mugda,
      today: "2027-03-15",
      upToMonth: "2027-03",
      rows: [
        {
          studentId: "s1",
          name: "Karim",
          studentNumber: "N-1",
          className: null,
          sectionName: null,
          rollNumber: null,
          guardianName: "Rahim",
          guardianPhone: "01700000000",
          bills: 2,
          oldestMonth: "2027-02",
          due: 1500,
          overdue: 1000,
        },
      ],
      byClass: [{ className: "No class", students: 1, due: 1500, overdue: 1000 }],
      totals: { students: 1, bills: 2, due: 1500, overdue: 1000 },
    };
    const printable = duesReport(report);
    expect(printable.heading).toEqual(["Org", "Mugda", "Fee dues list", "As on 2027-03-15 · bills up to 2027-03"]);
    expect(printable.tables[0]?.rows).toEqual([
      ["No class", null, null, "Karim", "N-1", "Rahim", "01700000000", 2, "2027-02", "1,500", "1,000"],
      ["Total", null, null, "1 student(s)", null, null, null, 2, null, "1,500", "1,000"],
    ]);
    expect(printable.fileName).toBe("dues-MUGDA-2027-03-15.csv");
    const html = reportHtml(printable.heading, printable.tables, printable.signatures);
    expect(html).toContain("<span>Accounts</span>");
    expect(html).not.toContain("Exam controller");
    // A phone number stays text in the CSV.
    expect(reportCsv(printable.heading, printable.tables)).toContain('"01700000000"');
  });

  it("shows collection by method and day, with a branch table only for all branches", () => {
    const report: CollectionReport = {
      branches: [mugda, uttara],
      allBranches: true,
      from: "2027-03-15",
      to: "2027-03-16",
      totals: {
        received: { count: 3, amount: 1750 },
        refunded: { count: 1, amount: 400 },
        net: 1350,
        receivedByMethod: { CASH: 1250, BKASH: 500 },
        refundedByMethod: { CASH: 400 },
      },
      days: [
        { date: "2027-03-15", receivedByMethod: { CASH: 1000, BKASH: 500 }, received: 1500, refunded: 0, net: 1500 },
        { date: "2027-03-16", receivedByMethod: { CASH: 250 }, received: 250, refunded: 400, net: -150 },
      ],
      byClass: [{ className: "Class 5", received: 1750, refunded: 400, net: 1350 }],
      byCollector: [{ name: "Cashier", count: 3, received: 1750 }],
      byBranch: [
        { branchId: "b1", branchName: "Mugda", received: 1750, refunded: 400, net: 1350 },
        { branchId: "b2", branchName: "Uttara", received: 0, refunded: 0, net: 0 },
      ],
    };
    const printable = collectionReport(report);
    expect(printable.tables.map((table) => table.title)).toEqual([
      "Summary",
      "By branch",
      "By day",
      "By class",
      "By person who took the money",
    ]);
    const byDay = printable.tables[2];
    expect(byDay?.columns).toEqual(["Date", "Cash", "bKash", "Received", "Refunded", "Net"]);
    expect(byDay?.rows.at(-1)).toEqual(["Total", "1,250", "500", "1,750", "400", "1,350"]);
    expect(byDay?.rows[1]).toEqual(["2027-03-16", "250", "0", "250", "400", "-150"]);
    expect(printable.heading[1]).toBe("All branches");
    expect(printable.fileName).toBe("collection-all-2027-03-15-2027-03-16.csv");
    expect(collectionReport({ ...report, allBranches: false, branches: [mugda] }).tables).toHaveLength(4);
  });

  it("writes the ledger with the balance brought forward and reversed lines uncounted", () => {
    const ledger: Ledger = {
      branch: mugda,
      student: { id: "s1", name: "Karim", studentNumber: "N-1", className: "Class 5", sectionName: "A", rollNumber: "3" },
      years: [],
      period: { academicYearId: "y", name: "2027", from: "2027-01-01", to: "2027-12-31" },
      opening: 600,
      entries: [
        {
          date: "2027-01-01",
          at: "",
          kind: "BILL",
          reference: "INV-1",
          description: "Monthly fee",
          debit: 1000,
          credit: 0,
          balance: 1600,
        },
        {
          date: "2027-01-05",
          at: "",
          kind: "PAYMENT_REVERSED",
          reference: "R-1",
          description: "Wrong",
          debit: 0,
          credit: 1000,
          balance: null,
        },
      ],
      totals: { debit: 1000, credit: 0 },
      closing: 1600,
    };
    const printable = ledgerReport(ledger);
    expect(printable.heading.slice(3)).toEqual(["Karim (N-1) · Class 5, section A, roll 3", "2027: 2027-01-01 to 2027-12-31"]);
    expect(printable.tables[0]?.rows).toEqual([
      ["2027-01-01", "Brought forward", null, null, null, null, "600"],
      ["2027-01-01", "Bill", "INV-1", "Monthly fee", "1,000", null, "1,600"],
      ["2027-01-05", "Payment (reversed, not counted)", "R-1", "Wrong", null, "1,000", "—"],
      ["", "Total", null, null, "1,000", "0", "1,600"],
    ]);
  });

  it("sums the month by class and fee head", () => {
    const figures = { bills: 2, cancelled: 1, fee: 2000, discount: 100, fine: 50, net: 1950, paid: 1400, due: 550, rate: 71.8 };
    const summary: MonthlySummary = {
      branches: [mugda],
      allBranches: false,
      month: "2027-03",
      byClass: [{ className: "Class 5", ...figures }],
      byBranch: [{ branchId: "b1", branchName: "Mugda", ...figures }],
      byHead: [{ head: "Tuition", amount: 2000, discount: 100, net: 1900 }],
      totals: { ...figures, rate: null },
    };
    const printable = monthlyReport(summary);
    expect(printable.tables.map((table) => table.title)).toEqual(["By class", "By fee head (billed)"]);
    expect(printable.tables[0]?.rows).toEqual([
      ["Class 5", 2, 1, "2,000", "100", "50", "1,950", "1,400", "550", "71.8%"],
      ["Total", 2, 1, "2,000", "100", "50", "1,950", "1,400", "550", "—"],
    ]);
    expect(monthlyReport({ ...summary, allBranches: true }).tables[1]?.title).toBe("By branch");
  });
});
