import { describe, expect, it } from "vitest";
import { type BillDetail, billHtml, monthName } from "./fee-invoice.types";

const bill: BillDetail = {
  id: "i1",
  invoiceNo: "MUGDA-INV-26-000001",
  kind: "MONTHLY",
  title: "Monthly fee — December 2026",
  month: "2026-12",
  student: { id: "s1", name: "Karim <Ali>", studentNumber: "MUGDA-26-0001" },
  className: "Class 5",
  sectionName: "A",
  issueDate: "2026-11-26T10:00:00.000Z",
  dueDate: "2026-12-10",
  subtotal: 1700,
  discountTotal: 600,
  fineTotal: 0,
  total: 1100,
  paidTotal: 0,
  balance: 1100,
  status: "ISSUED",
  state: "UNPAID",
  branch: {
    id: "b1",
    code: "MUGDA",
    name: "Mugda Campus",
    address: "Dhaka",
    phone: "01700000000",
    organizationName: "School Management System",
  },
  rollNumber: "1",
  lines: [
    { headName: "Tuition", itemType: "FEE", description: null, amount: 1200, discountAmount: 600 },
    { headName: "Meal", itemType: "FEE", description: null, amount: 500, discountAmount: 0 },
  ],
  createdByName: "Admin",
  cancelledByName: null,
  cancelledAt: null,
  cancelReason: null,
  fines: [],
  payments: [],
};

describe("bill helpers", () => {
  it("names a month", () => {
    expect(monthName("2026-12")).toBe("December 2026");
  });

  it("prints an escaped A4 bill with lines, totals and balance", () => {
    const html = billHtml(bill);
    expect(html).toContain("size: A4 portrait");
    expect(html).toContain("Karim &lt;Ali&gt;");
    expect(html).toContain("MUGDA-INV-26-000001");
    expect(html).toContain('<td class="num">− 600</td>');
    expect(html).toContain('<td class="num">1,100</td>');
    expect(html).toContain("Balance due");
    expect(html).not.toContain("CANCELLED");
    expect(billHtml({ ...bill, state: "CANCELLED", cancelReason: "Wrong class" })).toContain("CANCELLED — Wrong class");
  });
});
