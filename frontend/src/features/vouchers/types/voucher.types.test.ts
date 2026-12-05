import { describe, expect, it } from "vitest";
import { draftsOf, type LineDraft, partyLabel, summarizeLines, type Voucher, voucherHtml } from "./voucher.types";

const draft = (key: string, accountId: string, debit: string, credit: string, description = ""): LineDraft => ({
  key,
  accountId,
  description,
  debit,
  credit,
});

const voucher: Voucher = {
  id: "v1",
  branchId: "b1",
  fiscalYearId: "fy",
  fiscalYearName: "2026",
  voucherNo: "EV-2026-0001",
  type: "EXPENSE",
  date: "2026-06-01",
  narration: "June <rent>",
  partyName: "Landlord",
  reference: "CHQ-12",
  status: "DRAFT",
  totalDebit: 1250.5,
  totalCredit: 1250.5,
  reason: null,
  createdAt: "2026-06-01T04:00:00.000Z",
  createdByName: "Clerk",
  postedAt: null,
  postedByName: null,
  cancelledAt: null,
  cancelledByName: null,
  reversalOf: null,
  reversedBy: null,
  lines: [
    { id: "l1", accountId: "rent", code: "5200", name: "Rent", description: "Hall", debit: 1250.5, credit: 0 },
    { id: "l2", accountId: "cash", code: "1100", name: "Cash in hand", description: null, debit: 0, credit: 1250.5 },
  ],
};

describe("voucher helpers", () => {
  it("totals the lines and says when the voucher is ready", () => {
    const ready = summarizeLines([draft("a", "rent", "1,250.50", ""), draft("b", "cash", "", "1250.5"), draft("c", "", "", "")]);
    expect(ready).toMatchObject({ totalDebit: 1250.5, totalCredit: 1250.5, difference: 0, invalid: [], ready: true });
    expect(ready.lines).toEqual([
      { accountId: "rent", description: null, debit: 1250.5, credit: 0 },
      { accountId: "cash", description: null, debit: 0, credit: 1250.5 },
    ]);

    const off = summarizeLines([draft("a", "rent", "100", ""), draft("b", "cash", "", "90")]);
    expect(off.difference).toBe(10);
    expect(off.ready).toBe(false);

    const bad = summarizeLines([draft("a", "", "100", ""), draft("b", "cash", "5", "5"), draft("c", "x", "1.234", "")]);
    expect(bad.invalid).toEqual(["a", "b", "c"]);
    expect(summarizeLines([draft("a", "rent", "0", ""), draft("b", "cash", "", "0")]).ready).toBe(false);
  });

  it("turns saved lines back into form lines", () => {
    expect(draftsOf(voucher.lines)).toEqual([
      { key: "l0", accountId: "rent", description: "Hall", debit: "1250.5", credit: "" },
      { key: "l1", accountId: "cash", description: "", debit: "", credit: "1250.5" },
    ]);
  });

  it("names the party by type", () => {
    expect(partyLabel("RECEIVE")).toBe("Received from");
    expect(partyLabel("EXPENSE")).toBe("Paid to");
    expect(partyLabel("JOURNAL")).toBe("Party");
  });

  it("prints a voucher with the amount in words and a mark when not posted", () => {
    const html = voucherHtml(voucher, { organizationName: "School Management System", logo: null }, "Mugda Campus", "1 Jun 2026");
    expect(html).toContain("EXPENSE VOUCHER");
    expect(html).toContain("EV-2026-0001");
    expect(html).toContain("June &lt;rent&gt;");
    expect(html).toContain("one thousand two hundred fifty and fifty paisa only");
    expect(html).toContain('class="mark">Draft');
    expect(voucherHtml({ ...voucher, status: "POSTED", postedByName: "Head" }, { organizationName: "M", logo: null }, "", "")).not.toContain(
      'class="mark"',
    );
  });
});
