import { describe, expect, it } from "vitest";
import {
  amountInWords,
  type DueBill,
  type Payment,
  type PaymentMethod,
  paymentTotals,
  type Receipt,
  receiptHtml,
  spread,
} from "./fee-payment.types";

const due = (id: string, dueDate: string, balance: number): DueBill => ({
  id,
  invoiceNo: `INV-${id}`,
  title: id,
  month: null,
  dueDate,
  overdue: false,
  total: balance,
  fineTotal: 0,
  paidTotal: 0,
  balance,
});

describe("payment helpers", () => {
  it("writes amounts in words the Bangladeshi way", () => {
    expect(amountInWords(0)).toBe("Taka zero only");
    expect(amountInWords(1250.5)).toBe("Taka one thousand two hundred fifty and fifty paisa only");
    expect(amountInWords(125_000)).toBe("Taka one lakh twenty-five thousand only");
    expect(amountInWords(12_345_678)).toBe(
      "Taka one crore twenty-three lakh forty-five thousand six hundred seventy-eight only",
    );
  });

  it("spreads money over the oldest bills first, like the server", () => {
    const bills = [due("mar", "2027-03-10", 1000), due("jan", "2027-01-10", 700)];
    expect([...spread(bills, 900).entries()]).toEqual([
      ["jan", 700],
      ["mar", 200],
    ]);
  });

  it("prints two escaped copies of the receipt", () => {
    const receipt: Receipt = {
      id: "p1",
      receiptNo: "MUGDA-26-000001",
      student: { id: "s1", name: "Karim <A>", studentNumber: "N-1" },
      amount: 1100,
      method: "BANK",
      reference: "SLIP-9",
      status: "COMPLETED",
      paidOn: "2026-11-26",
      enteredAt: "2026-11-26T05:00:00.000Z",
      notes: null,
      receivedByName: "Cashier",
      reversal: null,
      allocations: [{ invoiceId: "i1", invoiceNo: "INV-1", title: "Monthly fee", amount: 1100, balanceNow: 0 }],
      branch: { name: "Mugda", code: "MUGDA", address: null, phone: null, organizationName: "Org" },
      studentInfo: {
        id: "s1",
        branchId: "b1",
        name: "Karim",
        studentNumber: "N-1",
        className: "Class 5",
        sectionName: "A",
        rollNumber: "1",
      },
    };
    const html = receiptHtml(receipt);
    expect(html.match(/<section class="copy">/g)).toHaveLength(2);
    expect(html).toContain("Office copy");
    expect(html).toContain("Student copy");
    expect(html).toContain("Karim &lt;A&gt;");
    expect(html).toContain("Bank deposit (SLIP-9)");
    expect(html).toContain("Taka one thousand one hundred only");
    expect(html).not.toContain("NOT VALID");

    const refunded = receiptHtml({
      ...receipt,
      status: "REFUNDED",
      reversal: {
        kind: "REFUNDED",
        at: "2026-11-28T05:00:00.000Z",
        byName: "Head <B>",
        reason: "Admission cancelled",
        refundMethod: "BKASH",
        refundReference: "TX-1",
        refundedOn: "2026-11-27",
      },
    });
    expect(refunded.match(/REFUNDED — NOT VALID AS A RECEIPT/g)).toHaveLength(2);
    expect(refunded).toContain("Money given back on 2026-11-27 by bKash (TX-1).");
    expect(refunded).toContain("By Head &lt;B&gt; on 2026-11-28.");
  });

  it("counts only completed payments as received", () => {
    const row = (status: string, method: PaymentMethod, amount: number) => ({ status, method, amount }) as Payment;
    const totals = paymentTotals([
      row("COMPLETED", "CASH", 100.1),
      row("COMPLETED", "CASH", 200.2),
      row("COMPLETED", "BKASH", 50),
      row("REVERSED", "CASH", 999),
      row("REFUNDED", "BANK", 400),
    ]);
    expect([totals.received, totals.receivedCount]).toEqual([350.3, 3]);
    expect([...totals.byMethod.entries()]).toEqual([
      ["CASH", 300.3],
      ["BKASH", 50],
    ]);
    expect([totals.reversed, totals.reversedCount, totals.refunded, totals.refundedCount]).toEqual([999, 1, 400, 1]);
  });
});
